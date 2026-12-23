import { expect, it } from "vitest";
import { expandChestControl } from "../../src/export/chestTemplates";
import { hasTag } from "../../src/export/detailUi";
import { journalDetails } from "../../src/export/journalDetailUi";
import { journalFlowPages } from "../../src/export/journalUi";
import type { UiControl } from "../../src/export/jsonUi";
import { buildLayouts } from "../../src/export/layout";
import { minimal, node } from "../helpers";

const children = (control: UiControl): Record<string, UiControl> => Object.assign({}, ...control.controls ?? []);
const gate = (control: UiControl, slot: number, tag: string) => {
  expect(control.collection_index).toBe(slot);
  expect(control.bindings?.at(-1)?.source_property_name).toBe(hasTag(tag));
};

it("exports a fixed journal sheet with full-height scroll content, centred narrow pages and per-chapter navigation", async () => {
  const config = minimal();
  const campaign = config.campaigns[0];
  const first = campaign.chapters[0];
  first.pages[0].height = 421;
  first.pages.push({ ...first.pages[0], id: "two", width: 312 });
  campaign.chapters.push({ ...first, id: "last", order: 2, pages: [{ ...first.pages[0] }] });
  campaign.quests.push(...Array.from({ length: 16 }, (_, i) => node("node" + i,
    { frameSize: 20, x: 80, y: 30 + 24 * i })));
  const { pages } = await buildLayouts(config, undefined, true);
  const d = pages[0].detailStart!;
  const contents: Record<string, UiControl> = {};
  const flow = journalFlowPages(pages, contents, () => "textures/test");
  const sheets = flow.map((entry, i) => {
    const root = entry["tzgq_flow_" + pages[i].layoutId];
    gate(root, 0, "|flow:" + pages[i].layoutId + "|");
    expect(root.size).toEqual([320, 210]);
    const sheet = children(expandChestControl(contents, root));
    expect(sheet.title.offset).toEqual([11, 8]);
    expect(sheet.dots.offset).toEqual([11, 17]);
    expect(sheet.close).toMatchObject({ offset: [303, 4], size: [13, 13], collection_index: d });
    expect(sheet.viewport).toMatchObject({ offset: [4, 22], size: [312, i === 2 ? 184 : 166] });
    expect(children(children(root).viewport)["scroll@common.scrolling_panel"].$scroll_box_mouse_image_control)
      .toBe("chest.journal_scroll_thumb");
    return sheet;
  });
  expect(sheets[2].footer).toBeUndefined();
  const footer = children(sheets[0].footer);
  expect(footer.divider.offset).toEqual([140, 191]);
  expect(footer.number.text).toBe("1 / 2");
  expect(children(sheets[1].footer).number.text).toBe("2 / 2");
  for (const [i, key] of ["prev", "next"].entries()) {
    const button = footer[key];
    expect(button.offset).toEqual([121 + 60 * i, 195]);
    gate(children(button).enabled, d + 39, "|" + key + "|");
    expect(children(children(button).enabled).press.collection_index).toBe(d + 1 + i);
  }
  const layer = children(sheets[0].viewport).page_layer;
  expect(layer).toMatchObject({ offset: [46, 0], size: [220, 421] });
  expect(children(sheets[1].viewport).page_layer.offset).toEqual([0, 0]);
  const firstNode = children(layer).node_0;
  expect(firstNode).toMatchObject({ offset: [26, 26], size: [28, 28] });
  const button = children(children(firstNode).normal).press;
  expect(button).toMatchObject({ offset: [-2, -2], size: [32, 32], collection_index: 1 });
  // A click hides the sheet before the button is released, so a pressed face would stay on.
  expect(button.pressed_control).toBe("default");
  for (const state of ["default", "hover"]) {
    expect(children(button)[state].texture).toMatch(new RegExp("journal_node_" + state + "$"));
  }
  const nodeUI = children(firstNode);
  expect(nodeUI.icon).toMatchObject({ offset: [6, 6], size: [16, 16] });
  for (const key of ["claimable", "complete", "locked"]) expect(nodeUI[key].offset).toEqual([21, -2]);
  gate(nodeUI.secret, d + 11, "|q0|");
  expect(children(nodeUI.secret).question.text).toBe("?");
  expect(children(nodeUI.secret).press).toBeUndefined();
  const custom = children(children(layer).node_16);
  gate(custom.normal, d + 12, "|n0|");
  // The task last opened from the sheet looks like any other: its pressed frame read as a stuck button.
  expect(custom.selected).toBeUndefined();
  expect(custom.icon).toMatchObject({ offset: [4, 4], size: [13, 13] });
  expect(children(custom.normal).press.collection_index).toBe(17);
  const shared = children(journalDetails(pages, undefined, new Map())).journal_shared;
  const entry = children(children(shared).footer).flowchart;
  gate(entry, d + 1, "|flowchart|");
  expect(children(entry).press.collection_index).toBe(d + 1);
  expect(children(children(entry).caption).text.text).toBe("tzgq.ui.journal_flowchart");
});
