import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildGuidePack } from "../../src/guide/pack";
import { GUIDE_SLOTS as slots } from "../../src/guide/slots";
import type { LangPack } from "../../src/schema/lang";
import type { Guide } from "../../src/guide/schema";
import { loadTemplate } from "../helpers";
import { guideIdentity, sampleGuide, sampleTexts } from "./sample";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const BUTTON = "tzgq:guide_button_a1b2c3d4", BOOK = "tzgq:guide_a1b2c3d4", VIEW = "tzgq:guide_view_a1b2c3d4";
/** What a slot holds for a text of the sample. */
const T = (key: string) => "§r%tzgq.ga1b2c3d4.g." + key;
class ItemStack {
  nameTag?: string;
  constructor(public typeId: string, public amount = 1) { if (typeId.startsWith("other:")) throw Error("unknown item"); }
}

/** Runs the scripts of a real pack. */
async function run(guide: Guide = sampleGuide(), lang: LangPack = sampleTexts()) {
  const { files } = await buildGuidePack({ guide, lang, identity: guideIdentity("d4"), template: loadTemplate() });
  const code = (path: string) => new TextDecoder().decode(files.get("Guide_BP/scripts/" + path)).replace(/^import .*;$/gm, "").replace(/^export /gm, "");
  const handlers: Record<string, (event: Any) => void> = {}, players: Any[] = [], entities: Any[] = [];
  let tick = () => {};
  const container = (size: number) => {
    const items: (ItemStack | undefined)[] = Array(size).fill(undefined);
    return { size, items, getItem: (i: number) => items[i], setItem: vi.fn((i: number, item?: ItemStack) => { items[i] = item; }), clearAll: () => items.fill(undefined),
      addItem: (item: ItemStack) => { items[items.indexOf(undefined)] = item; }, get emptySlotsCount() { return items.filter(item => !item).length; } };
  };
  const events = new Proxy({}, { get: (_, name: string) => ({ subscribe: (job: Any) => { handlers[name] = job; } }) });
  const world = { getAllPlayers: () => players, afterEvents: events, beforeEvents: events };
  const system = { runInterval: (job: () => void) => { tick = job; }, run: (job: () => void) => job() };
  const dimension = { id: "overworld", isChunkLoaded: () => true, spawnItem: vi.fn(), spawnEntity: (typeId: string, location: Any) => {
    const box = container(500), entity: Any = { typeId, location, dimension, id: "e" + entities.length, isValid: true, nameTag: "", addTag: vi.fn(), box,
      getComponent: () => ({ container: box }), teleport: vi.fn(), remove() { this.isValid = false; } };
    entities.push(entity);
    return entity;
  } };
  const start = new Function("ItemStack", "system", "world", `${code("generated/guide.js")}${code("generated/window.js")}${code("place.js")}{}\n${code("read.js").replace("const name =", "const pieceName =").replaceAll("name(piece", "pieceName(piece")}\n${code("main.js")}\nreturn { render, placeOf, contentsPages, barTag, loadRead, saveRead };`);
  const api = start(ItemStack, system, world);
  const join = (id: string, saved = new Map<string, unknown>()) => {
    const bag = container(9), cursor = { item: undefined, clear: vi.fn() };
    const player: Any = { id, isValid: true, selectedSlotIndex: 0, dimension, location: { x: 0, y: 0, z: 0 }, saved, bag, sendMessage: vi.fn(),
      getComponent: (name: string) => name.includes("cursor") ? cursor : { container: bag }, getHeadLocation: () => ({ x: 0, y: 1, z: 0 }), getViewDirection: () => ({ x: 1, y: 0, z: 0 }),
      getBlockFromViewDirection: () => undefined, getDynamicProperty: (key: string) => saved.get(key),
      setDynamicProperty: (key: string, value: unknown) => { if (value === undefined) saved.delete(key); else saved.set(key, value); } };
    players.push(player);
    handlers.playerSpawn({ player, initialSpawn: true });
    return player;
  };
  const box = () => entities.at(-1)!.box;
  return { ...api, handlers, players, entities, join, box, tick: () => tick(),
    shown: () => box().items.map((item: ItemStack | undefined) => item?.nameTag ?? item?.typeId),
    /** The game moves the item of a pressed button to the player. */
    press(player: Any, slot: number) { player.bag.addItem(box().items[slot]); box().items[slot] = undefined; tick(); } };
}

