import { wrapTooltipText } from "./tooltipText";
import type { UiControl } from "./jsonUi";

export const JOURNAL_RIBBONS = 8; // Slots 4–11, followed by campaign navigation.
export const stampColors = { active: "#B23A2E", claimable: "#D9772B", complete: "#5B8C3A", locked: "#8A8A8A" };
export function slotCount(value?: string | number) {
  return value == null || String(value) === "1" ? undefined : String(value);
}
export const JOURNAL_FIRST_ROW = 17;
// Book coordinates use the book image's top-left as the origin. UI units.
export const JOURNAL_BOOK = [320, 208] as const;
/** The book plus what sticks out of it: the open bookmark (16) and the clip (11). Kept symmetric so the book stays centred. */
export const JOURNAL_FRAME = { width: JOURNAL_BOOK[0] + 34, height: JOURNAL_BOOK[1] + 26 } as const;
/** Fixed flowchart popup. The inner box is the editable area below the title bar. */
export const JOURNAL_FLOW = { width: 320, height: 210, inner: { x: 4, y: 22, width: 312, height: 184 } } as const;
// Offsets from detailStart while the flowchart replaces the book. The 28
// state stacks and the navigation stack are never themselves clicked.
export const JOURNAL_FLOW_SLOTS = { close: 0, prev: 1, next: 2, ribbon: 3, states: 11, navigation: 39, group: 16 } as const;
export const JOURNAL_LEFT_PAGE = { x: 10, y: 9, right: 120, bottom: 198 };
export const JOURNAL_RIGHT_PAGE = { x: 131, y: 8, right: 305, bottom: 199 };
export const JOURNAL_LEFT_CONTENT = { x: 14, y: 13, width: 102, height: 181 };
export const JOURNAL_RIGHT_CONTENT = { x: 135, y: 12, width: 162, height: 183 };
export const JOURNAL_CLIP = { width: 58, height: 21, centerX: 218, bite: 2 };
export const JOURNAL_CORNER = { width: 28, height: 28 };
// List name widths in UI units (after the state icon, arrow and claim badge).
export const JOURNAL_WRAP = { quest: 72, chapter: 80 } as const;
export const JOURNAL_WRAP_KEY = "tzgq.jl.";

export const JOURNAL_MAX_LINES = 3;

/** Break a list name into at most three lines; the label clips anything past the last. */
export function journalLines(text: string, width: number): string {
  const plain = wrapTooltipText(text, width + 4).split("\n");
  // Prefer moving a short "（…）" to the next line whole, unless that costs another line.
  const grouped = wrapTooltipText(text, width + 4, true).split("\n");
  const lines = grouped.length <= plain.length ? grouped : plain;
  if (lines.length <= JOURNAL_MAX_LINES) return lines.join("\n");
  // Rejoin the overflow; only Latin words lost a space at the break.
  const rest = lines.slice(JOURNAL_MAX_LINES - 1).reduce((joined, line) =>
    joined + (/[A-Za-z0-9]$/.test(joined) && /^[A-Za-z0-9]/.test(line) ? " " : "") + line);
  return [...lines.slice(0, JOURNAL_MAX_LINES - 1), rest].join("\n");
}

export const JOURNAL_RIBBON = { collapsed: 10, selected: 16, pitch: 16, top: 24 };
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

export const inkColor = (hex: string): [number, number, number] =>
  [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
