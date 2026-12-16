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
  expect(hints()).toEqual([]);
});
