import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { LOCKED } from "../../src/export/contract";
import { encodePNG } from "../../src/export/png";
import { EDGE_COLORS, rasterPolyline } from "../../src/export/raster";

const SNAPSHOT = "6f696b8e7624853e5be3a243a2888cbb93b3340c4fe3bb13f33916c7acaa164e";

describe("png encoder", () => {
  const rgba = rasterPolyline(40, 16, [{ x: 2, y: 2 }, { x: 20, y: 8 }, { x: 30, y: 4 }], EDGE_COLORS[LOCKED]);

  it("encodes the same buffer to the same bytes", () => {
    expect(encodePNG(rgba, 40, 16)).toEqual(encodePNG(rgba, 40, 16));
  });

  it("matches the sha-256 snapshot", () => {
    const hash = createHash("sha256").update(encodePNG(rgba, 40, 16)).digest("hex");
    expect(hash).toBe(SNAPSHOT);
  });
});
