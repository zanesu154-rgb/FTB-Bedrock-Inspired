import { uiText } from "../i18n/messages";
import type { UiControl } from "../export/jsonUi";
import type { Rect } from "./nineSlice";

const anchors: Record<string, [number, number]> = {
  top_left: [0, 0], top_middle: [.5, 0], top_right: [1, 0],
  left_middle: [0, .5], center: [.5, .5], right_middle: [1, .5],
  bottom_left: [0, 1], bottom_middle: [.5, 1], bottom_right: [1, 1],
};

function dimension(value: number | string, available: number) {
  if (typeof value === "number") return value;
  if (value === "fill") return available;
  const pixels = /^(-?[\d.]+)px$/.exec(value);
  if (pixels) return Number(pixels[1]);
  const match = /^(-?[\d.]+)%(?:\s*([+-])\s*([\d.]+)px)?$/.exec(value);
  if (!match) throw new Error(uiText("error.uiLayout.9", { p0: value }));
  return available * Number(match[1]) / 100 + Number(match[3] ?? 0) * (match[2] === "-" ? -1 : 1);
}

export function controlRect(parent: Rect, control: UiControl, intrinsic?: { width: number; height: number }): Rect {
  const [w, h] = control.size ?? ["100%", "100%"];
  let width = w === "default" ? intrinsic?.width ?? parent.width : dimension(w, parent.width);
  // "56.25%x" is a share of the control's own width.
  const ofWidth = typeof h === "string" && /^([\d.]+)%x$/.exec(h);
  let height = ofWidth ? width * Number(ofWidth[1]) / 100 : h === "default" ? intrinsic?.height ?? parent.height : dimension(h, parent.height);
  if (Array.isArray(control.min_size)) {
    width = Math.max(width, dimension(control.min_size[0], parent.width));
    height = Math.max(height, dimension(control.min_size[1], parent.height));
  }
  // Labels use max_size to wrap, which the browser does itself.
  if (Array.isArray(control.max_size) && control.type !== "label") {
    width = Math.min(width, dimension(control.max_size[0], parent.width));
    height = Math.min(height, dimension(control.max_size[1], parent.height));
  }
  const from = anchors[control.anchor_from ?? "center"];
  const to = anchors[control.anchor_to ?? "center"];
  if (!from || !to) throw new Error(uiText("error.uiLayout.10"));
  const [x, y] = Array.isArray(control.offset) ? control.offset : [0, 0];
  return {
    x: parent.x + parent.width * from[0] - width * to[0] + dimension(x, parent.width),
    y: parent.y + parent.height * from[1] - height * to[1] + dimension(y, parent.height),
    width, height,
  };
}
