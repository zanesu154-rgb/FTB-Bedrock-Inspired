// Paths relative to the template root. Phase-two art stays out of exported packs.
export const journalRoot = "Quests_RP/textures/tzgq/journal/";
const sliced = ["highlight", "filter_ring", "stamp", "button_default", "button_hover", "button_pressed", "sheet"];
const sprites = [
  ...sliced, "arrow_l", "badge_done", "arrow_r", "bar_bg", "bar_fill", "clip", "corner_back_default", "corner_back_hover",
  "corner_back_pressed", "divider_gem", "dots", "fold_closed", "fold_open", "icon_frame", "icon_pin",
  "icon_unpin", "line_corner_bl", "line_t_right", "ribbon", "ribbon_selected", "scroll", "slot",
  "slot_done", "state_active", "state_claimable", "state_complete", "state_locked",
];
export const journalAssets = [
  ...sprites.map(name => journalRoot + "journal_" + name + ".png"),
  ...sliced.map(name => journalRoot + "journal_" + name + ".json"),
];
