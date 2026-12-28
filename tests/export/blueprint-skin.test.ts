import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { DESKTOP_TARGET, FULL_TARGET, fullCanvas, fullGuides, projectBook, type BookTarget } from "../../src/editor/canvasFit";
import { controlRect } from "../../src/editor/uiLayout";
import { cardLayout } from "../../src/export/bountyCards";
import { buildPackFiles } from "../../src/export/mcaddon";
import type { UiControl } from "../../src/export/jsonUi";
import { loadSampleConfig } from "../../src/schema/sample";
import type { SkinId } from "../../src/skin/frames";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, withLang } from "../helpers";

const screens = [[640, 373], [805, 360], [603, 270], [482, 216]] as const;
const kids = (control: UiControl): Record<string, UiControl> => Object.assign({}, ...control.controls ?? []);

async function pack(target: BookTarget = FULL_TARGET, change?: (config: ReturnType<typeof loadSampleConfig>) => void, id: SkinId = "blueprint") {
  const config = loadSampleConfig();
  config.bounties = [{ id: "board", titleKey: "board", icon: "book", slots: 6, refreshMinutes: 60, reroll: { cost: { type: "xp", amount: 3, unit: "levels" } }, pools: [{ id: "pool", weight: 1,
    bounties: [{ id: "hunt", weight: 1, titleKey: "hunt", descriptionKey: "hunt", icon: "book", conditions: [{ id: "a", type: "checkmark" }], rewards: [{ id: "r", type: "item", itemId: "minecraft:apple", count: 1 }] }] }] }] as never;
  change?.(config);
  const { lang, skin } = withLang(config);
  for (const locale of ["en_US", "zh_CN"]) Object.assign(lang[locale], { board: "Board", hunt: "Hunt" });
  const { files } = await buildPackFiles({ config, lang, bookTarget: target, skin: { ...skin, id }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const text = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  const ui = JSON.parse(text) as Record<string, UiControl>;
  const root = kids(ui.tzgq_quest_book).tzgq_data;
  return { files, text, ui, root, all: kids(root) };
}

describe("Blueprint skin", () => {
  it("fills every screen with three columns", async () => {
    const { root, all } = await pack();
    const pages = Object.keys(all).filter(name => name.startsWith("tzgq_page_"));
    expect(pages.length).toBeGreaterThan(1);
    for (const [width, height] of screens) {
      const base = controlRect({ x: 0, y: 0, width, height }, root);
      for (const name of pages) {
        const frame = controlRect(base, all[name]), parts = kids(all[name]);
        expect(frame).toEqual({ x: 0, y: 0, width, height });
        const at = (key: string) => controlRect(frame, parts[key]);
        expect(at("side_chapters")).toEqual({ x: 0, y: 0, width: 96, height });
        expect(at("graph")).toEqual({ x: 96, y: 0, width: width - 115, height });
        expect(at("canvas_shade")).toEqual(frame);
        expect([parts.canvas_shade.alpha, parts.side_chapters.alpha, parts.side_tools.alpha]).toEqual([0.85, 0.6, 0.75]);
        expect(at("side_tools")).toEqual({ x: width - 19, y: 0, width: 19, height });
        expect(at("side_chapters_line")).toEqual({ x: 95, y: 0, width: 1, height });
        expect(at("side_tools_line")).toEqual({ x: width - 19, y: 0, width: 1, height });
        expect(fullCanvas({ width, height }, "blueprint")).toEqual({ width: width - 115, height });
        for (const key of ["title", "shell", "outline_top"]) expect(parts[key], key).toBeUndefined();
        const chrome = all[name.replace("tzgq_page", "scroll_chrome")], rail = kids(chrome).footer;
        const area = controlRect(controlRect(base, chrome), rail);
        expect(area).toEqual({ x: width - 19, y: 0, width: 19, height });
        const tools = Object.values(kids(rail)).map(control => controlRect(area, control)).sort((a, b) => a.y - b.y);
        expect(tools.length).toBeGreaterThanOrEqual(4);
        expect(tools[0].y).toBe(0);
        tools.forEach((tool, index) => {
          expect([tool.x, tool.width, tool.height]).toEqual([area.x, 19, index ? 18 : 22]);
          if (index) expect(tool.y).toBeGreaterThanOrEqual(tools[index - 1].y + tools[index - 1].height);
          expect(tool.y + 18).toBeLessThanOrEqual(height);
        });
      }
      const shield = all.scroll_shield_all, area = controlRect(base, shield), strips = kids(shield);
      expect(Object.keys(strips)).toEqual(["scroll_shield_left", "scroll_shield_right"]);
      expect(controlRect(area, strips.scroll_shield_left)).toEqual({ x: 0, y: 0, width: 96, height });
      expect(controlRect(area, strips.scroll_shield_right)).toEqual({ x: width - 19, y: 0, width: 19, height });
    }
    expect(fullGuides("blueprint")).toMatchObject({ phone: { width: 367 }, desktop: { width: 525 } });
  });

  it("keeps the canvas of a fixed size and outlines the book", async () => {
    for (const target of [DESKTOP_TARGET, { kind: "custom", width: 420, height: 150 }] as BookTarget[]) {
      const { all } = await pack(target);
      const page = Object.entries(all).find(([name]) => name.startsWith("tzgq_page_"))![1], parts = kids(page);
      const book = projectBook(loadSampleConfig().campaigns, target, "blueprint");
      expect(page.size).toEqual([book.width + 115, book.height]);
      expect(parts.graph).toMatchObject({ offset: [96, 0], size: [book.width, book.height] });
      const frame = { x: 10, y: 10, width: book.width + 115, height: book.height };
      const edge = (side: string) => controlRect(frame, parts[`outline_${side}`]);
      expect(edge("top")).toEqual({ x: 9, y: 9, width: frame.width + 2, height: 1 });
      expect(edge("bottom")).toEqual({ x: 9, y: 10 + frame.height, width: frame.width + 2, height: 1 });
      expect(edge("left")).toEqual({ x: 9, y: 10, width: 1, height: frame.height });
      expect(edge("right")).toEqual({ x: 10 + frame.width, y: 10, width: 1, height: frame.height });
      expect(all.btb_fullscreen).toBeUndefined();
    }
  });

  it.each(["adrift", "btb", "blueprint"] as const)("keeps the button of a quest beyond the smallest screen, %s", async id => {
    const { ui } = await pack(FULL_TARGET, config => {
      const chapter = config.campaigns[0].chapters[0], page = chapter.pages[0];
      Object.assign(page, { width: 600, height: 120 });
      config.campaigns[0].quests.filter(quest => quest.pageId === page.id).forEach((quest, index) => Object.assign(quest, { x: index ? 40 + index * 50 : 575, y: 60 }));
    }, id);
    const contents = Object.entries(ui).filter(([name]) => name.startsWith("graph_scroll_content_")).map(([, content]) => kids(content).page_layer);
    const wide = contents.find(layer => layer.size![0] === 600)!;
    const quests = Object.entries(kids(wide)).filter(([key]) => key.startsWith("action_"));
    expect(quests.length).toBeGreaterThan(0);
    expect(quests.every(([, control]) => JSON.stringify(control).includes('"type":"button"'))).toBe(true);
  });

  it("draws the lines once, on a sheet that stays put under the page and the scroll bar", async () => {
    const { ui, all } = await pack();
    for (const name of [...Object.keys(all).filter(entry => entry.startsWith("tzgq_page_")), "tzgq_bounty_board"]) {
      const parts = kids(all[name]), order = Object.keys(parts);
      expect(parts.canvas_grid).toMatchObject({ tiled: true, offset: [0, 0], size: ["100%", "100%"], layer: 0 });
      expect(order.indexOf("canvas_grid")).toBeGreaterThan(order.indexOf("canvas_shade"));
      expect(JSON.stringify(all[name]).match(/blueprint_grid/g)).toHaveLength(1);
      if (name.startsWith("tzgq_page_")) expect(Object.keys(kids(ui[name.replace("tzgq_page", "graph_scroll_content")]))).toEqual(["page_layer"]);
    }
  });

  it("ships its own pictures only", async () => {
    const { files, text } = await pack();
    const used = [...new Set([...text.matchAll(/"(textures\/tzgq\/(?:btb|blueprint)_\w+)"/g)].map(match => match[1]))];
    expect(used.length).toBeGreaterThan(8);
    for (const texture of used) {
      const own = `public/skin/blueprint/${texture.replace(/^textures\/tzgq\/(btb|blueprint)_/, "")}.png`;
      expect(Buffer.from(files.get(`Quests_RP/${texture}.png`)!).equals(readFileSync(own)), texture).toBe(true);
    }
    expect([...files.keys()].filter(name => /btb_(drawer|fullscreen|glass)/.test(name))).toEqual([]);
    expect(text).not.toContain("detail_divider");
    const added = [...files].filter(([name]) => /tzgq\/(btb|blueprint)_/.test(name)).reduce((sum, [, bytes]) => sum + bytes.length, 0);
    expect(added).toBeLessThan(50_000);
    for (const other of ["adrift", "btb", "journal"] as const) {
      expect([...(await pack(FULL_TARGET, undefined, other)).files.keys()].filter(name => name.includes("blueprint")), other).toEqual([]);
    }
  });

  it("lets a little of the game through unless the author says otherwise", async () => {
    const shade = async (value: number | undefined, id: SkinId = "blueprint") => {
      const { text, all } = await pack(FULL_TARGET, config => { config.canvasTransparency = value; }, id);
      const shades = [Object.entries(all).find(([name]) => name.startsWith("tzgq_page_"))![1], ...(id === "blueprint" ? [all.tzgq_bounty_board] : [])].map(page => kids(page).canvas_shade.alpha);
      return [...new Set(shades), text.includes("$screen_background_alpha")];
    };
    expect(await shade(undefined)).toEqual([0.85, true]);
    expect(await shade(0)).toEqual([undefined, false]);
    expect(await shade(30)).toEqual([0.7, true]);
    expect(await shade(undefined, "adrift")).toEqual([0.8, false]);
  });

  it("draws the paper's lines in every dialog", async () => {
    const { text, all } = await pack(FULL_TARGET, config => {
      const reward = (id: string) => ({ id, type: "item", itemId: "minecraft:apple", count: 1 });
      config.campaigns[0].quests[0].rewards = [{ id: "lot", type: "random", pool: [1, 2, 3].map(n => ({ weight: 1, reward: reward(`r${n}`) })) }] as never;
    });
    expect(text).toContain("paper_grid_reel");
    const modals = Object.entries(all).filter(([name]) => name.startsWith("tzgq_modal_"));
    expect(modals.length).toBeGreaterThan(0);
    for (const [name, modal] of modals) expect(kids(kids(modal).modal_body).paper_grid, name).toMatchObject({ tiled: true, offset: [1, 1] });
    // A tooltip's background grows to the highest control beside it, so it must not share a panel with the frame around the tool.
    const alone = (control: UiControl) => {
      const parts = kids(control);
      if (parts.body_text) expect(Object.keys(parts)).toEqual(["background", "body_text"]);
      Object.values(parts).forEach(alone);
    };
    for (const [name, chrome] of Object.entries(all)) if (name.startsWith("scroll_chrome_")) alone(chrome);
    alone(all.tzgq_bounty_board);
  });

  it("fades only the paper of a transparent canvas", async () => {
    const { files, all } = await pack(FULL_TARGET, config => { config.canvasTransparency = 50; });
    const parts = kids(Object.entries(all).find(([name]) => name.startsWith("tzgq_page_"))![1]);
    expect(parts.canvas_shade.alpha).toBe(0.5);
    expect(parts.side_chapters.alpha).toBe(0.6);
    expect(parts.side_tools_line.alpha).toBeUndefined();
    expect([...files.keys()].some(name => name.includes("glass"))).toBe(false);
  });

  it("puts the bounty board's standing on the left and its actions among the tools", async () => {
    const { root, all } = await pack();
    const board = all.tzgq_bounty_board, parts = kids(board);
    for (const [width, height] of screens) {
      const frame = controlRect(controlRect({ x: 0, y: 0, width, height }, root), board);
      const at = (key: string) => controlRect(frame, parts[key]);
      expect(at("inner")).toEqual({ x: 96, y: 0, width: width - 115, height });
      const rows = ["side_title", "side_reputation", "side_refresh", "side_cost", "side_accepted"].map(at);
      rows.forEach((row, index) => {
        expect([row.x, row.width]).toEqual([3, 89]);
        if (index) expect(row.y).toBeGreaterThanOrEqual(rows[index - 1].y + rows[index - 1].height);
      });
      expect(["close", "campaigns", "reroll"].map(key => at(key))).toEqual([[0, 22], [23, 18], [41, 18]].map(([y, high]) => ({ x: width - 19, y, width: 19, height: high })));
    }
    expect(["close", "campaigns", "reroll"].map(key => kids(parts[key]).press.collection_index)).toEqual([29, 20, 19]);
    // The price has the script's tags of the slot that already carries it.
    const cost = kids(parts.side_cost);
    expect(cost.price_3.collection_index).toBe(19);
    const { amount, price_icon } = kids(cost.price_3);
    expect(amount).toMatchObject({ text: "Lv.3", offset: [0, 0] });
    expect(price_icon.texture).toBe("textures/items/experience_bottle");
    expect(price_icon.offset![0]).toBeGreaterThan(12);
    expect(kids(cost.need_3).amount.color).toBeDefined();
  });

  it("lists the bounties as orders that keep their shape on every screen", async () => {
    for (const slots of [1, 2, 5, 8]) {
      const { files, ui, all } = await pack(FULL_TARGET, config => { Object.assign(config.bounties![0], { slots, maxActive: 1, reputation: undefined }); });
      const content = ui.bounty_signs_0;
      expect(Object.keys(kids(content))).toHaveLength(slots);
      expect(kids(kids(all.tzgq_bounty_board).inner).signs_port.clips_children).toBe(true);
      for (const [width, height] of screens) {
        const port = { x: 0, y: 0, width: width - 115, height }, list = controlRect(port, content);
        const cards = Object.values(kids(content)).map(card => controlRect(list, card));
        const layout = cardLayout(port.width);
        expect(list.height).toBeCloseTo(layout.contentHeight(slots), 0);
        cards.forEach((card, index) => {
          const { x, y } = layout.at(index);
          expect(Math.abs(card.x - x) + Math.abs(card.y - y) + Math.abs(card.width - layout.width) + Math.abs(card.height - layout.height)).toBeLessThan(0.5);
          expect(card.x + card.width).toBeLessThanOrEqual(port.width - 6);
          expect(card.y + card.height).toBeLessThanOrEqual(list.height + 0.01);
          // The last line of the description ends above the foot.
          const order = kids(Object.values(kids(content))[index]).order, inside = controlRect(card, order), parts = kids(order);
          const [about, foot] = [controlRect(inside, parts.sign_about), controlRect(inside, parts.foot_line)];
          expect(about.y + about.height).toBeLessThanOrEqual(foot.y);
        });
        if (slots === 8 && width >= 640) expect(list.height).toBeLessThanOrEqual(height);
      }
      const script = new TextDecoder().decode(files.get("Quests_BP/scripts/ui/chest.js"));
      expect(script).toContain("def.cards");
      expect(script).not.toMatch(/@cards|@signs/);
    }
  });

  it("only lets bounties be pressed, and marks every state of an order", async () => {
    const { ui, text } = await pack();
    const card = kids(kids(ui.bounty_signs_0).bounty_slot_1);
    const shown = (control: UiControl) => JSON.stringify(control.bindings);
    expect(shown(card.select)).toContain("|bty:");
    expect(shown(card.empty)).toContain("|barrier|");
    expect(kids(card.empty).barrier.texture).toMatch(/barrier$/);
    expect(shown(card.frame_active)).toContain("|bty:active|");
    expect(shown(card.frame_ready)).toContain("|bty:ready|");
    for (const name of ["common", "uncommon", "rare", "epic", "legend"]) expect(shown(card[`rarity_${name}`])).toContain(`|rar:${name}|`);
    expect(text).not.toContain("hanging_sign");
    // The game shows nothing for an expression whose result begins with a digit, so times and counts are bound as they are.
    const find = (control: UiControl, name: string): UiControl | undefined => kids(control)[name] ?? Object.values(kids(control)).map(child => find(child, name)).find(Boolean);
    const signs = kids(find((await pack(FULL_TARGET, undefined, "adrift")).ui.bounty_signs_0, "bounty_slot_1")!);
    for (const [refill, plain] of [[card.refill, kids(card.status_active).status_plain], [signs.refill, kids(signs.ink_dark).status_plain]]) {
      expect(kids(refill).refill_timer.text).toBe("#hover_text");
      expect(kids(plain).status.text).toBe("#hover_text");
    }
    // Labels lie above the paper of their order.
    for (const [name, part] of Object.entries(kids(card.order))) if (part.type === "label") expect(part.layer, name).toBeGreaterThan(kids(card.order).paper.layer!);
  });

  it("keeps details and lists on the smallest screen", async () => {
    const { root, all } = await pack();
    const [width, height] = [482, 216], base = controlRect({ x: 0, y: 0, width, height }, root);
    for (const [name, layer] of Object.entries(all).filter(([name]) => /^tzgq_(shared_detail|detail|bounty_detail|modal)_/.test(name))) {
      const { body, modal_body } = kids(layer), rect = controlRect(controlRect(base, layer), body ?? modal_body);
      expect(rect.y, name).toBeGreaterThanOrEqual(0);
      expect(rect.y + rect.height, name).toBeLessThanOrEqual(height);
      const grid = body && kids(body).paper_grid;
      if (grid) expect(controlRect(rect, grid)).toEqual({ x: rect.x + 1, y: rect.y + 1, width: rect.width - 2, height: rect.height - 2 });
    }
  });
});
