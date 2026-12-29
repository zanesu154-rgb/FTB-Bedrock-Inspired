import { describe, expect, it, vi } from "vitest";
import texts from "../../src/export/ingameEditText.json";
import { loadRuntime } from "./chest-harness";

type Any = Record<string, any>;

/** The parts of a data-driven form that matter here: what is visible, and what a press or typing does. */
class Observable {
  listeners: ((value: any) => void)[] = [];
  constructor(public data: any) {}
  getData() { return this.data; }
  setData(value: any) { this.data = value; for (const listener of this.listeners) listener(value); }
  subscribe(listener: (value: any) => void) { this.listeners.push(listener); return listener; }
}
const read = (value: any) => value instanceof Observable ? value.getData() : value;
const open: Form[] = [];
class Form {
  parts: Any[] = [];
  finish?: (reason: string) => void;
  constructor(_player: unknown, public title: unknown) { open.push(this); }
  add(part: Any) { this.parts.push(part); return this; }
  label(label: any, options: Any = {}) { return this.add({ kind: "label", label, ...options }); }
  header(label: any, options: Any = {}) { return this.add({ kind: "header", label, ...options }); }
  divider(options: Any = {}) { return this.add({ kind: "divider", label: "", ...options }); }
  button(label: any, press: () => void, options: Any = {}) { return this.add({ kind: "button", label, press, ...options }); }
  textField(label: any, value: any, options: Any = {}) { return this.add({ kind: "text", label, value, ...options }); }
  toggle(label: any, value: any, options: Any = {}) { return this.add({ kind: "toggle", label, value, ...options }); }
  slider(label: any, value: any, _min: number, _max: number, options: Any = {}) { return this.add({ kind: "slider", label, value, ...options }); }
  dropdown(label: any, value: any, items: Any[], options: Any = {}) { return this.add({ kind: "dropdown", label, value, items, ...options }); }
  closeButton() { return this; }
  show() { return new Promise<string>(resolve => { this.finish = resolve; }); }
  close() { this.finish!("ServerClosed"); }
}

const english: Record<string, string> = { ...texts.en_US, "tzgq.ui.kill": "Kill %2 x %1", "tzgq.ui.collect": "Collect %2 x %1", "tzgq.ui.item": "%2 x %1", "tzgq.ui.levels": "%2 levels",
  "tzgq.ui.checkmark": "Check", "tzgq.ui.detail_goals": "Goals", "tzgq.ui.detail_rewards": "Rewards", "tzgq.ui.back": "Back", "tzgq.ui.search_none": "None", "t.a": "Hunt", "t.b": "Dig", "t.c": "Fly" };
const plain = (message: any): string => {
  message = read(message);
  if (typeof message === "string") return message;
  if (message.text !== undefined) return message.text;
  if (message.rawtext) return message.rawtext.map(plain).join("");
  const parts = Array.isArray(message.with) ? message.with : (message.with?.rawtext ?? []).map(plain);
  const key = message.translate.replace(/\.plain$/, "");
  return (english[key] ?? message.translate).replace(/%(\d)/g, (_all: string, index: string) => parts[Number(index) - 1]);
};

