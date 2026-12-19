import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { canonicalize } from "../../src/export/configJs";
import { parseConfig } from "../../src/schema/quest";
import { decodeBackup, encodeBackup } from "../../src/store/backup";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";

it("keeps old backups unchanged and round trips separated and explicitly empty display groups", async () => {
  const project = await decodeBackup(readFileSync("public/downloads/tzgq-tree-preview-backup.json","utf8"));
  const [, a, b] = project.config.campaigns[0].quests;
  expect(a).not.toHaveProperty("reveal");
  a.visibility = "hidden";
  a.reveal = {quests:[b.id], mode: 2};
  b.visibility = "secret";
  b.revealEmpty = true;
  const restored = await decodeBackup(await encodeBackup(project, project.view!, []));
  expect(restored.config.campaigns[0].quests.slice(1,3)).toEqual([a,b]);
  expect(JSON.stringify(canonicalize(restored.config))).not.toContain("revealEmpty");
  for (const invalid of [0, -1, 1.5]) {
    a.reveal.mode = invalid;
    expect(() => parseConfig(project.config)).toThrow();
  }
  delete a.reveal.mode;
  a.reveal.quests = [];
  expect(() => parseConfig(project.config)).toThrow();
  a.reveal.quests = Array.from({length:16}, (_,i) => "id_" + i);
  expect(() => parseConfig(project.config)).not.toThrow();
  a.reveal.quests.push("overflow");
  expect(() => parseConfig(project.config)).toThrow();
});

it("changes only the quest configuration and conditional visibility handler, not layout or art", async () => {
  const config = loadSampleConfig();
  const target = config.campaigns[0].quests[1];
  target.visibility = "hidden";
  const input = {config, ...context(), template:loadTemplate(), loadFrame:loadPublicFrame, identity:newIdentity()};
  const original = canonicalize(config);
  const before = await buildPackFiles(input);
  target.reveal = {quests:["hunter"]};
  const after = await buildPackFiles(input);
  Object.assign(original.campaigns[0].quests[1]!, {reveal:target.reveal});
  expect(canonicalize(config)).toStrictEqual(original);
  const store = "Quests_BP/scripts/progress/store.js";
  expect([...after.files.keys()].sort()).toEqual([...before.files.keys()].sort());
  const diff = [...after.files.keys()].filter(key => !Buffer.from(after.files.get(key)!).equals(Buffer.from(before.files.get(key)!)));
  expect(diff.sort()).toEqual(["Quests_BP/scripts/config/quests_config.js",store]);
  expect(new TextDecoder().decode(before.files.get(store))).not.toContain("function revealed");
  const source = new TextDecoder().decode(after.files.get(store));
  expect(source).toContain("function revealed");
  expect(source).not.toContain("@reveal");
  target.reveal.mode = "any";
  const independent = await buildPackFiles(input);
  expect(canonicalize(config).campaigns[0].quests[1]).toMatchObject({ reveal: { quests: ["hunter"], mode: "any" } });
  expect([...independent.files.keys()].filter(key =>
    !Buffer.from(independent.files.get(key)!).equals(Buffer.from(after.files.get(key)!))
  )).toEqual(["Quests_BP/scripts/config/quests_config.js"]);
});
