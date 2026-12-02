import { describe, expect, it } from "vitest";
import { errorCodes, minimal } from "../helpers";

describe("node.orphan", () => {
  it("accepts a quest on its page", () => {
    expect(errorCodes(minimal())).not.toContain("node.orphan");
  });
  it("flags a quest whose page does not exist", () => {
    const config = minimal();
    config.campaigns[0].quests[0].pageId = "missing";
    expect(errorCodes(config)).toContain("node.orphan");
  });
});