describe("the book in the game", () => {
  let game: Any, player: Any;
  beforeAll(async () => { game = await run(); player = game.join("p"); game.tick(); });

  it("gives the book once and opens on the first page", () => {
    expect(player.bag.items[0].typeId).toBe(BOOK);
    game.handlers.playerSpawn({ player, initialSpawn: true });
    expect(player.bag.items.filter(Boolean)).toHaveLength(1);
    const shown = game.shown();
    expect(shown[slots.marker]).toBe("|contents|first|icons|topics|home|");
    expect([shown[slots.title], shown[slots.intro], shown[slots.progress], shown[slots.bar]]).toEqual([T("title"), T("intro"), "§r0 / 3", "|b0|"]);
    // One icon in each row, as the author wants it.
    expect([0, 25, 26, 30].map(i => shown[slots.names + i])).toEqual(["|blank|", T("start"), "|blank|", T("power")]);
    expect([shown[slots.icons + 25], shown[slots.icons + 30]]).toEqual(["minecraft:book", "minecraft:redstone"]);
    expect(shown[slots.unread + 1]).toBe("|n25||n30|");
    expect(shown[slots.back]).toBeUndefined();
  });

  it("does not touch slots that stay the same", () => {
    game.box().setItem.mockClear();
    game.tick();
    expect(game.box().setItem).not.toHaveBeenCalled();
  });

  it("goes to a category, an entry, through its pages and back", () => {
    game.press(player, slots.names + 25);
    expect(player.bag.items.some((item: Any) => item?.typeId === BUTTON)).toBe(false);
    expect(game.shown()[slots.marker]).toBe("|contents|first|list|entries|category|back|");
    expect(game.shown()[slots.progress]).toBe("§r0 / 2");
    game.press(player, slots.names + 25);
    let shown = game.shown();
    expect(shown[slots.marker]).toBe("|entry|back|first|next|");
    expect(shown.slice(slots.left, slots.left + 3)).toEqual([T("a"), undefined, T("b")]);
    expect([shown[slots.right], shown[slots.kinds]]).toEqual([T("c"), "|0l||1r||2l||12l|"]);
    expect(shown[slots.names + 25]).toBeUndefined();
    game.press(player, slots.next);
    shown = game.shown();
    expect([shown[slots.marker], shown[slots.left], shown[slots.right]]).toEqual(["|entry|back|prev|", T("d"), undefined]);
    game.press(player, slots.prev);
    expect(game.shown()[slots.marker]).toBe("|entry|back|first|next|");
    game.press(player, slots.back);
    shown = game.shown();
    expect([shown[slots.progress], shown[slots.unread + 1]]).toEqual(["§r1 / 2", "|n26|"]);
    game.press(player, slots.back);
    expect([game.shown()[slots.progress], game.shown()[slots.bar]]).toEqual(["§r1 / 3", "|b14|"]);
  });

  it("opens where it was, keeps what was read, and shows a book for a missing item", () => {
    game.press(player, slots.names + 30);
    expect(game.shown()[slots.icons + 25]).toBe("minecraft:book");
    game.box().setItem.mockClear();
    game.tick();
    expect(game.box().setItem).not.toHaveBeenCalled();
    player.selectedSlotIndex = 5;
    game.tick();
    expect(game.entities.at(-1).isValid).toBe(false);
    player.selectedSlotIndex = 0;
    game.tick();
    expect(game.shown()[slots.title]).toBe(T("power"));
    expect(JSON.parse(player.saved.get("tzgq:g:a1b2c3d4"))).toEqual({ v: 1, read: ["first"] });
    const other = game.join("q");
    expect(game.loadRead(other).size).toBe(0);
  });

  it("stays closed for others and without a free slot", () => {
    const open = (who: Any) => { const event: Any = { player: who, target: game.entities.find((entity: Any) => entity.isValid) }; game.handlers.playerInteractWithEntity(event); return Boolean(event.cancel); };
    expect(open(player)).toBe(false);
    expect(open(game.players[1])).toBe(true);
    player.bag.items.fill(new ItemStack("minecraft:dirt"), 1);
    expect(open(player)).toBe(true);
    expect(player.sendMessage).toHaveBeenCalledWith({ translate: "tzgq.guide.space" });
    player.bag.items.fill(undefined, 1);
    const left: Any = { typeId: VIEW, id: "old", remove: vi.fn() };
    game.handlers.entityLoad({ entity: left });
    expect(left.remove).toHaveBeenCalled();
  });

  it("keeps long lists of read entries in pieces", () => {
    const reader = game.join("r"), many = new Set(Array.from({ length: 900 }, (_, i) => "entry_with_a_long_name_" + i));
    game.saveRead(reader, many);
    expect([...reader.saved.keys()].filter((key: string) => key.startsWith("tzgq:g:a1b2c3d4")).length).toBeGreaterThan(2);
    expect(game.loadRead(reader)).toEqual(many);
    game.saveRead(reader, new Set(["one"]));
    expect(game.loadRead(reader)).toEqual(new Set(["one"]));
    reader.saved.set("tzgq:g:a1b2c3d4", "{broken");
    expect(game.loadRead(reader).size).toBe(0);
  });

  it("survives places that a new version of the book does not have", () => {
    expect(game.placeOf({ kind: "entry", id: "gone", spread: 0 }).kind).toBe("home");
    expect(game.placeOf({ kind: "category", id: "gone" }).kind).toBe("home");
    expect(game.placeOf({ kind: "entry", id: "first", spread: 9 }).spread).toBe(1);
    expect(game.barTag({ done: 1, all: 500 })).toBe("|b1|");
    expect(game.barTag({ done: 499, all: 500 })).toBe("|b41|");
    expect(game.barTag({ done: 500, all: 500 })).toBe("|b42|");
  });

  it("puts names on pages, with the rows of the author first", () => {
    const names = Array.from({ length: 23 }, (_, i) => i);
    expect(game.contentsPages(names, { style: "list" }).map((page: Any) => page.length)).toEqual([9, 9, 5]);
    const pages = game.contentsPages(names, { style: "icons", rows: [3, 5] });
    expect(pages).toHaveLength(2);
    expect([0, 2, 3, 5, 9, 10, 14].map(spot => pages[0][spot])).toEqual([0, 2, undefined, 3, 7, 8, undefined]);
    expect(pages[1].filter((name: Any) => name !== undefined)).toEqual([20, 21, 22]);
  });

  it("turns the pages of a long list and comes back to the page of the entry", async () => {
    const guide = sampleGuide();
    guide.entries = Array.from({ length: 21 }, (_, i) => ({ ...guide.entries[0], id: "e" + i }));
    guide.categories.pop();
    const long = await run(guide), reader = long.join("p");
    long.tick();
    expect(long.shown()[slots.marker]).toBe("|contents|first|list|entries|home|next|");
    long.press(reader, slots.next);
    expect(long.shown()[slots.marker]).toBe("|contents|more|list|entries|home|prev|");
    expect([0, 8, 9, 25, 27, 28].map(i => long.shown()[slots.names + i] === "|blank|")).toEqual([false, false, true, false, false, true]);
    long.press(reader, slots.names + 27);
    long.press(reader, slots.back);
    expect(long.shown()[slots.marker]).toContain("|more|");
    expect(long.shown()[slots.unread + 1]).toBe("|n25||n26|");
    expect(long.placeOf({ kind: "home", spread: 7 })).toEqual({ kind: "home", spread: 1 });
  });

  it("marks names that are too long for large letters", async () => {
    const guide = sampleGuide();
    guide.entries[2].titleKey = guide.categories[1].titleKey = "g.long";
    const long = await run(guide, { en_US: { ...sampleTexts().en_US, "g.long": "Generators and cables" } }), reader = long.join("p");
    long.tick();
    expect(long.shown()[slots.marker]).not.toContain("|wide|");
    long.press(reader, slots.names + 30);
    expect(long.shown()[slots.marker]).toContain("|wide|");
    long.press(reader, slots.names + 25);
    expect(long.shown()[slots.marker]).toMatch(/^\|entry\|.*\|wide\|$/);
  });

  it("shows the author's own word above the names", async () => {
    const guide = sampleGuide();
    guide.headingKey = "g.heading";
    const named = await run(guide, { en_US: { ...sampleTexts().en_US, "g.heading": "Chapters" } }), reader = named.join("p");
    named.tick();
    expect(named.shown()[slots.marker]).toContain("|named|");
    expect(named.shown()[slots.heading]).toBe(T("heading"));
    named.press(reader, slots.names + 25);
    expect(named.shown()[slots.marker]).not.toContain("|named|");
  });

  it("lists the entries on the first page when there is one category", async () => {
    const guide = sampleGuide();
    guide.categories.pop(); guide.entries.pop();
    const small = await run(guide), reader = small.join("p");
    small.tick();
    expect(small.shown()[slots.marker]).toBe("|contents|first|list|entries|home|");
    small.press(reader, slots.names + 26);
    expect(small.shown()[slots.title]).toBe(T("second"));
    small.press(reader, slots.back);
    expect(small.shown()[slots.title]).toBe(T("title"));
    expect(small.shown()[slots.progress]).toBe("§r1 / 2");
  });
});
