import { describe, expect, it } from "vitest";
import { fitPageScale, screenToWorld, viewCamera, zoomAt } from "../../src/editor/geometry";

describe("quest camera", () => {
  const stage = { w: 800, h: 500 };
  const page = { w: 158, h: 120 };

  it("uses integer fit above native size and fits oversized pages on a phone", () => {
    expect(fitPageScale(800, 500, 158, 120)).toBe(4);
    expect(fitPageScale(390, 600, 512, 200)).toBe(390 / 512);
  });

  it("shows world past the page box when the stage is wider", () => {
    const camera = viewCamera(stage.w, stage.h, page.w, page.h, 1, { x: 0, y: 0 });
    const right = screenToWorld(stage.w, stage.h / 2, { left: 0, top: 0 }, camera);
    expect(right.x).toBeGreaterThan(page.w);
  });

  it("keeps the world point under the cursor when zooming", () => {
    const before = viewCamera(stage.w, stage.h, page.w, page.h, 1, { x: 40, y: -20 });
    const mx = 300;
    const my = 180;
    const world = screenToWorld(mx, my, { left: 0, top: 0 }, before);
    const next = zoomAt(stage.w, stage.h, page.w, page.h, 1, { x: 40, y: -20 }, mx, my, 2);
    const after = viewCamera(stage.w, stage.h, page.w, page.h, next.zoom, next.pan);
    const again = screenToWorld(mx, my, { left: 0, top: 0 }, after);
    expect(again.x).toBeCloseTo(world.x, 6);
    expect(again.y).toBeCloseTo(world.y, 6);
  });
});
