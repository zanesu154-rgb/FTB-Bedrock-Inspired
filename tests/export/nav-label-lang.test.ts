import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { loadSampleConfig } from "../../src/schema/sample";
import { parseLang } from "../../src/schema/lang";
import { context, loadPublicFrame, loadTemplate } from "../helpers";

it("generates localized counted arrow labels for every neighbour count that can occur", async () => {
  const config = loadSampleConfig();
  const quests = config.campaigns[0].quests;
  const hub = quests.find(quest => quest.id === "hunter")!;
  hub.deps = ["ready", "supplies"];
  const { lang, skin } = context();
  const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
  const { files } = await buildPackFiles({ config, lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Nav labels", version: [1, 0, 0], bpHeader: id(1), bpData: id(2), bpScript: id(3), rpHeader: id(4), rpModule: id(5) } });
  const read = (name: string) => parseLang(new TextDecoder().decode(files.get(`Quests_RP/texts/${name}.lang`)!));
  const zh = read("zh_CN"), en = read("en_US");
  expect(zh["tzgq.nav.prev_2"]).toBe(`${zh["tzgq.ui.prev_quests"]}（2）`);
  expect(en["tzgq.nav.prev_2"]).toBe(`${en["tzgq.ui.prev_quests"]} (2)`);
  expect(zh["tzgq.nav.prev_3"]).toBeUndefined();
  const ui = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!);
  // Each possible label is static and localized; the runtime picks one by tag.
  expect(ui).toContain("|nav:n:2|");
  expect(ui).toContain("tzgq.nav.prev_2");
  expect(ui).toContain("|nav:t:ready|");
  expect(ui).not.toContain('"text":"#hover_text","localize":true,"max_size":[150,40]');
});
