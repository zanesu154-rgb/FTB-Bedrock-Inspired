import { describe, expect, it } from "vitest";
import { panelPosition } from "../../src/editor/panelPosition";
import { applyFamilyDraft } from "../../src/editor/forms/FamilyDialog";
import { familiesContaining, itemFamily } from "../../src/skin/itemFamilies";
import { conditionTargets } from "../../src/schema/anyOf";
import type { Condition } from "../../src/schema/quest";

const bounds = { left: 100, top: 50, width: 600, height: 400 };
const panel = { width: 236, height: 180 };

describe("quest panel placement", () => {
  it("sits to the right of the node when it fits", () => {
    expect(panelPosition({ left: 200, top: 100, width: 34, height: 34 }, panel, bounds)).toEqual({ x: 242, y: 100, side: "right" });
  });
  it("flips to the left near the right edge", () => {
    expect(panelPosition({ left: 600, top: 100, width: 34, height: 34 }, panel, bounds)).toMatchObject({ x: 356, side: "left" });
  });
  it("keeps the panel inside the bounds vertically", () => {
    expect(panelPosition({ left: 200, top: 400, width: 34, height: 34 }, panel, bounds).y).toBe(270);
    expect(panelPosition({ left: 200, top: 10, width: 34, height: 34 }, panel, bounds).y).toBe(50);
  });
  it("clamps horizontally when neither side fits", () => {
    const narrow = { left: 0, top: 0, width: 300, height: 400 };
    const { x } = panelPosition({ left: 130, top: 20, width: 34, height: 34 }, panel, narrow);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + panel.width).toBeLessThanOrEqual(300);
  });
});

describe("convert to item family", () => {
  it("finds the built-in families that contain an item", () => {
    expect(familiesContaining("minecraft:oak_log", "item").map(family => family.id)).toEqual(["logs"]);
    expect(familiesContaining("minecraft:coal_ore", "block").map(family => family.id)).toEqual(["ores"]);
    expect(familiesContaining("minecraft:diamond", "item")).toEqual([]);
  });

  it("writes the same fields as the property panel dropdown", () => {
    const logs = itemFamily("logs")!;
    const entry = { id: "c", type: "collect", itemId: "minecraft:birch_log", count: 4 } as Extract<Condition, { type: "collect" }>;
    const next = applyFamilyDraft(entry, { family: logs, members: [...logs.members] }) as Extract<Condition, { type: "collect" }>;
    expect(next.itemId).toBe("minecraft:birch_log");
    expect(next.group).toBe("logs");
    expect(next.itemTag).toBe("minecraft:logs");
    expect(conditionTargets(next)).toHaveLength(logs.members.length);
    expect(next.count).toBe(4);
  });

  it("blocks never get an item tag, and custom lists drop the group", () => {
    const ores = itemFamily("ores")!;
    const block = { id: "b", type: "break_block", blockId: "minecraft:stone", count: 1 } as Extract<Condition, { type: "break_block" }>;
    const asFamily = applyFamilyDraft(block, { family: ores, members: [...ores.members] }) as Extract<Condition, { type: "break_block" }>;
    expect(asFamily.blockId).toBe(ores.members[0]);
    expect(asFamily).not.toHaveProperty("itemTag");
    const custom = applyFamilyDraft(asFamily, { members: ["minecraft:coal_ore", "minecraft:iron_ore"] }) as Extract<Condition, { type: "break_block" }>;
    expect(custom.group).toBeUndefined();
    expect(conditionTargets(custom)).toEqual(["minecraft:coal_ore", "minecraft:iron_ore"]);
  });
});
