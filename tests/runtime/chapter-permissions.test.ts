import { expect, it, vi } from "vitest";
import { buildLayouts } from "../../src/export/layout";
import { buildPackFiles } from "../../src/export/mcaddon";
import { parseConfig } from "../../src/schema/quest";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";
import fixture from "../fixtures/v2-migration/runtime-v2.json";

it("falls back from a locked bookmark and gates chapter, list, page and claim actions", async () => {
  const config = parseConfig(fixture);
  const model = config.campaigns[0];
  model.chapters[1].hiddenUntilUnlocked = true;
  model.chapters[1].pages.push({ id: "second", width: 158, height: 120 });
  const campaign = { ...model, questsById: new Map(model.quests.map(q => [q.id, q])) };
  const built = await buildLayouts(config);
  const player = { id: "tester", getComponent: () => undefined };
  const scope = { id: player.id, revision: 0 };
  const container = mockContainer(500);
  const running = new Set(["one"]);
  const recordFor = (_: unknown, quest: { id: string }) => ({ complete: running.has(quest.id), rewards: {}, revision: 0 });
  const helpers = loadRuntime<{
    chapterUnlocked: (campaign: unknown, chapter: unknown, complete: (id: string) => boolean) => boolean;
  }>("progress/store.js", ["chapterUnlocked"], { world: {} });
  const { chestSlots } = loadRuntime<{ chestSlots: unknown }>("ui/chestSlots.js", ["chestSlots"], {});
  const claim = vi.fn();
  const runtime = loadRuntime<{
    selectPage: (player: unknown) => { chapter: typeof campaign.chapters[number]; page: { id: string } };
    populate: (view: unknown) => void;
    activate: (view: unknown, action: { kind: string; id?: string }) => void;
    claimChapter: (view: unknown) => void;
  }>("ui/chest.js", ["selectPage", "populate", "activate", "claimChapter"], {
    ItemStack, campaigns: new Map([[campaign.id, campaign]]), layouts: built.tree, bookModals: built.modals, modalStart: built.modalStart,
    key: () => "prefs", read: () => ({ version: 2, campaign: "trail", chapter: "next", pages: { next: "second" } }),
    write: vi.fn(), scopeFor: () => scope, recordFor, claim, inspect: vi.fn(), chestSlots,
    stateFor: () => "active", dependencyState: () => "locked",
    chapterForScope: (_: unknown, owner: unknown, chapter: unknown) => helpers.chapterUnlocked(owner, chapter, id => running.has(id)),
  });
  expect(runtime.selectPage(player).chapter.id).toBe("start");
  const view = { ...runtime.selectPage(player), campaign, player, scope, container, slots: [], modal: undefined };
  runtime.populate(view);
  expect(container.getItem(2)).toMatchObject({ amount: 1, nameTag: "|chapter_hidden|" });
  runtime.activate(view, { kind: "chapter", id: "next" });
  expect(view.chapter.id).toBe("start");
  running.add("two");
  runtime.activate(view, { kind: "chapter", id: "next" });
  expect(view.chapter.id).toBe("next");
  expect(view.page.id).toBe("second");
  running.delete("two");
  running.add("three");
  runtime.activate(view, { kind: "list" });
  runtime.activate(view, { kind: "prev" });
  runtime.claimChapter(view);
  expect(view.page.id).toBe("second");
  expect(view.modal).toBeUndefined();
  expect(claim).not.toHaveBeenCalled();

  // Missing providers override hidden locks and the saved bookmark.
  const missing = new Set(["next"]);
  Object.assign(campaign, { missingAddons: (id: string) => missing.has(id) ? ["Gems", "World"] : [] });
  Object.assign(view, runtime.selectPage(player));
  runtime.populate(view);
  expect(container.getItem(2)).toMatchObject({ amount: 1, nameTag: "|y:01|_|chapter_locked||missing|Gems、World" });
  running.add("two");
  runtime.activate(view, { kind: "chapter", id: "next" });
  expect(view.chapter.id).toBe("start");
  missing.add("start");
  expect(runtime.selectPage(player)).toMatchObject({ chapter: undefined, page: undefined });
  missing.delete("next");
  expect(runtime.selectPage(player).chapter.id).toBe("next");
});

