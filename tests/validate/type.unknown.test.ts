import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("type.unknown", () => {
  it("accepts checkmark", () => {
    expect(errorCodes(minimal())).not.toContain("type.unknown");
  });
  it("flags an unknown condition type", () => {
    const config = minimal();
    (config.campaigns[0].quests[0].conditions[0] as { type: string }).type = "dance";
    expect(errorCodes(config)).toContain("type.unknown");
  });
});
