import { github } from "./shared.mjs";
import { releases, updatePages } from "./pages.mjs";

export async function syncStats(env, http = fetch) {
  if (!env.BTB_COMMUNITY) throw Error("Missing token");
  const api = github(env.BTB_COMMUNITY, http);
  await updatePages(api, env, async (index) => {
    const res = await http(new URL("/api/stats", env.SERVICE_URL), { signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw Error("Cannot read usage");
    const { uses } = await res.json();
    if (!uses || typeof uses !== "object" || Array.isArray(uses)) throw Error("Invalid usage");
    const published = new Map();
    for await (const release of releases(api))
      if (!release.draft) published.set(release.tag_name.slice(4), release.assets);
    let changed = false;
    for (const item of index.items) {
      const assets = published.get(item.id);
      if (!assets) continue;
      const template = item.type === "template";
      const downloads = assets
        .filter((a) => (template ? a.name === "backup.json" : a.name.endsWith(".mcaddon")))
        .reduce((n, a) => n + a.download_count, 0);
      const count = template ? (uses[item.id] ?? 0) : undefined;
      if (
        !Number.isSafeInteger(downloads) ||
        downloads < 0 ||
        (template && (!Number.isSafeInteger(count) || count < 0))
      )
        throw Error("Invalid count");
      if (item.stats?.downloads === downloads && item.stats.uses === count) continue;
      item.stats = { downloads, ...(template && { uses: count }) };
      changed = true;
    }
    if (changed) index.statsAt = new Date().toISOString();
    return changed;
  });
}
