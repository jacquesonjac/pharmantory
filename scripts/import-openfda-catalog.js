import { createReadStream, createWriteStream, readFileSync } from "node:fs";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createInflateRaw } from "node:zlib";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DATASET_URL = "https://download.open.fda.gov/drug/ndc/drug-ndc-0001-of-0001.json.zip";
const BATCH_SIZE = 500;

function loadLocalEnv() {
  let contents;
  try {
    contents = readFileSync(join(ROOT, ".env"), "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  for (const line of contents.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match || process.env[match[1]]) continue;
    process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

function zipEntry(zipPath) {
  const zip = readFileSync(zipPath);
  const minOffset = Math.max(0, zip.length - 65557);
  let endOffset = -1;

  for (let offset = zip.length - 22; offset >= minOffset; offset -= 1) {
    if (zip.readUInt32LE(offset) === 0x06054b50) {
      endOffset = offset;
      break;
    }
  }
  if (endOffset < 0) throw new Error("FDA download is not a valid ZIP file.");

  const entryCount = zip.readUInt16LE(endOffset + 10);
  let directoryOffset = zip.readUInt32LE(endOffset + 16);
  for (let index = 0; index < entryCount; index += 1) {
    if (zip.readUInt32LE(directoryOffset) !== 0x02014b50) {
      throw new Error("FDA ZIP directory is invalid.");
    }
    const method = zip.readUInt16LE(directoryOffset + 10);
    const compressedSize = zip.readUInt32LE(directoryOffset + 20);
    const nameLength = zip.readUInt16LE(directoryOffset + 28);
    const extraLength = zip.readUInt16LE(directoryOffset + 30);
    const commentLength = zip.readUInt16LE(directoryOffset + 32);
    const localOffset = zip.readUInt32LE(directoryOffset + 42);
    const name = zip.toString("utf8", directoryOffset + 46, directoryOffset + 46 + nameLength);

    if (name.endsWith(".json")) {
      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const localExtraLength = zip.readUInt16LE(localOffset + 28);
      return {
        method,
        compressedSize,
        dataOffset: localOffset + 30 + localNameLength + localExtraLength,
      };
    }

    directoryOffset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error("FDA ZIP contains no JSON dataset.");
}

async function downloadDataset(zipPath) {
  const response = await fetch(DATASET_URL);
  if (!response.ok) throw new Error(`FDA download failed (${response.status}).`);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(zipPath));
}

async function extractDataset(zipPath, jsonPath) {
  const entry = zipEntry(zipPath);
  const source = createReadStream(zipPath, {
    start: entry.dataOffset,
    end: entry.dataOffset + entry.compressedSize - 1,
  });
  const decoder = entry.method === 8 ? createInflateRaw() : null;
  if (!decoder && entry.method !== 0) throw new Error(`Unsupported ZIP compression method: ${entry.method}`);
  await pipeline(source, ...(decoder ? [decoder] : []), createWriteStream(jsonPath));
}

async function sourceUpdatedAt(jsonPath) {
  const file = await open(jsonPath, "r");
  const buffer = Buffer.alloc(16384);
  let header;
  try {
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    header = buffer.subarray(0, bytesRead).toString("utf8");
  } finally {
    await file.close();
  }
  const match = header.match(/"last_updated"\s*:\s*"(\d{4}-\d{2}-\d{2})"/);
  return match ? match[1] : null;
}

function toCatalogRow(product, updatedAt) {
  const sourceProductId = product.product_id || product.product_ndc;
  if (!sourceProductId) return null;

  const ingredients = Array.isArray(product.active_ingredients)
    ? product.active_ingredients
        .map((ingredient) => [ingredient.name, ingredient.strength].filter(Boolean).join(" "))
        .filter(Boolean)
    : [];
  const packaging = Array.isArray(product.packaging)
    ? product.packaging.map((item) => item.description).filter(Boolean)
    : [];
  const expiry = product.listing_expiration_date;

  return {
    id: `openfda-${sourceProductId}`,
    source_product_id: sourceProductId,
    source: "openFDA NDC Directory",
    source_updated_at: updatedAt,
    brand: product.brand_name || product.brand_name_base || product.generic_name || product.product_ndc,
    generic: product.generic_name || "Not specified",
    strength: ingredients.join("; ") || "Not specified",
    dosage_form: product.dosage_form || "Not specified",
    presentation: packaging.join("; ") || "Not specified",
    category: product.marketing_category || product.product_type || "Not specified",
    marketing_category: product.marketing_category || null,
    route: Array.isArray(product.route) ? product.route.join(", ") : null,
    product_ndc: product.product_ndc || null,
    listing_expiration_date: /^\d{8}$/.test(expiry || "")
      ? `${expiry.slice(0, 4)}-${expiry.slice(4, 6)}-${expiry.slice(6, 8)}`
      : null,
  };
}

async function upsertBatch(rows, url, key) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const response = await fetch(
        `${url}/rest/v1/medicine_catalog?on_conflict=id`,
        {
          method: "POST",
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
            Prefer: "resolution=merge-duplicates,return=minimal",
          },
          body: JSON.stringify(rows),
        }
      );
      if (response.ok) return;
      const details = await response.text();
      if (response.status < 500 && response.status !== 429) {
        throw new Error(`Supabase returned ${response.status}: ${details}`);
      }
      if (attempt === 4) throw new Error(`Supabase returned ${response.status}: ${details}`);
    } catch (error) {
      if (attempt === 4 || error.message.startsWith("Supabase returned 4")) throw error;
    }
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 1000 * (2 ** attempt)));
  }
}

