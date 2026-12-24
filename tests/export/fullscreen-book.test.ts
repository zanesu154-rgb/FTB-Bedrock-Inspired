import { describe, expect, it } from "vitest";
import { FULL_SCREENS, FULL_TARGET, canvasViewport, defaultPageSize, fullCanvas, fullGuides, projectBook, type BookTarget } from "../../src/editor/canvasFit";
import { controlRect } from "../../src/editor/uiLayout";
import { buildPackFiles } from "../../src/export/mcaddon";
import { btbFrame } from "../../src/export/chestUi";
import { fullFixedLayer } from "../../src/export/clipLayer";
import type { UiControl } from "../../src/export/jsonUi";
import { identityForTarget } from "../../src/export/packIdentity";
import { loadSampleConfig } from "../../src/schema/sample";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadTemplate, minimal, node, withLang } from "../helpers";

/** GUI sizes measured in game on 2026-12-24: computer 80%, phone 60%, 80% and 100%. */
const screens = [[640, 373], [805, 360], [603, 270], [482, 216]] as const;
type Rect = ReturnType<typeof controlRect>;
const kids = (control: UiControl): Record<string, UiControl> => Object.assign({}, ...control.controls ?? []);

async function chest(skin: "adrift" | "btb", target: BookTarget = FULL_TARGET) {
  const config = loadSampleConfig();
  config.bounties = [{ id: "board", titleKey: "board", icon: "book", slots: 6, refreshMinutes: 60, pools: [{ id: "pool", weight: 1,
    bounties: [{ id: "hunt", weight: 1, titleKey: "hunt", descriptionKey: "hunt", icon: "book", conditions: [{ id: "a", type: "checkmark" }], rewards: [{ id: "r", type: "item", itemId: "minecraft:apple", count: 1 }] }] }] }] as never;
  const { lang, skin: view } = withLang(config);
  for (const locale of ["en_US", "zh_CN"]) Object.assign(lang[locale], { board: "Board", hunt: "Hunt" });
  const { files } = await buildPackFiles({ config, lang, bookTarget: target, skin: { ...view, id: skin }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const ui = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"))) as Record<string, UiControl>;
  const root = kids(ui.tzgq_quest_book).tzgq_data;
  return { ui, root, all: kids(root) };
}

describe.each(["adrift", "btb"] as const)("full-screen book, %s skin", skin => {
  it("fits every measured screen", async () => {
    const { root, all } = await chest(skin);
    const pages = Object.keys(all).filter(name => name.startsWith("tzgq_page_"));
    expect(pages.length).toBeGreaterThan(1);
    for (const [width, height] of screens) {
      const screen = { x: 0, y: 0, width, height };
      const base = controlRect(screen, root);
      const margin = (rect: Rect) => [rect.x, rect.y, width - rect.x - rect.width, height - rect.y - rect.height];
      for (const name of pages) {
        const frame = controlRect(base, all[name]);
        expect(margin(frame)).toEqual([8, 8, 8, 8]);
        const graph = controlRect(frame, kids(all[name]).graph);
        const canvas = canvasViewport(fullCanvas({ width, height }, skin), skin);
        expect([graph.width, graph.height]).toEqual([canvas.width, canvas.height]);
        const chrome = all[name.replace("tzgq_page", "scroll_chrome")];
        const footer = controlRect(controlRect(base, chrome), kids(chrome).footer);
        expect(footer.y).toBeGreaterThanOrEqual(graph.y + graph.height);
        expect(footer.y + footer.height).toBeLessThan(frame.y + frame.height);
        // The strips that stop presses outside the canvas meet its edges and reach the edges of the screen.
        const shield = all.scroll_shield_all, area = controlRect(base, shield);
        expect(margin(area)).toEqual([0, 0, 0, 0]);
        const strip = (side: string) => controlRect(area, kids(shield)[`scroll_shield_${side}`]);
        expect(strip("top").height).toBe(graph.y);
        expect(strip("left").width).toBe(graph.x);
        expect(strip("right").x).toBe(graph.x + graph.width);
        expect(strip("bottom").y).toBe(graph.y + graph.height);
        expect(strip("bottom").y + strip("bottom").height).toBe(height);
        expect(strip("right").x + strip("right").width).toBe(width);
      }
      const board = all.tzgq_bounty_board, frame = controlRect(base, board);
      expect(margin(frame)).toEqual([8, 8, 8, 8]);
      const inside = (parent: Rect, control: UiControl) => {
        for (const child of Object.values(kids(control))) {
          const rect = controlRect(parent, child);
          expect(rect.width).toBeGreaterThan(0);
          expect(rect.height).toBeGreaterThan(0);
          expect(rect.x).toBeGreaterThanOrEqual(parent.x);
          expect(rect.x + rect.width).toBeLessThanOrEqual(parent.x + parent.width);
          expect(rect.y + rect.height).toBeLessThanOrEqual(parent.y + parent.height);
        }
      };
      inside(frame, board);
      if (skin === "btb") {
        const drawer = all.btb_drawer_chrome, chrome = controlRect(base, drawer), page = kids(all[pages[0]]);
        const canvas = controlRect(controlRect(base, all[pages[0]]), page.canvas_shade);
        const open = controlRect(chrome, kids(drawer).btb_drawer), toggle = controlRect(chrome, kids(drawer).btb_drawer_toggle);
        expect([open.y, open.height]).toEqual([canvas.y, canvas.height]);
        expect(toggle.y + toggle.height / 2).toBe(canvas.y + canvas.height / 2);
      }
    }
  });

  it("keeps every detail and list on the screen", async () => {
    const { root, all } = await chest(skin);
    const layers = Object.entries(all).filter(([name]) => /^tzgq_(shared_detail|detail|bounty_detail|modal)_/.test(name));
    expect(layers.length).toBeGreaterThan(10);
    for (const [width, height] of screens) {
      const base = controlRect({ x: 0, y: 0, width, height }, root);
      for (const [name, layer] of layers) {
        const { body, modal_body } = kids(layer), panel = body ?? modal_body;
        const rect = controlRect(controlRect(base, layer), panel);
        expect(rect.y, name).toBeGreaterThanOrEqual(0);
        expect(rect.y + rect.height, name).toBeLessThanOrEqual(height);
        if (!body) continue;
        expect(rect.height, name).toBe(Math.min(224, height - 4));
        const parts = kids(body), bottom = rect.y + rect.height;
        const at = (key: string) => parts[key] && controlRect(rect, parts[key]);
        // The footer keeps its distance from the bottom, and the description ends above it.
        for (const key of ["back", "inspect", "bounty_accept"]) if (at(key)) expect(bottom - at(key).y, key).toBe(23);
        if (at("divider_bottom")) expect(bottom - at("divider_bottom").y).toBe(29);
        if (at("description_scroll")) {
          expect(at("description_scroll").y - rect.y).toBe(104);
          expect(bottom - at("description_scroll").y - at("description_scroll").height).toBe(32);
        }
      }
    }
  });

  it("centres pages that fit and lets the others scroll from the top", async () => {
    const { ui, all } = await chest(skin);
    for (const name of Object.keys(all).filter(entry => entry.startsWith("tzgq_page_"))) {
      const content = ui[name.replace("tzgq_page", "graph_scroll_content")];
      expect(content).toMatchObject({ size: ["100%", "100%c"], min_size: ["100%", "100%"] });
      expect(kids(content).page_layer).toMatchObject({ anchor_from: "center", anchor_to: "center", offset: [0, 0] });
      // Every quest keeps its button: the shields stop the ones outside the canvas.
      const quests = Object.entries(kids(kids(content).page_layer)).filter(([key]) => key.startsWith("action_"));
      expect(quests.every(([, control]) => JSON.stringify(control).includes('"type":"button"'))).toBe(true);
    }
    expect(Object.keys(all).filter(name => name.startsWith("scroll_shield_"))).toEqual(["scroll_shield_all"]);
  });
});

it("matches the size of BTB's compact chrome", () => {
  const book = projectBook([], FULL_TARGET, "btb");
  expect(btbFrame(book)).toEqual({ width: FULL_SCREENS.phone.width - 16, height: FULL_SCREENS.phone.height - 16 });
});

it("draws fixed backgrounds without knowing the screen", () => {
  const layer = { texture: "t", pixels: [1024, 576] as [number, number], scroll: "fixed" as const, opacity: 1 };
  const area = fullGuides("adrift").desktop;
  expect(fullFixedLayer({ ...layer, fit: "stretch" } as never, area)).toEqual([{ offset: [0, 0], size: ["100%", "100%"] }]);
  expect(fullFixedLayer({ ...layer, fit: "tile" } as never, area)).toEqual([{ offset: [0, 0], size: ["100%", "100%"], tiled: true }]);
  const [cover] = fullFixedLayer({ ...layer, fit: "cover" } as never, area);
  expect(cover).toMatchObject({ size: ["100%", "56.25%x"], min_size: ["100%", "100%"], anchor_from: "center", anchor_to: "center" });
  expect(controlRect({ x: 0, y: 0, width: 400, height: 100 }, cover)).toEqual({ x: 0, y: -62.5, width: 400, height: 225 });
  expect(controlRect({ x: 0, y: 0, width: 400, height: 300 }, cover)).toEqual({ x: 0, y: 0, width: 400, height: 300 });
  // A placed picture keeps its distance from the middle.
  const [placed] = fullFixedLayer({ ...layer, fit: "stretch", placement: { x: area.width / 2 - 50, y: 10, width: 100, height: 40 } } as never, area);
  expect(controlRect({ x: 0, y: 0, width: 353, height: 146 }, { anchor_from: "top_left", anchor_to: "top_left", ...placed })).toEqual({ x: 126.5, y: 10, width: 100, height: 40 });
});

it("hints about phones and warns about computers", () => {
  const issues = (x: number, width: number) => {
    const config = minimal();
    config.campaigns[0].chapters[0].pages[0].width = width;
    config.campaigns[0].quests = [node("ready", { x })];
    return validate(config, context({ bookTarget: FULL_TARGET })).filter(issue => issue.code.startsWith("layout."));
  };
  const { phone, desktop } = fullGuides("adrift");
  expect([phone.width, desktop.width]).toEqual([353, 511]);
  expect(issues(170, 340)).toEqual([]);
  expect(issues(20, 400)).toMatchObject([{ severity: "info", code: "layout.fullPhone" }]);
  expect(issues(380, 400)).toMatchObject([{ severity: "info", code: "layout.fullPhone" }]);
  expect(issues(20, 600)).toMatchObject([{ severity: "warning", code: "layout.canvas" }]);
});

it("starts new pages at a size a phone shows without scrolling", () => {
  const page = defaultPageSize(FULL_TARGET), { phone } = fullGuides("adrift");
  expect(page.width).toBeLessThanOrEqual(phone.width);
  expect(page.height).toBeLessThanOrEqual(phone.height);
});

it("updates the resource pack players already have", () => {
  const identity = { ...newIdentity(), rpTarget: "desktop" as const };
  expect(identityForTarget(identity, "full").rpHeader).toBe(identity.rpHeader);
  expect(identityForTarget(identity, "phone").rpHeader).not.toBe(identity.rpHeader);
});
