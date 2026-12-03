import { describe, expect, it } from "vitest";
import { edgePolyline } from "../../src/editor/geometry";
import { pageEdges } from "../../src/schema/edges";
import { loadSampleConfig } from "../../src/schema/sample";

describe("edge geometry", () => {
  it("follows a moved node and leaves the other line alone", () => {
    const config = loadSampleConfig();
    const quests = config.campaigns[0].quests;
    const [toSupplies, toHunter] = pageEdges(config, "trail", "start", "route");
    const beforeSupplies = edgePolyline(quests, toSupplies);
    const beforeHunter = edgePolyline(quests, toHunter);
    quests.find((quest) => quest.id === "supplies")!.x += 8;
    const afterSupplies = edgePolyline(quests, toSupplies);
    const afterHunter = edgePolyline(quests, toHunter);
    expect(afterSupplies[afterSupplies.length - 1]).not.toEqual(beforeSupplies[beforeSupplies.length - 1]);
    expect(afterHunter).toEqual(beforeHunter);
    expect(afterSupplies[0]).not.toEqual(beforeSupplies[0]);
  });
});
