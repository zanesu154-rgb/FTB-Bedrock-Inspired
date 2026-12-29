import { expect, it } from "vitest";
import { checkControlTree } from "../../src/export/checkChestUi";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { EDITED_CONTENT, editedDetail } from "../../src/export/editedUi";
import { DEFAULT_TOOLTIP_VIEWPORT } from "../../src/export/detailUi";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { blankRecipe } from "../../src/schema/recipe";
import type { QuestConfig } from "../../src/schema/quest";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadSampleConfig, loadTemplate, withLang } from "../helpers";

const crafting = () => { const recipe = blankRecipe("r", "crafting"); return { ...recipe, inputs: recipe.inputs.map(() => ({ items: [{ itemId: "minecraft:stick" }] })), output: { items: [{ itemId: "minecraft:ladder" }] } }; };
const board = (): NonNullable<QuestConfig["bounties"]> => [{ id: "board", titleKey: "board", icon: "book", slots: 1, maxActive: 1, refreshMinutes: 5, cooldownMinutes: 5, failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
  pools: [{ id: "pool", weight: 1, bounties: [{ id: "hunt", titleKey: "title", descriptionKey: "text", icon: "book", weight: 1, reputation: 1, conditions: [{ id: "check", type: "checkmark" }], rewards: [{ id: "xp", type: "xp", unit: "levels", amount: 1 }] }] }] }];

/** The controls of a name below the control that `tag` shows. */
function find(value: unknown, name: string, tag: string, inside = false): UiControl[] {
  if (Array.isArray(value)) return value.flatMap(child => find(child, name, tag, inside));
  if (!value || typeof value !== "object") return [];
  const shown = inside || JSON.stringify((value as UiControl).bindings ?? "").includes(tag);
  return Object.entries(value).flatMap(([key, child]) => [...(shown && key === name ? [child as UiControl] : []), ...find(child, name, tag, shown)]);
}
/** The layers of images below a control, summed up as the game does. */
const layers = (control: UiControl, wanted: RegExp, sum = 0, name = ""): number[] => {
  const layer = sum + (control.layer ?? 0);
  return [...(control.type === "image" && wanted.test(name) ? [layer] : []),
    ...(control.controls ?? []).flatMap(group => Object.entries(group).flatMap(([key, child]) => layers(child as UiControl, wanted, layer, name + "/" + key)))];
};

it("refuses a control without a type, which the game would drop", () => {
  const problems: string[] = [];
  checkControlTree("root", { type: "panel", controls: [{ good: { type: "image" } }, { "copy@common.empty_panel": {} }, { bad: { controls: [{ inner: { type: "label" } }] } }] }, reason => problems.push(reason));
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain("root/bad");
});

it("writes the hints of a changed quest as whole keys, which the game translates", () => {
  const drawn = JSON.stringify(editedDetail(200, DEFAULT_TOOLTIP_VIEWPORT, 160));
  for (const hint of ["submit", "claim", "choose", "lottery"]) expect(drawn).toContain(`"tzgq.ui.detail_click_${hint}"`);
  expect(drawn).not.toContain("detail_click_'");
});

it("keeps the badges of a changed quest over the pictures", () => {
  const groups = Object.assign({}, ...editedDetail(200, DEFAULT_TOOLTIP_VIEWPORT, 160, { day: true, night: true })) as Record<string, UiControl>;
  const pictures = layers(groups.edited_entries, /\/icon$/), badges = layers(groups.edited_entries, /\/(badge|time)_\w+(\/\w+)?$/);
  expect(pictures.length).toBeGreaterThan(12);
  expect(badges.length).toBeGreaterThan(24);
  expect(Math.min(...badges)).toBeGreaterThan(Math.max(...pictures));
});

it.each(["adrift", "btb", "blueprint", "journal"] as const)("draws changed quests with one shared set of controls (%s)", async id => {
  const build = async (editing: boolean) => {
    const config = loadSampleConfig();
    if (editing) config.ingameEditing = true;
    config.campaigns[0].quests[0].recipes = [crafting()];
    config.campaigns[0].quests[1].related = { deps: true };
    config.bounties = board();
    const { lang, skin } = withLang(config);
    Object.assign(lang.en_US, { board: "Board", title: "Hunt", text: "Text" });
    const { files } = await buildPackFiles({ config, lang, skin: { ...skin, id }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame, resourceNames: { en_US: {} } });
    return { files, raw: JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"))) as Record<string, UiControl> };
  };
  const [off, on] = [await build(false), await build(true)];
  expect(JSON.stringify(off.raw)).not.toMatch(/\|heads\||\|t\||\|about|_edited/);
  const text = JSON.stringify(on.raw);
  expect(text).toContain("|heads|");
  if (id !== "journal") {
    // A list is as high as its rows.
    const heights = [2, 3, 8].map(count => Object.values(find(expandChestTemplates(on.raw), "modal_body", `|modal:deps:*${count}|`)).map(body => Number(body.size![1])));
    expect(heights.map(found => found.length)).toEqual([1, 1, 1]);
    expect(heights[1][0] - heights[0][0]).toBe(18);
    expect(heights[2][0] - heights[1][0]).toBe(90);
    expect(on.raw).toHaveProperty(EDITED_CONTENT);
    // The recipes stay, only the text beside them is exchanged.
    const recipe = Object.entries(on.raw).find(([key, value]) => key.startsWith("detail_recipes_") && key !== EDITED_CONTENT && JSON.stringify(value).includes("recipe_0"))![1];
    expect(JSON.stringify(recipe)).toContain("|about_");
  }
  // Every slot the controls read exists in the container.
  const slots = JSON.parse(new TextDecoder().decode(on.files.get("Quests_BP/entities/quest_book_view.json")))["minecraft:entity"].components["minecraft:inventory"].inventory_size, used: number[] = [];
  (function walk(value: unknown): void {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) { if (key === "collection_index" && typeof child === "number") used.push(child); walk(child); }
  })(expandChestTemplates(on.raw));
  expect(Math.max(...used)).toBeLessThan(slots);
});
