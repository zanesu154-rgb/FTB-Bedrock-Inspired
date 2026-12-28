import { describe, expect, it } from "vitest";
import { formattedRuns, stripFormatting } from "../../src/editor/mcText";
import { lootTableGroup, lootTableName, OFFICIAL_LOOT_TABLES } from "../../src/editor/lootTables";
import { ENTITY_FAMILY_ART, OFFICIAL_ENTITY_FAMILIES } from "../../src/skin/itemFamilies";
import { canvasViewport, projectBook } from "../../src/editor/canvasFit";
import { editorEntryShift } from "../../src/editor/DetailEditor";

describe("official mappings", () => {
  it("names every vanilla loot table", () => {
    const missing = OFFICIAL_LOOT_TABLES.filter(path => !lootTableName(path, "zh_CN") || !lootTableName(path, "en_US"));
    expect(missing).toEqual([]);
    expect(lootTableName("chests/simple_dungeon", "zh_CN")).toBe("地牢箱子");
    expect(lootTableName("entities/zombie", "zh_CN")).toBe("僵尸掉落");
    expect(lootTableName("custom/thing", "zh_CN")).toBeUndefined();
    expect(lootTableGroup("chests/village/village_mason")).toBe("chests");
    expect(lootTableGroup("entities/zombie")).toBe("entities");
  });

  it("uses the behavior pack's families with a carousel of current entities", () => {
    expect(OFFICIAL_ENTITY_FAMILIES.monster.members).toContain("minecraft:creeper");
    expect(OFFICIAL_ENTITY_FAMILIES.fish.name.zh_CN).toBe("鱼");
    // Bedrock's "animal" family is not cows and pigs.
    expect(OFFICIAL_ENTITY_FAMILIES.animal.members).not.toContain("minecraft:cow");
    expect(ENTITY_FAMILY_ART.monster.members.slice(0, 3)).toEqual(["minecraft:zombie", "minecraft:skeleton", "minecraft:creeper"]);
    expect(ENTITY_FAMILY_ART.villager.members).toEqual(["minecraft:villager_v2"]);
    expect(Object.values(ENTITY_FAMILY_ART).every(family => family.members.length <= 8)).toBe(true);
  });

  it("splits § colours and resets", () => {
    expect(formattedRuns("收集 3 个§e火把§r！")).toEqual([
      { text: "收集 3 个", style: {} }, { text: "火把", style: { color: "#ffff54" } }, { text: "！", style: {} },
    ]);
    // Bedrock keeps bold and italic when the colour changes.
    expect(formattedRuns("§l§eA§wB")).toEqual([
      { text: "A", style: { fontWeight: "bold", color: "#ffff54" } }, { text: "B", style: { fontWeight: "bold", color: "#8bb3ff" } },
    ]);
    expect(stripFormatting("§l§eA§rB")).toBe("AB");
  });

  it("grows the book so a page is fully inside the canvas border", () => {
    const campaigns = [{ chapters: [{ pages: [{ width: 494, height: 200 }] }] }];
    expect(canvasViewport(projectBook(campaigns, { kind: "desktop" }, "btb"), "btb").width).toBe(494);
    expect(canvasViewport(projectBook(campaigns, { kind: "desktop" }, "adrift"), "adrift").width).toBe(494);
  });

  it("centres the icons together with the add button while editing", () => {
    expect(editorEntryShift(0, 2)).toEqual({ x: -12, y: 0 });
    // The "+" after six icons starts the second row, so the first moves up.
    expect(editorEntryShift(0, 6)).toEqual({ x: 0, y: -8 });
    expect(editorEntryShift(7, 8)).toEqual({ x: -12, y: 0 });
    expect(editorEntryShift(11, 12)).toEqual({ x: 0, y: 0 });
  });
});
