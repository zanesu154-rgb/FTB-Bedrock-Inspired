import { describe, expect, it } from "vitest";
import { pageEdges } from "../../src/schema/edges";
import { loadSampleConfig } from "../../src/schema/sample";
import { context, errorCodes } from "../helpers";

describe("sample campaign", () => {
  const config = loadSampleConfig();

  it("derives same-page edges and keeps cross-chapter deps off the line", () => {
    expect(pageEdges(config, "trail", "start", "route")).toEqual([
      { from: "ready", to: "supplies" },
      { from: "ready", to: "hunter" },
    ]);
    expect(pageEdges(config, "trail", "beyond", "expedition")).toEqual([{ from: "nether", to: "wastes" }]);
    expect(pageEdges(config, "trail", "beyond", "expedition").some((edge) => edge.from === "supplies")).toBe(false);
  });

  it("validates without errors", () => {
    expect(errorCodes(config, context())).toEqual([]);
  });
});
