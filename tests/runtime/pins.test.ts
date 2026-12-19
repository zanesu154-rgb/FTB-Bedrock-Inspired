import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";
import { canonicalize } from "../../src/export/configJs";
import { minimal } from "../helpers";

function properties() {
  const data = new Map<string, string>();
  return {
    getDynamicProperty: (key: string) => data.get(key),
    setDynamicProperty: (key: string, value: string) => data.set(key, value),
  };
}

function setup(progressMode = "solo") {
  const world = properties();
  const config = { pinActionBar: true };
  const store = loadRuntime<Record<string, any>>("progress/store.js", [
    "conditionState", "createProgressSnapshot", "key", "progressRevision", "questVisibility", "read", "scopeFor",
    "stateFor", "write", "markCondition", "transact",
  ], { world });
  const quests = ["a", "b", "c", "d", "hidden", "secret", "locked"].map((id, i) => ({
    id, titleKey: "title." + id, chapterId: "ch", pageId: "p", deps: i < 4 ? [] : ["a"],
    visibility: i === 4 || i === 5 ? id : "visible",
    conditions: [{ id: "mine", type: "break_block", count: 5 }], rewards: [{ id: "r" }],
  }));
  const campaign = {
    id: "book", progressMode, quests, questsById: new Map(quests.map(q => [q.id, q])),
    chapters: [{ id: "ch", pages: [{ id: "p" }] }],
  };
  const campaigns = new Map([[campaign.id, campaign]]);
  const player = (id: string) => {
    const inventory = mockContainer(3);
    const player = {
      id, ...properties(), sendMessage: vi.fn(), onScreenDisplay: { setActionBar: vi.fn() },
      getComponent: () => ({ container: inventory }),
    };
    if (progressMode === "team") {
      store.write(player, store.key("membership", campaign.id), { version: 1, teamId: "team_1", revision: 1 });
      store.write(world, store.key("team_meta", campaign.id, "team_1"), { version: 1, id: "team_1", name: "Team" });
    }
    const scope = store.scopeFor(player, campaign);
    const view = { player, campaign, scope };
    const snapshot = () => store.createProgressSnapshot(scope, campaign);
    const session = loadRuntime<Record<string, any>>("ui/session.js", ["ui", "tr"], {});
    const inventoryHelpers = loadRuntime<Record<string, any>>("conditions/index.js", ["countInventory", "collectCount"], {});
    let changed = () => {};
    const system = { runInterval: vi.fn() };
    const signals = {
      playerInventoryItemChange: { subscribe: (f: (event: unknown) => void) => { changed = () => f({ player }); } },
      playerLeave: { subscribe: vi.fn() },
    };
    const load = () => loadRuntime<Record<string, any>>("ui/pins.js",
      ["togglePin", "pinStatus", "pinnedQuests", "refreshPins", "trackPins"], { world: { ...world, afterEvents: signals }, system, config, ...session, ...inventoryHelpers, ...store });
    let runtime = load();
    return {
      track: () => runtime.trackPins(campaigns),
      changed: () => changed(),
      player, inventory, bar: player.onScreenDisplay.setActionBar,
      reload: () => { runtime = load(); },
      toggle: (i: number) => runtime.togglePin(view, quests[i], snapshot()),
      status: (i: number) => runtime.pinStatus(view, quests[i], snapshot()),
      list: () => runtime.pinnedQuests(view, snapshot()).map(({ quest }: { quest: { id: string } }) => quest.id),
      refresh: () => runtime.refreshPins(player, campaigns),
      progress: (i: number, count: number, claimed = false) =>
        store.transact(scope, campaign, quests[i], (record: any, save: () => void) => {
          store.markCondition(record, quests[i], quests[i].conditions[0], count);
          if (claimed) record.rewards.r = { state: "claimed" };
          save();
        }),
    };
  };
  return { player, config, quests };
}

it("enforces the per-player cap and eligibility, preserving order across reloads until unpinned or claimed", () => {
  const p = setup().player("one");
  for (const i of [4, 5, 6]) expect(p.toggle(i)).toBe(false);
  for (const i of [2, 0, 1]) expect(p.toggle(i)).toBe(true);
  expect(p.status(3)).toBe("pin_limit");
  expect(p.toggle(3)).toBe(false);
  expect(p.player.sendMessage).toHaveBeenCalledWith({ translate: "tzgq.ui.pin_limit" });
  p.reload();
  expect(p.list()).toEqual(["c", "a", "b"]);
  expect(p.status(0)).toBe("unpin");
  p.toggle(0);
  p.progress(2, 5, true);
  p.refresh();
  p.reload();
  expect(p.list()).toEqual(["b"]);
  expect(p.toggle(2)).toBe(false);
  expect(p.toggle(3)).toBe(true);
});

it("merges three changes, including claimability, without repeating or writing a permanent HUD", () => {
  const { player, config } = setup();
  const p = player("one");
  [0, 1, 2].forEach(p.toggle);
  p.progress(0, 2);
  p.progress(1, 5);
  p.progress(2, 4);
  p.refresh();
  p.refresh();
  expect(p.bar).toHaveBeenCalledWith({ rawtext: [
    { translate: "title.a" }, { text: " 2/5" }, { text: " · " },
    { translate: "tzgq.ui.pin_ready" }, { text: " " }, { translate: "title.b" }, { text: " · " },
    { translate: "title.c" }, { text: " 4/5" },
  ] });
  config.pinActionBar = false;
  p.progress(2, 5);
  p.refresh();
  expect(p.bar).toHaveBeenCalledTimes(1);
  expect(p.list()).toEqual(["a", "b", "c"]);
  expect(canonicalize(minimal())).not.toHaveProperty("pinActionBar");
  expect(canonicalize({ ...minimal(), pinActionBar: false })).toHaveProperty("pinActionBar", false);
});

it("keeps team pins personal while reading the team's shared progress", () => {
  const { player } = setup("team");
  const a = player("one"), b = player("two");
  a.toggle(0);
  b.toggle(1);
  b.progress(0, 4);
  a.refresh();
  b.refresh();
  expect(a.bar).toHaveBeenCalledTimes(1);
  expect(b.bar).not.toHaveBeenCalled();
  expect(a.list()).toEqual(["a"]);
  expect(b.list()).toEqual(["b"]);
});

it("shows partial live collect progress on the inventory signal without re-announcing unchanged counts", () => {
  const { player, quests } = setup();
  Object.assign(quests[0].conditions[0], { type: "collect", itemId: "minecraft:iron_ingot" });
  const p = player("collector");
  p.track();
  p.toggle(0);
  p.refresh();
  p.inventory.setItem(0, new ItemStack("minecraft:iron_ingot", 3));
  p.changed();
  p.refresh();
  p.changed();
  p.refresh();
  expect(p.bar).toHaveBeenCalledTimes(1);
  expect(p.bar).toHaveBeenCalledWith({ rawtext: [{ translate: "title.a" }, { text: " 3/5" }] });
});
