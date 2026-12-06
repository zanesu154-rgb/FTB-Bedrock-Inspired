import { expect, it } from "vitest";
import { canvasWheelAction } from "../../src/editor/canvasWheel";

const wheel = { deltaX: 0, deltaY: 100, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false };

it("scrolls both axes and sends Shift wheel to selection resizing only when selected", () => {
  expect(canvasWheelAction(wheel, false, 400)).toEqual({ kind: "pan", x: 0, y: 100 });
  expect(canvasWheelAction({ ...wheel, deltaX: 40 }, false, 400)).toEqual({ kind: "pan", x: 40, y: 100 });
  expect(canvasWheelAction({ ...wheel, shiftKey: true }, false, 400)).toEqual({ kind: "pan", x: 100, y: 0 });
  expect(canvasWheelAction({ ...wheel, shiftKey: true, deltaX: -100, deltaY: 0 }, true, 400)).toEqual({ kind: "resize", steps: 1 });
});

it("recognizes both platform modifiers used for cursor-centered zoom", () => {
  expect(canvasWheelAction({ ...wheel, ctrlKey: true, deltaY: -100 }, false, 400)).toMatchObject({ kind: "zoom" });
  expect(canvasWheelAction({ ...wheel, metaKey: true }, true, 400)).toMatchObject({ kind: "zoom" });
});
