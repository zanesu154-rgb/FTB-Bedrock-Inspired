import { describe, expect, it } from "vitest";
import { errorCodes, minimal, node, withLang } from "../helpers";

describe("dep.cycle", () => {
  it("accepts a chain", () => {
    const config = minimal();
    config.campaigns[0].quests.push(node("next", { x: 100, y: 40, deps: ["ready"] }));
    expect(errorCodes(config, withLang(config))).not.toContain("dep.cycle");
  });
  it("flags a cycle", () => {
    const config = minimal();
    config.campaigns[0].quests[0].deps = ["next"];
    config.campaigns[0].quests.push(node("next", { x: 100, y: 40, deps: ["ready"] }));
    expect(errorCodes(config, withLang(config))).toContain("dep.cycle");
  });
});
