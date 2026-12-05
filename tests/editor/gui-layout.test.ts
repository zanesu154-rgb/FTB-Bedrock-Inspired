import { expect, it } from "vitest";
import { computeGuiLayout, simulationMetrics } from "../../src/editor/guiLayout";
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

it("fits each page in auto mode and reports clipping for a forced scale", () => {
  const viewport = { width: 1200, height: 800 };
  const screen = { width: 1920, height: 1080 };
  const route = { width: 158, height: 120 };
  const wide = { width: 512, height: 200 };
  const small = simulationMetrics(viewport, screen, "auto", route);
  const large = simulationMetrics(viewport, screen, "auto", wide);
  expect(small.gui).toMatchObject({ scale: 4, fits: true });
  expect(large.gui).toMatchObject({ scale: 3, maxScale: 3, fits: true });
  expect(simulationMetrics(viewport, screen, 4, wide).gui.fits).toBe(false);
});
