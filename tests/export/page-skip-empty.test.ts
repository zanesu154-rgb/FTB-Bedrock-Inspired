import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { buildPackFiles } from "../../src/export/mcaddon";
import { canonicalize } from "../../src/export/configJs";
import { validate } from "../../src/schema/validate";
import { decodeBackup, encodeBackup } from "../../src/store/backup";
import { newIdentity } from "../../src/store/progressMode";

it("round trips the optional flag and only advises on public, non-lookahead pages", async () => {
  const project = await decodeBackup(readFileSync("public/downloads/tzgq-tree-preview-backup.json","utf8"));
  const campaign = project.config.campaigns[0];
  const page = campaign.chapters[0].pages[0];
  expect(page.skipWhenEmpty).toBeUndefined();
  const hint = () => validate(project.config, context()).find(i => i.code === "page.skipUnused");
  expect(hint()).toBeUndefined();
  page.skipWhenEmpty = true;
  expect(hint()?.severity).toBe("info");
  const restored = await decodeBackup(await encodeBackup(project, project.view!, []));
  expect(restored.config.campaigns[0].chapters[0].pages[0].skipWhenEmpty).toBe(true);
  page.visibilityMode = "lookahead";
  expect(hint()).toBeUndefined();
  page.visibilityMode = "all";
  campaign.quests[0].visibility = "hidden";
  expect(hint()).toBeUndefined();
});

it("omits false, exports only opted-in flags, keeps layout slots and validates the generated book", async () => {
  const config = loadSampleConfig();
  const page = config.campaigns[0].chapters[0].pages[0];
  const original = canonicalize(config);
  page.skipWhenEmpty = false;
  expect(canonicalize(config)).toStrictEqual(original);
  const input = { config, ...context(), template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() };
  const before = await buildPackFiles(input);
  page.skipWhenEmpty = true;
  const after = await buildPackFiles(input);
  const path = "Quests_BP/scripts/ui/chest.js";
  const read = (bytes?: Uint8Array) => new TextDecoder().decode(bytes);
  expect(read(before.files.get(path))).not.toContain("skipPage(");
  expect(read(after.files.get(path))).toContain("skipPage(");
  expect(read(after.files.get(path))).not.toContain("@skipPages");
  const expected = structuredClone(original);
  Object.assign(expected.campaigns[0].chapters[0].pages[0], {skipWhenEmpty:true});
  expect(canonicalize(config)).toStrictEqual(expected);
  const diff = [...after.files.keys()].filter(key => !Buffer.from(after.files.get(key)!).equals(Buffer.from(before.files.get(key)!)));
  expect(diff.sort()).toEqual([path, "Quests_BP/scripts/config/quests_config.js", "Quests_RP/ui/chest_screen.json"].sort());
});
