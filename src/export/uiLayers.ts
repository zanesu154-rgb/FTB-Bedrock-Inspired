import type { UiControl } from "./jsonUi";

const NATIVE_SCROLL_LAYER = 50;

/** Relative layer of the page panel inside the viewport, including the scrolling template. */
export function pagePanelLayer(scrolling: boolean, native = true) {
  return scrolling ? 2 + (native ? NATIVE_SCROLL_LAYER : 0) : 1;
}

/** Include the native scrolling template's content ancestry when it is available. */
export function cumulativeUiLayer(path: readonly UiControl[], nativeContentPath?: readonly UiControl[]): number {
  return path.reduce((total, control) => total + (control.layer ?? 0) +
    (typeof control.$scrolling_content === "string" ? nativeContentPath?.reduce((sum, node) => sum + (node.layer ?? 0), 0) ?? NATIVE_SCROLL_LAYER : 0), 0);
}
