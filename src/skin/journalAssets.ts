// Paths relative to the template root. Phase-two art stays out of exported packs.
export const journalRoot = "Quests_RP/textures/tzgq/journal/";
const sliced = ["bar_bg", "bar_fill", "highlight", "filter_ring", "stamp", "button_default", "button_hover", "button_pressed", "sheet"];
const sprites = [
  ...sliced, "arrow_l", "badge_claimable", "badge_done", "arrow_r", "clip", "corner_back_default", "corner_back_hover",
  "corner_back_pressed", "dots", "fold_closed", "fold_open", "icon_frame", "icon_pin", "book",
  "icon_unpin", "ribbon", "ribbon_selected", "scroll", "slot", "lot_fade_left", "lot_fade_right", "lot_frame",
  "slot_done", "title_divider", "tree_t", "tree_l", "tree_v", "state_active", "state_claimable", "state_complete", "state_locked",
];
export const journalAssets = [
  ...sprites.map(name => journalRoot + "journal_" + name + ".png"),
  ...sliced.map(name => journalRoot + "journal_" + name + ".json"),
];
