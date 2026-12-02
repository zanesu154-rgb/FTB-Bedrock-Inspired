import { describe, expect, it } from "vitest";
import { warningCodes, minimal } from "../helpers";

describe("texture.vanilla", () => {
  it("accepts a known vanilla id", () => {
    const config = minimal();
    config.campaigns[0].quests[0].icon = "minecraft:iron_sword";
    expect(warningCodes(config)).not.toContain("texture.vanilla");
  });
  it("warns and asks for an upload when the id is unknown", () => {
    const config = minimal();
    config.campaigns[0].quests[0].icon = "minecraft:not_a_real_item";
    expect(warningCodes(config)).toContain("texture.vanilla");
  });
});
