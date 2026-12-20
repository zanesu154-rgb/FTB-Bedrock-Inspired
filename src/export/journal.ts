import type { UiControl } from "./jsonUi";

// 208 units high, with a 16-unit inset at both ends. Relative row heights
// preserve the same bookmark count when max_size reduces the book height.
export const JOURNAL_RIBBONS = Math.floor((208 - 2 * 16) / 22);
export const JOURNAL_FIRST_ROW = 17;
const palette = ["#C43E30", "#EDC31B", "#82C85D", "#48CDB4", "#599BD9", "#9D77D3", "#DE799C", "#BD814F"];

export function journalColor(index: number, color?: string): string {
  return color ?? palette[index % palette.length];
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