async function processResults(jsonPath, onRow, limit = Infinity) {
  let carry = "";
  let foundResults = false;
  let depth = 0;
  let inString = false;
  let escaped = false;
  let currentObject = "";
  let count = 0;

  for await (const chunk of createReadStream(jsonPath, { encoding: "utf8" })) {
    let input = chunk;
    if (!foundResults) {
      const combined = carry + chunk;
      const match = /"results"\s*:\s*\[/.exec(combined);
      if (!match) {
        carry = combined.slice(-64);
        continue;
      }
      input = combined.slice(match.index + match[0].length);
      foundResults = true;
      carry = "";
    }

    for (const character of input) {
      if (depth === 0) {
        if (character === "]") return count;
        if (character === "{") {
          depth = 1;
          currentObject = "{";
        }
        continue;
      }

      currentObject += character;
      if (inString) {
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === '"') inString = false;
        continue;
      }
      if (character === '"') inString = true;
      else if (character === "{") depth += 1;
      else if (character === "}") {
        depth -= 1;
        if (depth === 0) {
          count += 1;
          if (await onRow(JSON.parse(currentObject), count)) return count;
          currentObject = "";
          if (count >= limit) return count;
        }
      }
    }
  }
  if (!foundResults) throw new Error("Could not find FDA results in the downloaded JSON.");
  return count;
}

function argumentValue(name) {
  const arg = process.argv.find((value) => value.startsWith(`${name}=`));
  return arg ? arg.slice(name.length + 1) : null;
}

async function main() {
  loadLocalEnv();
  const dryRun = process.argv.includes("--dry-run");
  const requestedLimit = Number(argumentValue("--limit"));
  const limit = Number.isInteger(requestedLimit) && requestedLimit > 0
    ? requestedLimit
    : dryRun
      ? 5
      : Infinity;
  const suppliedZip = argumentValue("--zip");
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

  if (!dryRun && (!url || !key)) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env before importing.");
  }

  const tempDir = await mkdtemp(join(tmpdir(), "pharmantory-openfda-"));
  const zipPath = suppliedZip ? resolve(suppliedZip) : join(tempDir, "drug-ndc.zip");
  const jsonPath = join(tempDir, "drug-ndc.json");

  try {
    if (!suppliedZip) {
      console.log("Downloading the public openFDA NDC dataset...");
      await downloadDataset(zipPath);
    }
    await extractDataset(zipPath, jsonPath);
    const updatedAt = await sourceUpdatedAt(jsonPath);
    let batch = [];
    let imported = 0;

    const count = await processResults(
      jsonPath,
      async (product, rowNumber) => {
        const row = toCatalogRow(product, updatedAt);
        if (!row) return false;
        if (dryRun) {
          if (rowNumber <= limit) console.log(JSON.stringify(row));
          return false;
        }
        batch.push(row);
        if (batch.length === BATCH_SIZE) {
          await upsertBatch(batch, url, key);
          imported += batch.length;
          batch = [];
          console.log(`Imported ${imported} records...`);
        }
        return false;
      },
      limit
    );

    if (!dryRun && batch.length) {
      await upsertBatch(batch, url, key);
      imported += batch.length;
    }
    console.log(
      dryRun
        ? `Validated ${Math.min(count, limit)} FDA records. No database changes made.`
        : `Imported ${imported} FDA records (dataset updated ${updatedAt || "date unavailable"}).`
    );
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