function setup({ saved = {} as Record<string, string>, level = 1, bag = [] as string[], conditions = [{ id: "g", type: "kill", entityId: "minecraft:zombie", count: 3 }] as Any[] } = {}): Any {
  open.length = 0;
  const shared = new Map<string, unknown>(Object.entries(saved)), players: any[] = [], signals: Record<string, (event: any) => void> = {};
  const group = () => new Proxy({}, { get: (_target, name: string) => ({ subscribe: (job: (event: any) => void) => { signals[name] = job; } }) }) as Any;
  const property = (map: Map<string, unknown>) => ({ getDynamicProperty: (key: string) => map.get(key), getDynamicPropertyIds: () => [...map.keys()],
    setDynamicProperty: (key: string, value?: unknown) => { if (value === undefined) map.delete(key); else map.set(key, value); } });
  const world = { ...property(shared), getAllPlayers: () => players, afterEvents: group(), beforeEvents: group() };
  const waiting: { at: number; job: () => void; every?: number }[] = [];
  const system = { currentTick: 100, run: (job: () => void) => { job(); }, runTimeout: (job: () => void, ticks: number) => { waiting.push({ at: system.currentTick + ticks, job }); },
    runInterval: (job: () => void, every: number) => { const row = { at: system.currentTick + every, job, every }; waiting.push(row); return row; },
    clearRun: (row: any) => { waiting.splice(waiting.indexOf(row), 1); } };
  const store = loadRuntime<Any>("progress/store.js", ["createProgressSnapshot", "keepMissedRewards", "transact", "unlocked", "rollRepeatable", "markCondition", "conditionState", "recordFor", "scopeFor", "touchProgress", "chapterUnlocked"], { world });
  const quests = [{ id: "a", conditions }, { id: "b", deps: ["a"], conditions: [{ id: "k", type: "checkmark" }] }, { id: "c", conditions: [{ id: "k", type: "checkmark" }] }]
    .map(quest => ({ chapterId: "ch", pageId: "p", deps: [], depMode: "all", titleKey: "t." + quest.id, rewards: [{ id: "r", type: "item", itemId: "minecraft:bread", count: 2 }], ...structuredClone(quest) }));
  const { campaigns, indexCampaignEvents } = loadRuntime<Any>("config/index.js", ["campaigns", "indexCampaignEvents"],
    { config: { schemaVersion: 2, campaigns: [{ id: "book", titleKey: "t", progressMode: "solo", chapters: [{ id: "ch", order: 1 }], quests }] } });
  const edits = loadRuntime<Any>("edit/store.js", ["MAX_ABOUT", "MAX_ENTRIES", "byteLength", "storeDraft", "draftOf", "dropEdit", "loadEdits", "editVersion", "editOf", "goalEditing", "goalFields", "keepOldChanges", "oldChanges", "takeNewPack", "originalOf", "rewardEditing"],
    { world, campaigns, indexCampaignEvents, bookPrint: "b", questPrints: { book: { a: "p1" } }, questTexts: {}, ...store });
  edits.loadEdits();
  const ids = { item: ["stone", "bread", "iron_ingot", "raw_iron", "iron_block"], block: ["stone", "iron_block"], entity: ["zombie", "llama", "player"] };
  const types = (list: string[]) => ({ getAll: () => list.map(id => ({ id: "minecraft:" + id })), get: (id: string) => list.includes(id.slice(10)) ? { id, localizationKey: "name " + id.slice(10) } : undefined });
  const dependencies = { world, system, campaigns, ...store, ...edits, BlockTypes: types(ids.block), ItemTypes: types(ids.item), EntityTypes: types(ids.entity),
    CommandPermissionLevel: { GameDirectors: 1 }, CustomCommandStatus: { Success: "ok", Failure: "no" }, invalidateQuestBook: vi.fn(), inspect: vi.fn(), settleEdited: vi.fn() };
  const { ui } = loadRuntime<Any>("ui/session.js", ["ui"], {}), aimCodes = vi.fn();
  const text = loadRuntime<Any>("edit/text.js", ["KINDS", "TYPES", "join", "nameOf", "say", "sentence"], { ...dependencies, ui, layouts: {} });
  const main = loadRuntime<Any>("edit/index.js", ["mayEdit", "restoreQuest", "saveEdit", "useNewPack"], dependencies);
  const window = loadRuntime<Any>("edit/window.js", ["openEditor", "isEditing", "registerEditCommand"], { ...dependencies, ...main, ...text, ui, aimCodes, CustomForm: Form,
    ObservableBoolean: Observable, ObservableNumber: Observable, ObservableString: Observable, ObservableUIRawMessage: Observable,
    questTexts: { en_US: { book: { a: ["Hunt", "one\ntwo"] } }, zh_CN: { book: { a: ["打猎", ""] } } },
    searchNames: { item: { iron_ingot: "iron ingot\n铁锭", raw_iron: "raw iron\n粗铁", stone: "stone\n石头" }, entity: { llama: "llama\n羊驼" } },
    searchTexts: { book: { quests: { b: ["dig\n挖"], c: ["fly"] } } } });
  const player = { id: "p", name: "p", isValid: true, typeId: "minecraft:player", commandPermissionLevel: level, isSneaking: false, clientSystemInfo: { locale: "en_US" }, sendMessage: vi.fn(),
    onScreenDisplay: { setActionBar: vi.fn() }, ...property(new Map()),
    getComponent: () => ({ container: { size: bag.length, getItem: (slot: number) => bag[slot] ? { typeId: bag[slot] } : undefined } }) };
  players.push(player);
  const campaign = campaigns.get("book"), quest = campaign.questsById.get("a");
  const form = () => open.at(-1)!;
  const seen = () => form().parts.filter(part => part.visible === undefined || read(part.visible));
  const find = (kind: string, label: string) => {
    const found = seen().filter(part => part.kind === kind && plain(part.label).includes(label));
    if (found.length !== 1) throw Error(`${found.length} × ${kind} "${label}" in\n${seen().map(part => part.kind + ": " + plain(part.label)).join("\n")}`);
    return found[0];
  };
  return { ...window, ...edits, aimCodes, campaign, quest, player, shared, signals, system, form, seen, waiting,
    start: () => { void window.openEditor(player, campaign, quest); },
    press: (label: string) => find("button", label).press(), type: (label: string, value: string) => find("text", label).value.setData(value),
    slide: (label: string, value: number) => find("slider", label).value.setData(value), flip: (label: string, value: boolean) => find("toggle", label).value.setData(value),
    choose: (label: string, item: string) => { const part = find("dropdown", label); part.value.setData(part.items.findIndex((row: Any) => plain(row.label) === item)); },
    value: (kind: string, label: string) => read(find(kind, label).value),
    text: () => seen().map(part => plain(part.label)).join("\n"), rows: () => seen().filter(part => part.kind === "button").map(part => plain(part.label)),
    async pass(ticks: number) {
      for (let end = system.currentTick + ticks; system.currentTick < end;) {
        system.currentTick++;
        for (const row of [...waiting]) if (row.at <= system.currentTick && waiting.includes(row)) { if (row.every) row.at += row.every; else waiting.splice(waiting.indexOf(row), 1); row.job(); }
        await new Promise(resolve => setImmediate(resolve));
      }
    } };
}

