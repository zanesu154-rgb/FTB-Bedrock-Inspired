import { expect, it } from "vitest";
import { textWidth } from "../../src/export/tooltipText";
import { gameLocales } from "../../src/export/gameLanguages";
import { signInk, signLayout, slotThresholds } from "../../src/export/bountySigns";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { bountyWoods } from "../../src/schema/quest";
import { loadSampleConfig } from "../../src/schema/sample";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, withLang } from "../helpers";

const board = {
  id: "board", titleKey: "board", icon: "book", slots: 3, maxActive: 2, refreshMinutes: 5, cooldownMinutes: 5,
  reputation: { objective: "tzgq_rep", unlocks: [{ at: 200, slots: 2, rerollDiscount: 50 }, { at: 50, slots: 1 }] },
  reroll: { cost: { type: "xp" as const, unit: "levels" as const, amount: 5 } },
  pools: [{ id: "pool", weight: 1, bounties: [{
    id: "hunt", titleKey: "hunt.title", descriptionKey: "hunt.text", icon: "book", weight: 1, reputation: 1, rarity: "legend" as const,
    timeLimitMinutes: 20, conditions: [{ id: "check", type: "checkmark" as const }], rewards: [{ id: "xp", type: "xp" as const, unit: "levels" as const, amount: 1 }],
  }] }],
};

async function build(id: "adrift" | "btb" | "journal") {
  const config = loadSampleConfig();
  config.bounties = [structuredClone(board)] as never;
  const { lang, skin } = withLang(config);
  Object.assign(lang.en_US, { board: "Board", "hunt.title": "§lHunt", "hunt.text": "One\nTwo" });
  const pack = await buildPackFiles({ config, lang, skin: { ...skin, id }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
  const read = (path: string) => new TextDecoder().decode(pack.files.get(path));
  return { read, ui: read("Quests_RP/ui/chest_screen.json"), script: read("Quests_BP/scripts/ui/chest.js") };
}

const find = (control: UiControl, name: string): UiControl | undefined => {
  for (const group of control.controls ?? []) for (const [key, child] of Object.entries(group)) {
    const found = key === name ? child : find(child, name);
    if (found) return found;
  }
};

it("draws the default skin's board as signs, with one set of labels per slot", async () => {
  const { read, ui, script } = await build("adrift");
  const data = expandChestTemplates(JSON.parse(ui)).tzgq_quest_book.controls![0].tzgq_data as UiControl;
  const root = find(data, "tzgq_bounty_board")!;
  for (const name of ["side_reputation", "side_refresh", "side_cost", "reroll", "campaigns", "return", "close"]) expect(find(root, name), name).toBeTruthy();
  for (let i = 1; i <= 6; i++) expect(find(root, `bounty_slot_${i}`), String(i)).toBeTruthy();
  expect(find(root, "bounty_slot_7")).toBeUndefined();
  // Slots past the first three open at 50, then 200 and 200.
  expect(find(find(root, "bounty_slot_3")!, "reputation_locked")).toBeUndefined();
  expect([4, 5, 6].map(i => find(find(find(root, `bounty_slot_${i}`)!, "reputation_locked")!, "need")!.text))
    .toEqual(["tzgq.bounty.unlock.50", "tzgq.bounty.unlock.200", "tzgq.bounty.unlock.200"]);
  const en = read("Quests_RP/texts/en_US.lang");
  expect(en).toContain("tzgq.bounty.unlock.200=Needs 200 reputation");
  expect(en).toContain("tzgq.bounty.sign.hunt.name=Hunt\n");
  expect(en).toContain("tzgq.bounty.sign.hunt.about=One Two\n");
  expect(read("Quests_RP/texts/ja_JP.lang")).toContain("tzgq.bounty.sign.hunt.rarity=§6");
  // Sidebar captions leave room for the longest usual time on the same line, in every language.
  for (const locale of gameLocales) {
    const text = (key: string) => new RegExp(`^${key}=(.*)$`, "m").exec(read(`Quests_RP/texts/${locale}.lang`))![1].trim();
    expect(textWidth(text("tzgq.ui.bounty_next")), locale).toBeLessThanOrEqual(82 - textWidth("59m 59s"));
    expect(textWidth(text("tzgq.ui.bounty_reputation")), locale).toBeLessThanOrEqual(82 - textWidth("9999"));
    expect(textWidth(text("tzgq.ui.bounty_price")), locale).toBeLessThanOrEqual(82 - 12 - textWidth("Lv.50"));
  }
  // The locked board of a campaign list shows no pressed or hover state.
  expect(ui).toMatch(/\(not \(not \(\(#hover_text - '\|unavailable\|'\) = #hover_text\)\)\)/);
  for (const name of ["sign_button", "sign_plate"]) expect(JSON.parse(read(`Quests_RP/textures/tzgq/bounty/${name}.json`)).nineslice_size).toBe(4);
  expect(script).toContain("signStatus");
  expect(script).not.toMatch(/@signs|@journal/);
});

it("leaves the other two boards and their scripts alone", async () => {
  for (const id of ["btb", "journal"] as const) {
    const { read, ui, script } = await build(id);
    expect(ui).not.toContain("bounty_signs_");
    expect(read("Quests_RP/texts/en_US.lang")).not.toContain("tzgq.bounty.sign.");
    expect(script).not.toMatch(/signStatus|def\.signs|@signs/);
    expect(read("Quests_BP/scripts/bounty/index.js")).not.toContain("delete slot.deadline");
  }
});

it.each([[380, 270], [280, 190], [250, 160]])("keeps signs and their text inside a %i × %i board", (width, height) => {
  const layout = signLayout(width, height, 8);
  const { s, text, icon, plate } = layout;
  expect(2 * layout.row).toBeLessThanOrEqual(height + 6);
  for (let i = 0; i < 8; i++) {
    expect(layout.at(i).x).toBeGreaterThanOrEqual(0);
    expect(layout.at(i).x + layout.width).toBeLessThanOrEqual(width);
    expect(layout.at(i).y + layout.height).toBeLessThanOrEqual(layout.contentHeight);
  }
  // The planks end at 29 texels; text stays 1.75 short of that.
  expect(text.x + text.width).toBeLessThanOrEqual(27.25 * s + 1e-6);
  expect(icon.y + icon.size).toBeLessThanOrEqual(plate.y);
  expect(text.aboutHeight).toBeGreaterThanOrEqual(8);
  expect(text.aboutY + text.aboutHeight).toBeLessThanOrEqual(text.statusY);
});

it("lists thresholds lowest first and knows the ink for every wood", () => {
  expect(slotThresholds(board)).toEqual([50, 200, 200]);
  expect(bountyWoods.filter(wood => signInk(wood) === "dark").length).toBeGreaterThan(2);
});

it("points out a name that is too long for its sign, only where signs are used", () => {
  const config = loadSampleConfig();
  config.bounties = [structuredClone(board)] as never;
  const { lang, skin } = withLang(config);
  const found = (id: "adrift" | "btb", title: string) => {
    Object.assign(lang.en_US, { "hunt.title": title });
    return validate(config, { lang, skin: { ...skin, id } }).filter(issue => issue.code === "bounty.name_width").length;
  };
  expect(found("adrift", "Hunt")).toBe(0);
  expect(found("adrift", "A very long bounty name that cannot fit on one line")).toBe(1);
  expect(found("btb", "A very long bounty name that cannot fit on one line")).toBe(0);
});
