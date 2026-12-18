import { createHmac } from "node:crypto";

const interval = 300000;
const hour = 3600000;
const day = 24 * hour;

export function clientIP(req) {
  return (
    req.headers["x-real-ip"]?.trim() || req.headers["x-forwarded-for"]?.split(",").at(-1).trim() || req.ip
  );
}

export function registerUses(app, { store, env, http, clock }) {
  let templates,
    timer,
    dirty = false,
    saving = Promise.resolve();
  const uses = new Map(),
    recent = new Map(),
    visits = new Map();
  const url = env.INDEX_URL || "https://zanesu154-rgb.github.io/BTB-Community/community/index.json";
  async function refresh() {
    try {
      const res = await http(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw Error();
      const index = await res.json();
      if (index.version !== 1 || !Array.isArray(index.items)) throw Error();
      templates = new Set(index.items.filter((i) => i.type === "template").map((i) => i.id));
    } catch {
      console.warn("Template index unavailable");
    }
  }

  function prune() {
    const now = clock();
    for (const [key, at] of recent)
      if (at <= now - day) {
        recent.delete(key);
        dirty = true;
      }
    for (const [ip, times] of visits) if (times.at(-1) <= now - hour) visits.delete(ip);
  }
  // Serialize snapshots so a slow PUT cannot overwrite a newer count on shutdown.
  function flush() {
    saving = saving
      .catch(() => {})
      .then(async () => {
        prune();
        if (!dirty) return;
        dirty = false;
        try {
          await store.writeUses({ uses: Object.fromEntries(uses), recent: Object.fromEntries(recent) });
        } catch (error) {
          dirty = true;
          throw error;
        }
      });
    return saving;
  }
  app.addHook("onReady", async () => {
    const saved = await store.readUses();
    for (const [id, n] of Object.entries(saved?.uses ?? {})) uses.set(id, n);
    for (const [key, at] of Object.entries(saved?.recent ?? {})) recent.set(key, at);
    prune();
    await refresh();
    timer = setInterval(() => {
      void refresh();
      flush().catch(() => console.warn("Usage save deferred"));
    }, interval);
    timer.unref();
  });
  app.addHook("onClose", async () => {
    clearInterval(timer);
    await flush();
  });
  app.get("/api/stats", async (_, reply) => {
    reply.header("Cache-Control", "public, max-age=300");
    return { uses: Object.fromEntries(uses) };
  });
  app.post("/api/items/:id/use", async (req, reply) => {
    const now = clock(),
      ip = clientIP(req),
      { id } = req.params;
    const requests = (visits.get(ip) ?? []).filter((at) => at > now - hour);
    if (requests.length >= 30) return reply.code(429).send({ error: "rate_limited" });
    visits.set(ip, [...requests, now]);
    if (!templates) return reply.code(503).send({ error: "index_unavailable" });
    if (!templates.has(id)) return reply.code(404).send({ error: "not_found" });
    const key = createHmac("sha256", env.BTB_Community)
      .update(JSON.stringify([ip, id]))
      .digest("hex");
    if (!recent.has(key) || recent.get(key) <= now - day) {
      recent.set(key, now);
      uses.set(id, (uses.get(id) ?? 0) + 1);
      dirty = true;
    }
    return { ok: true };
  });
}
