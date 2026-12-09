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
  expect(ui).toContain("chapter_progress");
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
