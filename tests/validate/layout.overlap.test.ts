import { describe, expect, it } from "vitest";
import { errorCodes, minimal, node, withLang } from "../helpers";

describe("layout.overlap", () => {
  it("allows boxes that only touch", () => {
    const config = minimal();
    config.campaigns[0].quests.push(node("next", { x: 74, y: 40 }));
    expect(errorCodes(config, withLang(config))).not.toContain("layout.overlap");
  });
  it("flags intersecting boxes", () => {
    const config = minimal();
    config.campaigns[0].quests.push(node("next", { x: 50, y: 40 }));
    expect(errorCodes(config, withLang(config))).toContain("layout.overlap");
  });
});
