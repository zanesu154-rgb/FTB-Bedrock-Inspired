import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("count.invalid", () => {
  it("accepts a positive count", () => {
    const config = minimal();
    config.campaigns[0].quests[0].conditions = [{ id: "planks", type: "collect", itemId: "minecraft:oak_planks", count: 4 }];
    expect(errorCodes(config)).not.toContain("count.invalid");
  });
  it("flags zero", () => {
    const config = minimal();
    config.campaigns[0].quests[0].conditions = [{ id: "planks", type: "collect", itemId: "minecraft:oak_planks", count: 0 }];
    expect(errorCodes(config)).toContain("count.invalid");
  });
});
