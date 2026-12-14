import { expect, it } from "vitest";
import { CHEST_UI_WARNING_BYTES } from "../../src/export/detailUi";
import { buildPackFiles, controlsWarning, countControls } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, minimal, node, withLang } from "../helpers";

it("includes paginated modal controls in the 200-quest export size and warning", async () => {
  const exportFixture = async (count: number) => {
    const config = minimal();
    const campaign = config.campaigns[0];
    campaign.chapters[0].pages = Array.from({ length: Math.ceil(count / 20) }, (_, index) => ({
      id: `page_${index}`, width: 220, height: 220,
    }));
    campaign.quests = Array.from({ length: count }, (_, index) => node(`quest_${index}`, {
      pageId: `page_${Math.floor(index / 20)}`, x: 30 + (index % 5) * 40, y: 30 + (Math.floor(index / 5) % 4) * 40,
    }));
    const { lang, skin } = withLang(config);
    return buildPackFiles({
      config, lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate(),
    });
  };

  const single = await exportFixture(1);
  const large = await exportFixture(200);
  const bytes = large.files.get("Quests_RP/ui/chest_screen.json")!;
  const ui = JSON.parse(new TextDecoder().decode(bytes));
  const controls = ui.tzgq_quest_book.controls[0].tzgq_data.controls;
  const modal = controls.filter((group: Record<string, unknown>) => Object.keys(group)[0].startsWith("tzgq_modal_"));
  expect(large.built.modals.filter(entry => entry.tag.startsWith("|modal:list:"))).toHaveLength(25);
  expect(large.uiStats.modal).toBe(modal.reduce((total: number, group: unknown) => total + Buffer.byteLength(JSON.stringify(group)), 0));
  expect(large.uiStats.components.modals).toBe(large.uiStats.modal);
  expect(large.uiStats.modal).toBeGreaterThan(single.uiStats.modal);
  expect(large.uiStats.total).toBe(bytes.length);
  expect(large.uiStats.total).toBeGreaterThanOrEqual(CHEST_UI_WARNING_BYTES);
  expect(large.uiStats.warning).toBe(true);
});

it("exports 64 nodes without confirming a density warning and counts nested controls", async () => {
  const config = minimal();
  const campaign = config.campaigns[0];
  Object.assign(campaign.chapters[0].pages[0], { width: 340, height: 340 });
  campaign.quests = Array.from({ length: 64 }, (_, i) => node("quest_" + i, {
    x: 30 + (i % 8) * 40, y: 30 + Math.floor(i / 8) * 40,
  }));
  const { lang, skin } = withLang(config);
  const result = await buildPackFiles({ config, lang, skin, identity: newIdentity(), loadFrame: loadPublicFrame, template: loadTemplate() });
  const { estimateBookControls } = await import("../../src/export/mcaddon");
  expect(await estimateBookControls(config, lang, skin.id)).toBe(result.uiStats.controls);
  expect(result.uiStats.controls).toBeGreaterThan(2000);
});

it("counts nested controls but not bindings and warns only above 2750", () => {
  const panel = { controls: Array(2749).fill({}), bindings: [{}, {}] };
  const root = { controls: [{ panel }] };
  expect(countControls(root)).toBe(2750);
  expect(controlsWarning(countControls(root), "zh_CN")).toBe("");
  panel.controls.push({});
  expect(controlsWarning(countControls(root), "zh_CN")).toMatch(/2751.*可能影响开书速度/);
});
