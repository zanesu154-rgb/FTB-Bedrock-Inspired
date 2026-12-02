import { describe, expect, it } from "vitest";
import { warningCodes, minimal, node, withLang } from "../helpers";

describe("edge.diverge", () => {
  it("does not warn when edges are still derived", () => {
    const config = minimal();
    config.campaigns[0].quests.push(node("next", { x: 100, y: 40, deps: ["ready"] }));
    delete config.campaigns[0].chapters[0].pages[0].edges;
    expect(warningCodes(config, withLang(config))).not.toContain("edge.diverge");
  });
  it("warns when a manual edge list drops a same-page dependency", () => {
    const config = minimal();
    config.campaigns[0].quests.push(node("next", { x: 100, y: 40, deps: ["ready"] }));
    config.campaigns[0].chapters[0].pages[0].edges = [];
    expect(warningCodes(config, withLang(config))).toContain("edge.diverge");
  });
});
