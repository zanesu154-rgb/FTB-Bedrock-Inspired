import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { LOCKED } from "../../src/export/contract";
import { unzlibSync } from "fflate";
import { edgePixelSize, edgeTexture } from "../../src/export/raster";

const SNAPSHOT = "6bb4dc97274699820eab537b33da2a72cfe86b52fb1d46aa552bd40b4b315bd3";

describe("png encoder", () => {
  const points = [{ x: 4, y: 4 }, { x: 14, y: 14 }, { x: 30, y: 14 }];
  const bytes = () => edgeTexture(40, 20, points, LOCKED).bytes;

  it("encodes the same input to the same bytes", () => {
    expect(bytes()).toEqual(bytes());
  });

  it("matches the sha-256 snapshot", () => {
    const hash = createHash("sha256").update(bytes()).digest("hex");
    expect(hash).toBe(SNAPSHOT);
  });

  it("limits larger textures and preserves edge coverage at 45 degrees", () => {
    expect(edgePixelSize(158, 120)).toEqual({ scale: 4, width: 632, height: 480 });
    expect(edgePixelSize(512, 200)).toEqual({ scale: 4, width: 2048, height: 800 });
    expect(edgePixelSize(512, 512)).toEqual({ scale: 2, width: 1024, height: 1024 });
    const texture = bytes();
    const size = new DataView(texture.buffer, texture.byteOffset).getUint32(33);
    const rgba = unzlibSync(texture.subarray(41, 41 + size));
    expect(rgba.some((alpha, index) => (index % 641) % 4 === 0 && index % 641 !== 0 && alpha > 0 && alpha < 255)).toBe(true);
  });

  it("reverses the chevrons when dependency direction reverses", () => {
    const forward = edgeTexture(40, 20, [{x: 4, y: 10}, {x: 36, y: 10}], LOCKED).bytes;
    const reverse = edgeTexture(40, 20, [{x: 36, y: 10}, {x: 4, y: 10}], LOCKED).bytes;
    expect(reverse).not.toEqual(forward);
  });
});