it("exports chapter lock, progress and hide bindings without changing chapter slot indexes", async () => {
  const config = loadSampleConfig();
  config.campaigns[0].chapters[1].requires = { quests: ["ready"], mode: "all" };
  const input = { ...context(), config, template: loadTemplate(), loadFrame: loadPublicFrame };
  const identity = { ...newIdentity(), version: [1, 3, 0] as [number, number, number] };
  const { files } = await buildPackFiles({ ...input, identity });
  const text = (path: string) => new TextDecoder().decode(files.get(path));
  const ui = text("Quests_RP/ui/chest_screen.json");
  // Hidden chapters take no sidebar row; every shown entry is placed by its row tag.
  expect(ui).toContain("|y:00|");
  expect(ui).toContain("|chapter_locked|");
  expect(ui).toContain("done_badge");
  expect(ui).not.toContain(" or ");
  expect(files.has("Quests_RP/textures/tzgq/icon_lock.png")).toBe(true);
  expect(files.has("Quests_RP/textures/tzgq/chapter_lock.png")).toBe(false);
  const next = await buildPackFiles({ ...input, identity: { ...identity, version: [1, 3, 1] } });
  const manifest = (map: typeof files, pack: string) => JSON.parse(new TextDecoder().decode(map.get(`${pack}/manifest.json`)));
  for (const pack of ["Quests_BP", "Quests_RP"]) {
    expect(manifest(next.files, pack).header).toMatchObject({ uuid: manifest(files, pack).header.uuid, version: [1, 3, 1] });
    if (pack === "Quests_BP") expect(manifest(next.files, pack).dependencies).toContainEqual({ uuid: identity.rpHeader, version: [1, 3, 1] });
  }
});


it.each(["prototype", "btb"] as const)("exports a localized, inert missing-pack hover in %s", async id => {
  const config = loadSampleConfig();
  config.campaigns[0].quests[0].rewards = [{ id: "gift", type: "item", itemId: "extra:gem", count: 1 }];
  const input = context();
  const { files } = await buildPackFiles({ ...input, skin: { ...input.skin, id }, config, identity: newIdentity(),
    template: loadTemplate(), loadFrame: loadPublicFrame, confirmOverLimit: true,
    importedResources: { "extra:gem": { kind: "item", id: "extra:gem", names: { en_US: "Gem" }, packs: [{ name: "Gems" }] } } });
  const ui = new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"));
  expect(ui).toContain("tzgq.ui.missing_addons");
  expect(ui).toContain("|missing|");
  expect(ui).not.toContain(" or ");
});

it("excludes a missing active offer from the limit without shifting another offer's click or accept index", () => {
  const saved = { bountyId: "old", state: "active", instance: 4 };
  const available = { bountyId: "current", state: "offered", instance: 5 };
  const board = { state: { slots: [saved, available], nextRefresh: 100 }, benefits: { slots: 2 }, tick: 1, reputation: 0 };
  const def = { id: "bounty", page: "", metadataStart: 400, detailStart: 100, maxActive: 1 };
  const acceptBounty = vi.fn(() => true);
  const detailSlots = vi.fn(() => [{ action: { kind: "bounty_accept" } }]);
  const runtime = loadRuntime<{ renderBountyBoard(view: unknown, board: unknown): void; pollBounty(view: unknown): void }>(
    "ui/chest.js", ["renderBountyBoard", "pollBounty"], {
      key: () => "prefs", ItemStack, bountyDefinitions: [def], bountyQuestId: () => "",
      readBountyBoard: () => board, bountyOffer: (slot: unknown) => slot === available
        ? { id: "current", detailId: "test", quest: { conditions: [] } } : undefined,
      activeBountyCampaign: () => undefined, acceptBounty, detailSlots, formatCooldown: String,
    });
  const view = { container: mockContainer(500), player: { getComponent: () => undefined }, bounty: { def } };
  runtime.renderBountyBoard(view, board);
  expect(view.container.getItem(1)?.amount).toBe(1);
  view.container.setItem(2, undefined);
  runtime.pollBounty(view);
  expect(detailSlots.mock.calls[0].at(-1)).toMatchObject({ canAccept: true });
  view.container.setItem(100, undefined);
  runtime.pollBounty(view);
  expect(acceptBounty).toHaveBeenCalledWith(view.player, 1, 5, def);
  expect(board.state.slots).toEqual([saved, available]);
});
