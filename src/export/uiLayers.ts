import type { UiControl } from "./jsonUi";

/** Include the native scrolling template's content ancestry when it is available. */
export function cumulativeUiLayer(path: readonly UiControl[], nativeContentPath?: readonly UiControl[]): number {
  return path.reduce((total, control) => total + (control.layer ?? 0) +
    (typeof control.$scrolling_content === "string" ? nativeContentPath?.reduce((sum, node) => sum + (node.layer ?? 0), 0) ?? 50 : 0), 0);
}
