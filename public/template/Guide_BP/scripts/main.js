// A book to read. It shares nothing with quest books, so both can be in one world. docs/spec/guide-book.md
import { ItemStack, system, world } from "@minecraft/server";
import { bookItem, bookId, buttonItem, starterBook, viewEntity, viewTitle } from "./generated/window.js";
import { home, placeOf, render } from "./place.js";
import { itemStack } from "./items.js";
import { loadRead, saveRead } from "./read.js";

const RECEIVED = `tzgq:g:${bookId}:given`;
const FALLBACK_ICON = "minecraft:book";
/** Ticks until the next item of a recipe that has several. */
const TURN = 20;
const views = new Map();
/** Kept until the player leaves: the book opens where it was closed. */
const places = new Map();

const warn = error => console.warn(`[BTB guide] ${error}`);
const inventory = entity => entity.getComponent("minecraft:inventory")?.container;
const held = player => inventory(player)?.getItem(player.selectedSlotIndex)?.typeId === bookItem;

function clearButtons(player) {
  const cursor = player.getComponent("minecraft:cursor_inventory");
  if (cursor?.item?.typeId === buttonItem) cursor.clear();
  const bag = inventory(player);
  if (!bag) return;
  for (let index = 0; index < bag.size; index++) if (bag.getItem(index)?.typeId === buttonItem) bag.setItem(index);
}

function forget(id) {
  const view = views.get(id);
  views.delete(id);
  if (!view?.entity.isValid) return;
  inventory(view.entity)?.clearAll();
  view.entity.remove();
}

function iconStack(id) {
  try {
    return new ItemStack(id);
  } catch {
    // The add-on with this item is missing.
    return new ItemStack(FALLBACK_ICON);
  }
}

function show(view) {
  const { container } = view;
  const next = render(view.place, view.read);
  for (let slot = 0; slot < container.size; slot++) {
    const text = next.text[slot], icon = next.icons[slot], now = container.getItem(slot);
    if (next.items[slot]) continue;
    if (text === undefined && icon === undefined) {
      if (now) container.setItem(slot);
      continue;
    }
    if (icon !== undefined) {
      // Compared by what was asked for: a missing item shows another one.
      if (!now || view.icons[slot] !== icon) container.setItem(slot, iconStack(icon));
      continue;
    }
    const amount = next.press[slot] ? 2 : 1;
    if (now?.typeId === buttonItem && now.amount === amount && now.nameTag === text) continue;
    const item = new ItemStack(buttonItem, amount);
    item.nameTag = text;
    container.setItem(slot, item);
  }
  view.icons = next.icons;
  view.shown = next;
  view.age = 0;
  showItems(view, true);
}

/** The items of recipes. All slots of a page change at the same moment. */
function showItems({ container, shown, age }, all) {
  const turn = Math.floor(age / TURN);
  for (const [slot, turns] of Object.entries(shown.items)) {
    if (all || turns.length > 1) container.setItem(Number(slot), itemStack(turns[turn % turns.length]));
  }
}

function go(view, place) {
  view.place = placeOf(place);
  places.set(view.player.id, view.place);
  if (view.place.kind === "entry" && !view.read.has(view.place.id)) {
    view.read.add(view.place.id);
    try { saveRead(view.player, view.read); } catch (error) { warn(error); }
  }
  show(view);
}

/** Pressing a slot moves its item to the player. */
function poll(view) {
  const { container, player, shown } = view;
  for (const slot of Object.keys(shown.press)) {
    const item = container.getItem(Number(slot));
    if (item?.typeId === buttonItem && item.amount === 2) continue;
    clearButtons(player);
    return go(view, shown.press[slot]);
  }
  if (++view.age % TURN === 0) showItems(view, false);
}

function target(player) {
  const eye = player.getHeadLocation(), look = player.getViewDirection();
  const length = Math.hypot(look.x, look.y, look.z) || 1, front = 1.1;
  let distance = front;
  try {
    const hit = player.getBlockFromViewDirection({ maxDistance: front + 0.5 });
    if (hit) {
      const block = hit.block.location, face = hit.faceLocation ?? { x: 0.5, y: 0.5, z: 0.5 };
      distance = Math.max(0.35, Math.min(front, Math.hypot(block.x + face.x - eye.x, block.y + face.y - eye.y, block.z + face.z - eye.z) - 0.4));
    }
  } catch { /* The ray can cross an unloaded chunk. */ }
  const scale = distance / length;
  return { x: eye.x + look.x * scale, y: eye.y + look.y * scale - 0.25, z: eye.z + look.z * scale };
}

function hold(player) {
  let view = views.get(player.id);
  const at = target(player);
  if (view?.entity.isValid && view.entity.dimension.id === player.dimension.id) {
    const now = view.entity.location;
    if (Math.hypot(now.x - at.x, now.y - at.y, now.z - at.z) > 0.6) view.entity.teleport(at);
    if (view.entity.nameTag !== viewTitle) view.entity.nameTag = viewTitle;
    return poll(view);
  }
  forget(player.id);
  if (!player.dimension.isChunkLoaded(at)) return;
  const entity = player.dimension.spawnEntity(viewEntity, at);
  // Wu Po V1.8.81 gives tagged entities no realm, which would change their name.
  entity.addTag("ms_realm_skip");
  entity.nameTag = viewTitle;
  view = { player, entity, container: inventory(entity), icons: {}, read: loadRead(player), place: home };
  views.set(player.id, view);
  go(view, places.get(player.id));
}

system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    try {
      if (player.isValid && held(player)) hold(player);
      else if (views.has(player.id)) {
        if (player.isValid) clearButtons(player);
        forget(player.id);
      }
    } catch (error) {
      forget(player.id);
      warn(error);
    }
  }
});

world.beforeEvents.playerInteractWithEntity.subscribe(event => {
  if (event.target.typeId !== viewEntity) return;
  const { player, target: entity } = event;
  if (views.get(player.id)?.entity.id !== entity.id || !held(player)) {
    event.cancel = true;
    return;
  }
  // A pressed button needs a free slot to go to.
  if (inventory(player)?.emptySlotsCount) return;
  event.cancel = true;
  system.run(() => { if (player.isValid) player.sendMessage({ translate: "tzgq.guide.space" }); });
});
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  forget(playerId);
  places.delete(playerId);
});
world.afterEvents.playerDimensionChange.subscribe(({ player }) => forget(player.id));
world.afterEvents.entityLoad.subscribe(({ entity }) => {
  // Left behind when the world was closed with the book open.
  if (entity.typeId === viewEntity && ![...views.values()].some(view => view.entity.id === entity.id)) entity.remove();
});
world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) return;
  try {
    clearButtons(player);
    if (!starterBook || player.getDynamicProperty(RECEIVED) === true) return;
    const rest = inventory(player)?.addItem(new ItemStack(bookItem));
    if (rest) player.dimension.spawnItem(rest, player.location);
    player.setDynamicProperty(RECEIVED, true);
  } catch (error) {
    warn(error);
  }
});
