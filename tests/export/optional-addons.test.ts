import { checkChestUi } from "../../src/export/checkChestUi";
import type { LayoutIndex } from "../../src/export/checkJsonUi";
import { expect, it } from "vitest";
import type { ImportedResources } from "../../src/editor/mainPack";
import { buildPackFiles } from "../../src/export/mcaddon";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, minimal, node, withLang } from "../helpers";

const pack = { name: "Gems", uuid: "12345678-1111-4111-8111-111111111111", version: [1, 0, 0] as [number, number, number] };
const importedResources: ImportedResources = {
  "extra:gem": { kind: "item", id: "extra:gem", names: { en_US: "Gem" }, packs: [pack] },
  "biome:other:grove": { kind: "biome", id: "other:grove", names: {}, packs: [{ name: "Forest" }] },
};
const gem = { id: "gift", type: "item" as const, itemId: "extra:gem", count: 1 };
function fixture() {
  const config = minimal();
  return { ...withLang(config), config, importedResources, identity: newIdentity(), loadFrame: loadPublicFrame,
    template: loadTemplate(), confirmOverLimit: true };
}

it("only emits chapter requirements in optional mode and keeps the old required manifest", async () => {
  const input = fixture();
  input.config.campaigns[0].quests[0].rewards = [gem];
  async function read(legacy?: boolean) {
    const { files } = await buildPackFiles({ ...input, includeMainPackDependencies: legacy });
    const text = (path: string) => new TextDecoder().decode(files.get("Quests_BP/" + path));
    return { manifest: text("manifest.json"), config: JSON.parse(text("scripts/config/quests_config.js")
      .replace(/^export default /, "").replace(/;\s*$/, "")) };
  }
  const optional = await read();
  expect(optional.manifest).not.toContain(pack.uuid);
  expect(optional.config.missingChapterPolicy).toBe("satisfied");
  expect(optional.config.campaigns[0].chapterRequirements).toEqual({
    start: { packs: [pack], probes: [{ kind: "item", id: "extra:gem", packs: [0] }], undetectable: [] },
  });
  input.config.missingChapterPolicy = "blocked";
  expect((await read()).config.missingChapterPolicy).toBe("blocked");
  const legacy = await read(true);
  input.config.addonDependencyMode = "required";
  const required = await read();
  expect(required.manifest).toBe(legacy.manifest);
  expect(JSON.parse(required.manifest).dependencies).toContainEqual({ uuid: pack.uuid, version: pack.version });
  expect(required.config).not.toHaveProperty("missingChapterPolicy");
  expect(required.config.campaigns[0]).not.toHaveProperty("chapterRequirements");
});

it("preserves every exported file without any chapter requirements", async () => {
  const input = fixture();
  const original = await buildPackFiles({ ...input, importedResources: undefined });
  input.config.addonDependencyMode = "optional";
  input.config.missingChapterPolicy = "blocked";
  const { files } = await buildPackFiles(input);
  expect(files.size).toBe(original.files.size);
  for (const [key, bytes] of files) expect(Buffer.from(bytes).equals(original.files.get(key)!), key).toBe(true);
});

it("warns only for other providers and applies the current prerequisite policy to the hint", () => {
  const { config } = fixture();
  const campaign = config.campaigns[0];
  campaign.chapters.push({ ...campaign.chapters[0], id: "extra", order: 2 });
  campaign.quests.push(node("before", { chapterId: "extra", rewards: [gem] }));
  campaign.quests[0].deps = ["before"];
  campaign.quests[0].conditions = [{ type: "reach_biome", id: "c", biomeId: "other:grove" }];
  const hints = () => validate(config, { ...withLang(config), importedResources }).filter(issue => issue.code.startsWith("addons."));
  expect(hints()).toMatchObject([
    { code: "addons.unknown", severity: "info", message: expect.stringMatching(/Forest.*已安装/) },
    { code: "addons.cross", severity: "info", message: expect.stringMatching(/Gems.*已满足/), loc: { questId: "ready" } },
  ]);
  config.missingChapterPolicy = "blocked";
  expect(hints()[1].message).toContain("未满足");
  campaign.quests[0].rewards = [gem];
  expect(hints().map(issue => issue.code)).toEqual(["addons.unknown"]);
  config.addonDependencyMode = "required";
  expect(hints()).toMatchObject([{ code: "addons.incomplete", severity: "warning" }]);
});

