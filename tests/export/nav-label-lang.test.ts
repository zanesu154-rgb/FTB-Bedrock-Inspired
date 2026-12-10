import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { loadSampleConfig } from "../../src/schema/sample";
import { parseLang } from "../../src/schema/lang";
import { context, loadPublicFrame, loadTemplate } from "../helpers";

it("uses fixed localized arrow tooltips and opens a compact list beside the arrow for every neighbour count", async () => {
  const config = loadSampleConfig();
  const quests = config.campaigns[0].quests;
  const hub = quests.find(quest => quest.id === "hunter")!;
  hub.deps = ["ready", "supplies"];
  const { lang, skin } = context();
  const id = (last: number) => `00000000-0000-4000-8000-00000000000${last}`;
  const { files, built } = await buildPackFiles({ config, lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { name: "Nav labels", version: [1, 0, 0], bpHeader: id(1), bpData: id(2), bpScript: id(3), rpHeader: id(4), rpModule: id(5) } });
  const read = (name: string) => parseLang(new TextDecoder().decode(files.get(`Quests_RP/texts/${name}.lang`)!));
  const zh = read("zh_CN"), en = read("en_US");
  expect(zh["tzgq.ui.nav_view_prev"]).toBe("查看依赖项");
  expect(zh["tzgq.ui.nav_none_next"]).toBe("无后续任务");
  expect(en["tzgq.ui.nav_view_next"]).toBeTruthy();
  expect(Object.keys(zh).some(key => key.startsWith("tzgq.nav."))).toBe(false);
  const ui = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!);
  expect(ui).not.toContain("|nav:n:");
  expect(ui).not.toContain("|nav:t:");
  // A quest with a single prerequisite still gets its list, anchored beside the left arrow.
  const single = quests.find(quest => quest.deps.length === 1)!;
  const list = built.modals.find(modal => modal.tag === `|modal:deps:${config.campaigns[0].id}:${single.id}|`);
  expect(list).toMatchObject({ anchor: "left", rows: [{ action: { kind: "modal_quest", id: single.deps[0] } }] });
  expect(built.modals.find(modal => modal.tag === `|modal:deps:${config.campaigns[0].id}:hunter|`)?.rows).toHaveLength(2);
});
