import { expect, it } from "vitest";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { EDITED_CONTENT } from "../../src/export/editedUi";
import type { UiControl } from "../../src/export/jsonUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { blankRecipe } from "../../src/schema/recipe";
import type { QuestConfig } from "../../src/schema/quest";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadSampleConfig, loadTemplate, withLang } from "../helpers";

const crafting = () => { const recipe = blankRecipe("r", "crafting"); return { ...recipe, inputs: recipe.inputs.map(() => ({ items: [{ itemId: "minecraft:stick" }] })), output: { items: [{ itemId: "minecraft:ladder" }] } }; };
const board = (): NonNullable<QuestConfig["bounties"]> => [{ id: "board", titleKey: "board", icon: "book", slots: 1, maxActive: 1, refreshMinutes: 5, cooldownMinutes: 5, failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
  pools: [{ id: "pool", weight: 1, bounties: [{ id: "hunt", titleKey: "title", descriptionKey: "text", icon: "book", weight: 1, reputation: 1, conditions: [{ id: "check", type: "checkmark" }], rewards: [{ id: "xp", type: "xp", unit: "levels", amount: 1 }] }] }] }];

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
    expect(text).toContain("|modal:deps:*|");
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
