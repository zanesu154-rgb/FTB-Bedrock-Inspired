import { vi } from "vitest";
import { buildGuidePack } from "../../src/guide/pack";
import type { LangPack } from "../../src/schema/lang";
import type { Guide } from "../../src/guide/schema";
import { loadTemplate } from "../helpers";
import { guideIdentity, sampleGuide, sampleTexts } from "./sample";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
export class ItemStack {
  nameTag?: string;
  maxAmount = 64;
  constructor(public typeId: string, public amount = 1) { if (typeId.startsWith("other:")) throw Error("unknown item"); }
}

/** Runs the scripts of a real pack. */
export async function run(guide: Guide = sampleGuide(), lang: LangPack = sampleTexts(), { server = {}, ...more }: Any = {}) {
  const { files } = await buildGuidePack({ guide, lang, ...more, identity: guideIdentity("d4"), template: loadTemplate() });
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
  const start = new Function("ItemStack", "system", "world", "server", `${code("generated/guide.js")}${code("generated/window.js")}${code("place.js")}{}\n${code("read.js").replace("const name =", "const pieceName =").replaceAll("name(piece", "pieceName(piece")}\n${code("items.js")}\n${code("main.js")}\nreturn { render, placeOf, contentsPages, barTag, loadRead, saveRead };`);
  const api = start(ItemStack, system, world, { ItemStack, ...server });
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
