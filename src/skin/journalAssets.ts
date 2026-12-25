// Paths relative to the template root.
export const journalRoot = "Quests_RP/textures/tzgq/journal/";
// Licence of the borrowed journal art. Packs that carry the art must carry this file.
export const journalLicense = "Quests_RP/PORTHOLE_QUEST_LICENSE.txt";
const sliced = ["bar_bg", "highlight", "filter_ring", "stamp", "button_default", "button_hover", "button_pressed", "sheet"];
const sprites = [
  ...sliced, "arrow_l", "badge_claimable", "badge_done", "arrow_r", "clip", "corner_back_default", "corner_back_hover",
  "corner_back_pressed", "dots", "fold_closed", "fold_open", "icon_frame", "icon_pin", "book",
  "icon_unpin", "ribbon", "ribbon_selected", "scroll", "slot", "lot_fade_left", "lot_fade_right", "lot_frame",
  "slot_done", "title_divider", "tree_t", "tree_l", "tree_v", "state_active", "state_claimable", "state_complete", "state_locked",
];
export const journalBaseAssets = [
  ...sprites.map(name => journalRoot + "journal_" + name + ".png"),
  ...sliced.map(name => journalRoot + "journal_" + name + ".json"),
];

const flowSlices = ["node_default", "node_hover", "node_pressed"];
export const journalFlowAssets = [
  ...[...flowSlices, "divider_full", "badge_lock", "close_default", "close_hover", "close_pressed"]
    .map(name => journalRoot + "journal_" + name + ".png"),
  ...flowSlices.map(name => journalRoot + "journal_" + name + ".json"),
  ...["prev", "next"].flatMap(direction => ["", "_hover", "_pressed"].map(state =>
    journalRoot + "pat_" + direction + state + ".png")),
];
export const journalAssets = [...journalBaseAssets, ...journalFlowAssets];

// Source pieces are composited at export time. Only the baked lines go into the pack.
export const journalLineAssets = [
  "line_px", "line_corner_bl", "line_corner_br", "line_corner_tl", "line_corner_tr",
  "line_t_up", "line_t_down", "line_t_left", "line_t_right", "line_cross",
  "arrow_d", "arrow_u", "arrow_l", "arrow_r",
].map(name => journalRoot + "journal_" + name + ".png");
// Drawn by the editor's journal; the pack gets one picture per length instead (journalBar.ts).
const editorAssets = [".png", ".json"].map(type => journalRoot + "journal_bar_fill" + type);
export const journalInputs = new Set([...journalAssets, ...journalLineAssets, ...editorAssets]);
