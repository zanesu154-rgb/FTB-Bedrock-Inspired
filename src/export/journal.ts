import type { UiControl } from "./jsonUi";

export const JOURNAL_RIBBONS = 8; // Slots 4–11, followed by campaign navigation.
export const stampColors = { active: "#B23A2E", claimable: "#D9772B", complete: "#5B8C3A", locked: "#8A8A8A" };
export function slotCount(value?: string | number) {
  return value == null || String(value) === "1" ? undefined : String(value);
}
export const JOURNAL_FIRST_ROW = 17;
const palette = ["#C43E30", "#EDC31B", "#82C85D", "#48CDB4", "#599BD9", "#9D77D3", "#DE799C", "#BD814F"];

export function journalColor(index: number, color?: string): string {
  return color ?? palette[index % palette.length];
}

// Use the selected ribbon’s opaque white highlight pixel for the exact
// paper ruling color (#C9B48A) instead of darkening the brown sprites.
export function journalLine(x: number, y: number, width: number, height: number): UiControl {
  return {
    type: "image", texture: "textures/tzgq/journal/journal_ribbon_selected",
    uv: [1, 1], uv_size: [1, 1], color: [201 / 255, 180 / 255, 138 / 255],
    keep_ratio: false, anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [width, height],
  };
}

export function journalScroll(contentName: string): UiControl {
  return {
    anchor_from: "top_left", anchor_to: "top_left", size: ["100%", "100%"], offset: [0, 0],
    $show_background: false, $scrolling_content: "chest." + contentName,
    $scroll_size: [2, "100%"], $scroll_size_touch: [2, "100%"],
    $scroll_bar_left_padding_size: [0, 0], $scroll_bar_right_padding_size: [0, 0],
    $scroll_bar_left_padding_size_touch: [0, 0], $scroll_bar_right_padding_size_touch: [0, 0],
    $scroll_bar_contained_touch: false, $view_port_size_touch: ["fill", "100%"],
    $scroll_box_visible_touch: true, $scroll_track_image_control: "common.empty_panel",
    $scroll_box_mouse_image_control: "chest.journal_scroll_thumb", $scroll_box_touch_image_control: "chest.journal_scroll_thumb",
    $scrolling_pane_size: ["100%", "100%"], $scrolling_pane_offset: [0, 0],
  };
}
