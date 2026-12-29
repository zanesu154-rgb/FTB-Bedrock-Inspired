import { changesToBring, codeDigits, codeRows, markBrought } from "./codes.js";

// The page of the book with the QR codes. Mirrors src/export/codesUi.ts.
const TAG = "|qr_page|";
const PAGE = 1, NOTE = 2, ROWS = 10;
const BUTTONS = { next: 3, prev: 4, mode: 5, back: 6 };

function load(code, list) {
  Object.assign(code, { list, index: 0, rows: [], digits: list.length ? codeDigits(list) : [] });
}

/** What every slot of the page holds. */
function slotsOf(code) {
  const { digits, index } = code, count = digits?.length ?? 0;
  const slots = [];
  let state = TAG + (count ? "|code|" : "");
  if (count) slots[PAGE] = { text: `§r%tzgq.ui.edit_code_page§r ${index + 1} / ${count}` };
  slots[NOTE] = { text: "§r%tzgq.ui." + (!digits ? "edit_code_many" : count ? "edit_code_steps" : "edit_code_none") };
  const button = (name, key, usable = true) => {
    slots[BUTTONS[name]] = { text: `§r%tzgq.ui.${key}`, ...(usable ? { action: name } : {}) };
    state += `|${name}|` + (usable ? "" : `|${name}_off|`);
  };
  if (index + 1 < count) button("next", "edit_code_next");
  if (index) button("prev", "edit_code_prev");
  // Worth a choice only if some are new and some are not.
  if (!code.fresh.length && code.all.length) button("mode", "edit_code_no_fresh", false);
  else if (code.fresh.length < code.all.length) button("mode", code.list === code.fresh ? "edit_code_all" : "edit_code_fresh");
  button("back", "back");
  if (count) (code.rows[index] ??= codeRows(digits[index])).forEach((text, row) => { slots[ROWS + row] = { text }; });
  slots[0] = { text: state };
  return slots;
}

/** Shows the page as it is now. `sync` writes one slot. */
export function drawCodes(code, size, sync) {
  const known = code.slots?.length;
  code.slots = slotsOf(code);
  // The state last, so that the page appears with its content. The book that was there before used other slots.
  for (let slot = known ? Math.max(known, code.slots.length) - 1 : size - 1; slot >= 0; slot--) sync(slot, code.slots[slot]);
  if (code.digits?.length && code.index === code.digits.length - 1) markBrought(code.list);
}

export function newCodes() {
  // What is new is decided once: looking at the codes marks them as brought back.
  const code = { all: changesToBring(false), fresh: changesToBring(true) };
  load(code, code.all);
  return code;
}

/** Returns true when the player wants to leave the page. */
export function pressCodes(code, action) {
  if (action === "back") return true;
  if (action === "next") code.index = Math.min(code.index + 1, code.digits.length - 1);
  if (action === "prev") code.index = Math.max(code.index - 1, 0);
  if (action === "mode") load(code, code.list === code.fresh ? code.all : code.fresh);
  return false;
}
