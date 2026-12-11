import http from "node:http";

const PORT = Number(process.env.PORT || 4000);
const syncedSnapshots = new Map();

function sendJson(res, statusCode, body) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey",
  });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, apikey",
    });
    return res.end();
  }

  const url = new URL(req.url || "/", `http://localhost:${PORT}`);

  if (req.method === "GET" && url.pathname === "/health") {
    return sendJson(res, 200, { ok: true, service: "pharmantory-api", timestamp: new Date().toISOString() });
  }

  if (req.method === "POST" && url.pathname === "/api/sync") {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk.toString("utf8");
    });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(raw || "{}");
        const pharmacyId = parsed.pharmacyId || "default-pharmacy";
        const events = Array.isArray(parsed.events) ? parsed.events : [];
        const existing = syncedSnapshots.get(pharmacyId) || { events: [] };
        syncedSnapshots.set(pharmacyId, {
          pharmacyId,
          events: [...existing.events, ...events],
          updatedAt: new Date().toISOString(),
        });
        return sendJson(res, 200, { ok: true, pharmacyId, acceptedEvents: events.length });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    });
    return;
  }

  return sendJson(res, 404, { ok: false, error: "Not found" });
});

server.listen(PORT, () => {
  console.log(`PharmaNtory API running on http://localhost:${PORT}`);
});