it("checks every referenced provider for a UUID and version, ignoring unused imports", () => {
  const { config } = fixture();
  config.addonDependencyMode = "required";
  const resources = structuredClone(importedResources);
  const warnings = () => validate(config, { ...withLang(config), importedResources: resources })
    .filter(issue => issue.code === "addons.incomplete");
  config.campaigns[0].quests[0].rewards = [gem];
  expect(warnings()).toEqual([]);
  resources["extra:gem"].packs.push({ name: "NoVersion", uuid: "additional" }, { name: "NoUUID", version: [1, 0, 0] });
  expect(warnings()).toMatchObject([{ severity: "warning", message: expect.stringMatching(/NoUUID.*NoVersion.*UUID/) }]);
  config.addonDependencyMode = "optional";
  expect(warnings()).toEqual([]);
});

it("reports missing-pack policy for ordered previous chapters and explicit unlock quests", () => {
  const { config } = fixture();
  const campaign = config.campaigns[0];
  campaign.quests[0].rewards = [gem];
  const second = { ...campaign.chapters[0], id: "next", order: 2, requires: { previousChapter: true as const } };
  campaign.chapters.unshift(second);
  campaign.chapters.push({ ...second, id: "last", order: 3, requires: { quests: ["ready"], mode: "any" } });
  const hints = () => validate(config, { ...withLang(config), importedResources }).filter(issue => issue.code === "addons.chapterCross");
  expect(hints()).toMatchObject(["next", "last"].map(chapterId => ({
    severity: "info", loc: { chapterId, field: "requires" }, message: expect.stringMatching(/Gems.*已满足/),
  })));
  config.missingChapterPolicy = "blocked";
  expect(hints().every(hint => hint.message.includes("未满足"))).toBe(true);
  campaign.quests.push(node("also", { chapterId: second.id, rewards: [gem] }));
  expect(hints().map(hint => hint.loc?.chapterId)).toEqual(["last"]);
  config.addonDependencyMode = "required";
  expect(hints()).toEqual([]);
});

it("removes missing-addon markers left to right and allows consecutive bars in literals", async () => {
  const input = fixture();
  input.config.campaigns[0].quests[0].rewards = [gem];
  const { files, built } = await buildPackFiles(input);
  const path = "Quests_RP/ui/chest_screen.json";
  const text = new TextDecoder().decode(files.get(path));
  const split = "- '|chapter_locked|') - '|missing|'";
  expect(text).toContain(split);
  const issues = () => checkChestUi(files, built.tree as LayoutIndex);
  expect(issues()).toEqual([]);
  files.set(path, new TextEncoder().encode(text.replace(split, "- '|chapter_locked||missing|')")));
  expect(issues()).toEqual([]);
  files.set(path, new TextEncoder().encode(text.replace(split, "- '|chapter_locked|' - '|missing|')")));
  expect(issues().some(error => error.includes("- '|chapter_locked|' - '|missing|'"))).toBe(true);
  files.set(path, new TextEncoder().encode(text));
  const hud = "Quests_RP/ui/hud_screen.json";
  files.set(hud, new TextEncoder().encode(JSON.stringify({
    bindings: [{ source_property_name: "(#tzgq_kind - 'q' - 'b' - 'f')" }],
  })));
  expect(issues()).toEqual([expect.stringContaining(hud)]);
});

it("keeps both UUIDs for an add-on with one display title in required mode", async () => {
  const input = fixture();
  input.config.addonDependencyMode = "required";
  input.config.campaigns[0].quests[0].rewards = [gem];
  const rp = { ...pack, uuid: "22222222-2222-4222-8222-222222222222" };
  const importedResources = structuredClone(input.importedResources);
  importedResources["extra:gem"].packs.push(rp);
  const { files } = await buildPackFiles({ ...input, importedResources });
  const manifest = JSON.parse(new TextDecoder().decode(files.get("Quests_BP/manifest.json")));
  for (const { uuid, version } of [pack, rp]) expect(manifest.dependencies).toContainEqual({ uuid, version });
});
