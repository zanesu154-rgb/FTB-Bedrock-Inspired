import { bookFitSize } from "./canvasFit";

type Size = { width: number; height: number };
export type GuiScale = "auto" | 1 | 2 | 3 | 4;

export function computeGuiLayout(resolution: Size, guiScale: GuiScale, shell: Size) {
  // Approximate Bedrock's auto GUI scale with the largest supported integer
  // at which the complete shell fits in the logical screen.
  const maxScale = Math.min(4, Math.floor(Math.min(resolution.width / shell.width, resolution.height / shell.height)));
  const scale = guiScale === "auto" ? Math.max(1, maxScale) : guiScale;
  const screen = { width: resolution.width / scale, height: resolution.height / scale };
  return {
    scale, maxScale, screen, fits: scale <= maxScale,
    origin: { x: (screen.width - shell.width) / 2, y: (screen.height - shell.height) / 2 },
  };
}

export function simulationMetrics(area: Size, resolution: Size, guiScale: GuiScale, page: Size, chapterCount = 0, frame?: Size) {
  // Automatic preview fits the actual page into the quest book's canvas.
  const gui = computeGuiLayout(resolution, guiScale, frame ?? bookFitSize(page, chapterCount));
  const displayScale = Math.min(area.width / resolution.width, area.height / resolution.height, 1);
  return { gui, displayScale, pixelsPerUnit: gui.scale * displayScale };
}

export type Simulation = { resolution: Size; guiScale: GuiScale };
export const DEFAULT_SIMULATION: Simulation = { resolution: { width: 1920, height: 1080 }, guiScale: "auto" };
