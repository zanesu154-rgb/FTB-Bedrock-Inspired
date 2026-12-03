import { describe, expect, it } from "vitest";
import { nodeOffset } from "../../src/editor/geometry";
import { DETAIL_TOKEN } from "../../src/export/contract";
import { buildLayouts } from "../../src/export/layout";
import { loadSampleConfig } from "../../src/schema/sample";

describe("layout.js", () => {
  it("places the starter nodes and keeps tokens unique", async () => {
    const built = await buildLayouts(loadSampleConfig());
    const route = built.pages.find((page) => page.pageId === "route")!;
    expect(route.edges).toHaveLength(2);
    expect(route.actions).toHaveLength(10);
    expect(route.placed.find((action) => action.id === "ready")?.offset).toEqual(nodeOffset(36, 60));
    expect(route.placed.find((action) => action.id === "supplies")?.offset).toEqual(nodeOffset(112, 30));
    expect(route.placed.find((action) => action.id === "hunter")?.offset).toEqual(nodeOffset(112, 91));
    expect(nodeOffset(36, 60)).toEqual([105, 66]);
    expect(new Set(built.pages.map((page) => page.token)).size).toBe(built.pages.length);
    expect(built.source).toContain(DETAIL_TOKEN);
    for (const page of built.pages) expect(page.edges).toBeDefined();
  });
});
