import { expect, it } from "vitest";
import { computeGuiLayout } from "../../src/editor/guiLayout";
import { screenSize } from "../../src/editor/geometry";

const shell = screenSize(512, 200, 2);
it("centers the fixed shell in simulated GUI units", () => {
  expect(computeGuiLayout({ width: 1920, height: 1080 }, 2, shell)).toMatchObject({
    scale: 2, screen: { width: 960, height: 540 }, fits: true,
    origin: { x: 177, y: 131 },
  });
  expect(computeGuiLayout({ width: 2400, height: 1080 }, 3, shell)).toMatchObject({
    scale: 3, screen: { width: 800, height: 360 }, fits: true,
    origin: { x: 97, y: 41 },
  });
});

it("fits auto at the largest supported integer and reports overflow", () => {
  const hd = { width: 1280, height: 720 };
  expect(computeGuiLayout(hd, "auto", shell)).toMatchObject({ scale: 2, maxScale: 2, fits: true });
  expect(computeGuiLayout(hd, 3, shell)).toMatchObject({ scale: 3, maxScale: 2, fits: false });
  expect(computeGuiLayout({ width: 320, height: 200 }, "auto", shell)).toMatchObject({ scale: 1, maxScale: 0, fits: false });
  expect(computeGuiLayout({ width: 3840, height: 2160 }, "auto", shell).scale).toBe(4);
});
