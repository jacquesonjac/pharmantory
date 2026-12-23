function productKey(batch) {
  return batch.medicineId || `${batch.brand}|${batch.dosage}`;
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function allocateFefoStock(inventory, cart, today) {
  if (!Array.isArray(inventory) || !Array.isArray(cart) || !cart.length) {
    throw new Error("A non-empty cart and inventory list are required.");
  }
  if (!isValidIsoDate(today)) {
    throw new Error("The sale date is invalid.");
  }

  const nextInventory = inventory.map((batch) => ({ ...batch }));
  const lines = [];
  let cogs = 0;
  let minimumSaleTotal = 0;
  let maximumBatchDiscount = 0;

  for (const item of cart) {
    const quantity = Number(item.qty);
    const unitPrice = Number(item.unitPrice);
    if (!Number.isInteger(quantity) || quantity < 1 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
      throw new Error("Cart contains an invalid quantity or price.");
    }

    const candidates = nextInventory
      .map((batch, index) => ({ batch, index }))
      .filter(({ batch }) =>
        productKey(batch) === item.key &&
        !batch.recalled &&
        isValidIsoDate(batch.expiry) &&
        batch.expiry >= today &&
        Number.isInteger(Number(batch.qty)) &&
        Number(batch.qty) > 0
      );

    const displayedPrice = candidates
      .map(({ batch }) => batch)
      .find((batch) => Number(batch.price) > 0);
    if (!displayedPrice || Number(displayedPrice.price) !== unitPrice) {
      throw new Error(`${item.brand || "An item"} price changed. Remove it from the cart and add it again.`);
    }

    candidates.sort((left, right) =>
      left.batch.expiry.localeCompare(right.batch.expiry) ||
      String(left.batch.id).localeCompare(String(right.batch.id))
    );

    let remaining = quantity;
    const batches = [];
    for (const { batch, index } of candidates) {
      if (!remaining) break;
      const allocated = Math.min(Number(batch.qty), remaining);
      const cost = Number(batch.cost);
      const minimumPrice = Number(batch.minPrice ?? batch.cost);
      const maximumDiscountPct = Number(batch.maxDiscountPct ?? 0);
      if (
        !Number.isFinite(cost) || cost < 0 ||
        !Number.isFinite(minimumPrice) || minimumPrice < 0 ||
        !Number.isFinite(maximumDiscountPct) || maximumDiscountPct < 0 || maximumDiscountPct > 100
      ) {
        throw new Error(`Inventory pricing is invalid for ${item.brand || "an item"}.`);
      }

      nextInventory[index] = { ...batch, qty: Number(batch.qty) - allocated };
      remaining -= allocated;
      cogs += cost * allocated;
      minimumSaleTotal += minimumPrice * allocated;
      maximumBatchDiscount += unitPrice * (maximumDiscountPct / 100) * allocated;
      batches.push({
        batchId: batch.id,
        batch: batch.batch || "",
        expiry: batch.expiry,
        qty: allocated,
        unitCost: cost,
      });
    }

    if (remaining) {
      throw new Error(`Insufficient unexpired stock for ${item.brand || "an item"}.`);
    }
    lines.push({
      medicineId: item.key,
      brand: item.brand,
      dosage: item.dosage,
      qty: quantity,
      unitPrice,
      batches,
    });
  }

  return {
    inventory: nextInventory,
    lines,
    cogs,
    minimumSaleTotal,
    maximumBatchDiscount,
  };
}

export function validateSaleDiscount(subtotal, discount, roleDiscountLimit, allocation) {
  if (!Number.isFinite(subtotal) || subtotal <= 0) {
    throw new Error("The cart total is invalid.");
  }
  if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) {
    throw new Error("Enter a valid discount amount.");
  }
  if (!Number.isFinite(roleDiscountLimit) || roleDiscountLimit < 0 || roleDiscountLimit > 100) {
    throw new Error("The discount policy is invalid. Contact an administrator.");
  }
  if (
    !Number.isFinite(allocation?.maximumBatchDiscount) ||
    !Number.isFinite(allocation?.minimumSaleTotal)
  ) {
    throw new Error("The inventory pricing is invalid.");
  }

  const maximumDiscount = Math.min(
    subtotal * roleDiscountLimit / 100,
    allocation.maximumBatchDiscount
  );
  if (discount > maximumDiscount) {
    throw new Error("Discount exceeds the permitted maximum for this sale.");
  }
  if (subtotal - discount < allocation.minimumSaleTotal) {
    throw new Error("Discount would take the sale below the minimum batch price.");
  }
  return subtotal - discount;
}
