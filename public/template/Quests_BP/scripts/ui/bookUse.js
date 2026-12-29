import { system } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { openSearchForm } from "../search/form.js";
import { lastPinMessage } from "./pins.js";
import { ui } from "./session.js";

// Using the book while sneaking searches quests, and the hints that say so (docs/spec/ingame-search.md §1).
const TOLD = "tzgq:book_use_told";
const AIM_TICKS = 1200;
const HINT_TICKS = 30;
const PIN_TICKS = 60;
const TELL_TICKS = 60;
const OPEN_TICKS = 10;
/** Texts that name the book, or a quest, in the language of the player. The author can rename the book. */
const naming = (id, ...keys) => ({ translate: "tzgq.ui." + id, with: { rawtext: keys.map(translate => ({ translate })) } });
const BOOK_NAME = "tzgq.ui.book";
const states = new Map();

function stateOf(id) {
  if (!states.has(id)) states.set(id, {});
  return states.get(id);
}

export const forgetBookUse = id => states.delete(id);

/** The quest that the next opening of the book goes to, chosen in the search. */
export function aimedQuest(id) {
  const state = states.get(id);
  if (state?.aim && system.currentTick > state.aim.until) state.aim = undefined;
  return state?.aim;
}

export function takeAimedQuest(id) {
  const aim = aimedQuest(id);
  if (aim) states.get(id).aim = undefined;
  return aim;
}

export function openSearch(player) {
  const state = stateOf(player.id);
  if (state.searching) return;
  state.searching = true;
  state.aim = undefined;
  openSearchForm(player, campaigns, (campaign, quest) => {
    state.aim = { campaign: campaign.id, quest: quest.id, title: quest.titleKey, until: system.currentTick + AIM_TICKS };
    state.hintAt = 0;
  }).catch(error => {
    console.warn(`[TZGQ] Search failed: ${error}`);
    if (player.isValid) player.sendMessage(ui("error"));
  }).finally(() => { state.searching = false; });
}

// @edit-begin
/** The next opening of the book goes to the QR codes of the changes. */
export function aimCodes(player) {
  Object.assign(stateOf(player.id), { aim: { codes: true, until: system.currentTick + AIM_TICKS }, hintAt: 0 });
  player.sendMessage(naming("edit_code_open", BOOK_NAME));
}

// @edit-end
/** The item and the book in front of the player can both report the same use. */
export function useWhileSneaking(player) {
  const state = stateOf(player.id);
  if (!aimedQuest(player.id)) return openSearch(player);
  if (state.waiting) return;
  state.waiting = true;
  // Some devices do not open the book while sneaking. The quest stays chosen for the next try.
  system.runTimeout(() => {
    state.waiting = false;
    if (player.isValid && player.isSneaking && aimedQuest(player.id)) player.sendMessage(ui("book_stand"));
  }, OPEN_TICKS);
}

/** Three lines in the chat, once per player. `where` is "bag" or "feet" for a book just given, else undefined. */
export function tellBookUse(player, where) {
  const state = stateOf(player.id);
  if (state.told || state.telling) return;
  if (player.getDynamicProperty(TOLD) === true) { state.told = true; return; }
  state.telling = true;
  system.runTimeout(() => {
    state.telling = false;
    if (!player.isValid) return;
    // The prefix says which add-on is speaking.
    for (const line of [naming(where ? "book_given_" + where : "book_how", BOOK_NAME), ui("book_how_open"), ui("book_how_search")]) {
      player.sendMessage({ rawtext: [{ text: "[BTB] " }, line] });
    }
    player.setDynamicProperty(TOLD, true);
    state.told = true;
  }, TELL_TICKS);
}

/** Adds the line about searching below the name of the item. Returns whether it was missing. */
export function describeBook(item) {
  if (item.getRawLore().length) return false;
  item.setLore([ui("book_lore")]);
  return true;
}

/** Every tick while the book is in the player's hand. */
export function bookHeld(player, bag, open) {
  const state = stateOf(player.id);
  const slot = player.selectedSlotIndex;
  if (state.slot !== slot) {
    state.slot = slot;
    const item = bag.getItem(slot);
    if (item && describeBook(item)) bag.setItem(slot, item);
  }
  if (!state.told) tellBookUse(player);
  const aim = aimedQuest(player.id);
  if (aim) aim.held = true;
  const text = open || state.searching ? undefined
    : /*@edit*/aim?.codes ? naming("edit_code_open", BOOK_NAME) : /*@end*/aim ? naming("book_aimed", BOOK_NAME, aim.title) : player.isSneaking ? naming("book_sneak", BOOK_NAME) : undefined;
  if (!text) { state.hintAt = 0; return; }
  const now = system.currentTick;
  if (now < (state.hintAt ?? 0) || now - lastPinMessage(player.id) < PIN_TICKS) return;
  player.onScreenDisplay.setActionBar(text);
  state.hintAt = now + HINT_TICKS;
}

/** The book is not in the hand. A quest chosen with the command waits until the book is taken out once. */
export function bookPutAway(id) {
  const state = states.get(id);
  if (!state) return;
  state.slot = undefined;
  if (state.aim?.held) state.aim = undefined;
}
