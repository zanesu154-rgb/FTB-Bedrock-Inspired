// Rebuild from the source backup, including when Pages adds release art after Vite.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "vite";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const images = {};
function embed(path, target = images) {
  target[path] = "data:image/png;base64," + readFileSync("dist/" + path).toString("base64");
}
for (const dir of ["skin/quests", "skin/btb", "skin/vanilla", "template/Quests_RP/textures/tzgq"]) {
  for (const file of readdirSync("dist/" + dir)) {
    if (!file.endsWith(".png") || file.includes("_star") || file.startsWith("arrow_")) continue;
    if (dir === "skin/quests" && !file.startsWith("background_")) continue;
    if (dir.startsWith("template") && !/^(start_(frame|hover)_(circle|square|diamond)|icon_lock)/.test(file)) continue;
    embed(dir + "/" + file);
  }
}
// Use the same alias, variant and source priorities as the browser.
const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true },
});
try {
  const { decodeBackup } = await vite.ssrLoadModule("/src/store/backup.ts");
  const index = existsSync("dist/editor-art/index.json") ? read("dist/editor-art/index.json") : {};
  const art = { ...index };
  for (const key of ["blocks", "items", "entities"]) art[key] = new Set(index[key]);
  const aliases = index.entityAliases;
  const { usedVanillaIcons, carouselReleaseIds, nodeReleaseKey, memberReleaseIds } = await vite.ssrLoadModule(
    "/src/export/releaseIcons.ts",
  );
  const { releaseIcon, releaseItemIcons, releaseEntityIcons } =
    await vite.ssrLoadModule("/src/editor/releaseArt.ts");
  const { bountyArtConfig } = await vite.ssrLoadModule("/src/schema/bounty.ts");
  const { questCarousel } = await vite.ssrLoadModule("/src/schema/anyOf.ts");
  // The phone tour has its own small sample and art stream (docs/spec/phone-tour.md).
  for (const [sample, stream, phone] of [["demo-project", "art", false], ["demo-phone", "art-phone", true]]) {
    // Validate and migrate the trusted fixture once; the frame can use its PNGs directly.
    const backup = read("public/tour/" + sample + ".json");
    const data = await decodeBackup(JSON.stringify(backup));
    if (data.blobs.some((row) => row.blob.type !== "image/png") || Object.keys(data.skinOverrides).length)
      throw Error("Update the tour loader for non-icon attachments or skin overrides");
    backup.config = data.config;
    backup.lang = data.lang;
    writeFileSync("dist/tour/" + sample + ".json", JSON.stringify(backup));
    const rows = [];
    const config = bountyArtConfig(backup.config);
    const seen = new Set();
    function addPage(page, ids) {
      const images = {};
      const sources = {};
      const urls = new Set();
      for (const id of ids) {
        if (id.startsWith("entity:")) {
          for (const url of releaseEntityIcons(art, id.slice(7))) urls.add(url);
        } else {
          urls.add(releaseIcon(art, id));
          for (const url of releaseItemIcons(art, id)) urls.add(url);
        }
      }
      for (const url of urls) {
        if (!url || seen.has(url)) continue;
        seen.add(url);
        const [, folder, name] = url.match(/editor-art\/(\w+)\/([\w.-]+)\.png$/);
        const key = folder + "/" + name;
        sources[key] = index.sources?.[key] ?? "release";
        embed("editor-art/" + key + ".png", images);
      }
      rows.push({ page, images, sources });
    }
    for (const campaign of config.campaigns) {
      const pages = new Map();
      for (const quest of campaign.quests) {
        const key = JSON.stringify([campaign.id, quest.chapterId, quest.pageId]);
        if (!pages.has(key)) pages.set(key, []);
        pages.get(key).push(quest);
      }
      for (const [key, quests] of pages) {
        const ids = quests.flatMap((quest) => {
          const sequence = questCarousel(quest);
          const frames = sequence?.ids.flatMap((id) =>
            sequence.kind === "icon" ? [nodeReleaseKey(id)] : memberReleaseIds(sequence.kind, id),
          );
          return [nodeReleaseKey(quest.icon), ...(frames ?? [])].filter(Boolean);
        });
        addPage(key, ids);
        // The live graph only needs node images. A detail/pack step also needs
        // the page's conditions, rewards and resources introduced by the exercises.
        const part = { ...config, campaigns: [{ ...campaign, quests }] };
        addPage(key + ":details", [
          ...usedVanillaIcons(part), ...carouselReleaseIds(part),
          "minecraft:clock", "minecraft:clock_32", "minecraft:diamond",
          "minecraft:stone", "minecraft:torch", "minecraft:emerald", "minecraft:book",
          ...(phone ? [] : ["minecraft:oak_log", "minecraft:oak_planks"]),
        ]);
      }
    }
    // One stream. Earlier rows own shared images, so a page is complete as soon as its row arrives.
    const shared = phone ? Object.fromEntries(Object.entries(images).filter(([path]) => !path.startsWith("skin/vanilla/") && !path.startsWith("skin/quests/"))) : images;
    const bundle =
      [{ images: shared, aliases, pages: rows.map((row) => row.page).filter(Boolean) }, ...rows]
        .map((row) => JSON.stringify(row))
        .join("\n") + "\n";
    writeFileSync("dist/tour/" + stream + ".ndjson", bundle);
    console.log("Tour art", stream, rows.length, "groups,", Buffer.byteLength(bundle), "bytes");
  }
} finally {
  await vite.close();
}
