import { describe, expect, it } from "vitest";
import { CLAIMABLE, FRAME_PREFIX } from "../../src/export/contract";
import { buildJsonUi } from "../../src/export/jsonUi";
import { buildLayouts } from "../../src/export/layout";
import { loadSampleConfig } from "../../src/schema/sample";

describe("json ui", () => {
  it("binds claimable badges and keeps edges under frames", async () => {
    const built = await buildLayouts(loadSampleConfig());
    const ui = buildJsonUi(built.pages) as { layouts: Record<string, { controls?: Record<string, { layer?: number; collection_index?: number; controls?: Record<string, { layer?: number; bindings?: { source_property_name?: string }[] }>[] }>[] }> };
    const route = built.pages.find((page) => page.pageId === "route")!;
    const panel = ui.layouts[`tzgq_layout_${route.layoutId}`];
    const indexes = new Set<number>();
    let edgeLayer = 99;
    let frameLayer = -1;
    const claims: string[] = [];
    for (const entry of panel.controls ?? []) {
      for (const [name, control] of Object.entries(entry)) {
        if (typeof control.collection_index === "number") indexes.add(control.collection_index);
        if (name.startsWith("tzgq_edge_")) edgeLayer = control.layer ?? edgeLayer;
        for (const child of control.controls ?? []) {
          if (child.tzgq_frame?.layer !== undefined) frameLayer = child.tzgq_frame.layer;
          const binding = child.tzgq_claimable?.bindings?.[0]?.source_property_name ?? "";
          if (binding) claims.push(binding);
        }
      }
    }
    const count = route.actions.length + route.edges.length;
    for (let index = 0; index < count; index++) expect(indexes.has(index)).toBe(true);
    expect(edgeLayer).toBeLessThan(frameLayer);
    expect(claims.some((binding) => binding.includes(`${FRAME_PREFIX}milestone_${CLAIMABLE}`))).toBe(true);
  });
});