describe("editing window", () => {
  it("shows the quest as the pack has it, and only to administrators", () => {
    const game = setup();
    game.start();
    expect(game.value("text", "Name")).toBe("Hunt");
    expect(game.value("text", "Description")).toBe("one\\ntwo");
    expect(game.text()).toContain("The same as in the add-on");
    expect(game.rows()).toEqual(["1. tzgq.detail.a.condition.0.plain", "+ Add goal", "1. tzgq.detail.a.reward.0.plain", "+ Add reward", "Quests before this one (0)", "Quest settings", "Save", "Back to the editor"]);
    game.start();
    expect(open).toHaveLength(1);
    const other = setup({ level: 0 });
    other.start();
    expect(open).toHaveLength(0);
  });

  it("changes texts, counts and rewards, and saves only then", () => {
    const game = setup();
    game.start();
    game.type("Name", "New");
    game.type("Description", "x\\ny");
    expect(game.text()).toContain("There are unsaved changes");
    game.press("1. tzgq.detail.a.condition.0");
    game.type("Count", "120");
    expect(game.value("slider", "Slide")).toBe(64);
    expect(game.text()).toContain("Kill 120 x name zombie");
    game.slide("Slide", 20);
    expect(game.value("text", "Count")).toBe("20");
    game.press("Back");
    game.press("+ Add reward");
    game.choose("Type", "Experience levels");
    game.type("Count", "4");
    game.press("Back");
    expect(game.shared.size).toBe(0);
    game.press("Save");
    expect(game.text()).toContain("Saved.");
    expect(game.quest).toMatchObject({ conditions: [{ id: "g", count: 20 }], rewards: [{ id: "r" }, { type: "xp", unit: "levels", amount: 4 }] });
    expect(game.editOf(game.quest)).toMatchObject({ title: "New", about: "x\ny" });
    game.press("Go back to the add-on's version");
    game.press("Press again");
    expect(game.editOf(game.quest)).toBeUndefined();
    expect(game.value("text", "Name")).toBe("Hunt");
  });

  it("finds items by name in any language, and lists the inventory", () => {
    const game = setup({ bag: ["minecraft:stone", "minecraft:bread", "minecraft:stone", "tzgq:quest_book"] });
    game.start();
    game.press("+ Add goal");
    expect(game.text()).toContain("Collect 1 x ?");
    game.press("Search by name");
    expect(game.text()).toContain("Results appear here");
    game.type("Search", "铁");
    expect(game.rows()).toEqual(["Back", "name iron_ingot (iron_ingot)", "name raw_iron (raw_iron)"]);
    game.type("Search", "iron ing");
    game.press("name iron_ingot");
    expect(game.text()).toContain("Collect 1 x name iron_ingot");
    game.press("Choose from my inventory");
    expect(game.rows()).toEqual(["Back", "name stone (stone)", "name bread (bread)"]);
    game.press("name bread");
    game.flip("Take the items", true);
    // Another kind of target has to be chosen again.
    game.choose("Type", "Break blocks");
    expect(game.rows()).toContain("Point at a block in the world");
    game.press("Back");
    game.press("Save");
    expect(game.text()).toContain("Goal 2: Nothing is chosen");
    game.press("2. tzgq.ui.break_block");
    game.press("Remove this goal");
    game.press("Save");
    expect(game.text()).toContain("Saved.");
  });

  it("closes for pointing at a mob, keeps the changes, and lets nothing happen to it", async () => {
    const game = setup();
    game.start();
    game.type("Name", "Llamas");
    game.press("1. tzgq.detail.a.condition");
    game.press("Point at a mob");
    await game.pass(5);
    expect(game.isEditing("p")).toBe(true);
    const llama = { player: game.player, target: { typeId: "minecraft:llama" }, cancel: false };
    game.signals.playerInteractWithEntity(llama);
    expect(llama.cancel).toBe(true);
    await game.pass(10);
    expect(open).toHaveLength(1);
    const block = { player: game.player, block: { typeId: "minecraft:stone" }, cancel: false };
    game.signals.playerBreakBlock(block);
    const hit = { damageSource: { damagingEntity: game.player }, hurtEntity: { typeId: "minecraft:llama" }, cancel: false };
    game.signals.entityHurt(hit);
    expect([block.cancel, hit.cancel]).toEqual([true, true]);
    await game.pass(10);
    expect(open).toHaveLength(2);
    expect(game.text()).toContain("Kill 3 x name llama");
    game.press("Back");
    expect(game.value("text", "Name")).toBe("Llamas");
    // Sneaking gives up.
    game.press("1. Kill");
    game.press("Point at a mob");
    game.player.isSneaking = true;
    await game.pass(30);
    expect(open).toHaveLength(3);
    expect(game.text()).toContain("Nothing was chosen");
    game.form().finish!("ClientClosed");
    await game.pass(2);
    expect(game.isEditing("p")).toBe(false);
    expect(game.waiting).toEqual([]);
    const later = { ...hit, cancel: false };
    game.signals.entityHurt(later);
    expect(later.cancel).toBe(false);
  });

  it("keeps goals only the web editor knows, apart from their count", () => {
    const game = setup({ conditions: [{ id: "g", type: "kill", family: "undead", count: 3 }, { id: "h", type: "reach_height", y: 5, direction: "above" }] });
    game.start();
    game.press("2. tzgq");
    expect(game.rows()).toEqual(["Back", "Remove this goal"]);
    game.press("Back");
    game.press("1. tzgq.detail.a.condition");
    expect(game.seen().map((part: Any) => part.kind)).not.toContain("dropdown");
    game.type("Count", "9");
    game.press("Back");
    expect(game.rows()[0]).toBe("1. tzgq.detail.a.condition.0.plain → 9");
    game.press("Save");
    expect(game.quest.conditions).toEqual([{ id: "g", type: "kill", family: "undead", count: 9 }, { id: "h", type: "reach_height", y: 5, direction: "above" }]);
  });

  it("sets what comes before the quest, and its settings", () => {
    const game = setup();
    game.start();
    game.press("Quests before this one");
    expect(game.rows()).toEqual(["Back", "[  ] Dig", "[  ] Fly"]);
    game.type("Search", "挖");
    game.press("Dig");
    game.press("Back");
    game.press("Save");
    expect(game.text()).toContain("could never unlock");
    game.press("Quests before this one");
    game.press("[X] Dig");
    game.press("Fly");
    game.choose("Needed", "How many");
    game.press("Back");
    game.press("Quest settings");
    game.flip("Can be repeated", true);
    game.type("Seconds", "abc");
    game.press("Back");
    game.press("Save");
    expect(game.text()).toContain("The wait must be");
    game.press("Quest settings");
    game.type("Seconds", "30");
    game.flip("Optional quest", true);
    game.press("Back");
    game.press("Save");
    expect(game.quest).toMatchObject({ deps: ["c"], depMode: "count", depCount: 1, optional: true, repeatable: { cooldownSec: 30 } });
  });

  it("asks what to do when somebody else was faster", () => {
    const game = setup();
    game.start();
    const other = () => { const draft = game.draftOf(game.quest); draft.title = "Theirs"; game.storeDraft(game.campaign, game.quest, draft, game.editVersion(game.quest), () => true); };
    other();
    game.type("Name", "Mine");
    game.press("Save");
    expect(game.text()).toContain("Somebody else has just changed");
    game.press("Load the other person's version");
    expect(game.value("text", "Name")).toBe("Theirs");
    game.type("Name", "Mine");
    other();
    game.press("Save");
    game.press("Save mine over it");
    expect(game.editOf(game.quest).title).toBe("Mine");
  });

  it("asks what counts after an update of the pack", async () => {
    const old = JSON.stringify({ v: 1, build: "older", title: "Old change" });
    const game = setup({ saved: { "tzgq:e1:book:a": old } });
    game.start();
    expect(game.text()).toContain("In this world, 1 quests were changed on the older pack.");
    expect(game.rows()).toEqual(["Keep the changes made in the game", "Use the new pack for everything"]);
    game.press("Keep the changes");
    expect(game.value("text", "Name")).toBe("Old change");
    const other = setup({ saved: { "tzgq:e1:book:a": old } });
    other.start();
    other.press("Use the new pack");
    expect(other.shared.get("tzgq:e1:book:a")).toBe(old);
    other.press("Press again");
    expect(other.value("text", "Name")).toBe("Hunt");
    expect(other.editOf(other.quest)).toBeUndefined();
  });

  it("sends the player to the QR codes in the book", async () => {
    const game = setup();
    game.start();
    game.type("Name", "New");
    game.press("Back to the editor");
    expect(game.text()).toContain("Unsaved changes are not included.");
    expect(game.rows()).toEqual(["Back", "Show QR codes"]);
    game.press("Show QR codes");
    await game.pass(2);
    expect(game.aimCodes).toHaveBeenCalledWith(game.player);
    expect(game.isEditing("p")).toBe(false);
  });

  it("opens the last quest again by command", () => {
    const game = setup();
    let run: (origin: Any) => Any = () => ({});
    game.registerEditCommand({ registerCommand: (_info: unknown, job: typeof run) => { run = job; } });
    run({ sourceEntity: game.player });
    expect(plain(game.player.sendMessage.mock.calls[0][0])).toContain("First open a quest");
    expect(run({}).status).toBe("no");
    game.start();
    game.form().finish!("ClientClosed");
    return new Promise(resolve => setImmediate(resolve)).then(() => {
      run({ sourceEntity: game.player });
      expect(open).toHaveLength(2);
    });
  });
});

it("has every text in every game language, with the same places to fill in", () => {
  const places = (text: string) => (text.match(/%\d/g) ?? []).sort().join();
  const base = texts.en_US as Record<string, string>;
  for (const table of Object.values(texts) as Record<string, string>[]) {
    expect(Object.keys(table)).toEqual(Object.keys(base));
    for (const [key, text] of Object.entries(table)) {
      expect(places(text), key).toBe(places(base[key]));
      // Only the steps beside the QR codes have lines of their own.
      expect(key.endsWith("_steps") ? text.replaceAll("\\n", " ") : text).not.toMatch(/^["'«“]|[\n\\=]/);
    }
  }
});
