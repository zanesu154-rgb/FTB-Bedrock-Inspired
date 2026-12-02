import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("texture.unknown", () => {
  it("accepts a prototype icon", () => {
    expect(errorCodes(minimal())).not.toContain("texture.unknown");
  });
  it("flags an icon the skin does not have", () => {
    const config = minimal();
    config.campaigns[0].quests[0].icon = "missing_icon";
    expect(errorCodes(config)).toContain("texture.unknown");
  });
});
