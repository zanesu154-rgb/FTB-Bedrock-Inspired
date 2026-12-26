import { expect, it, vi } from "vitest";
import { buildLayouts } from "../../src/export/layout";
import { modalButtons } from "../../src/export/bookModals";
import { loadSampleConfig } from "../helpers";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

it("switches campaign and opens the chapter list in the same container, then opens a task from another page", async () => {
  const config = loadSampleConfig();
  const built = await buildLayouts(config);
  const campaigns = new Map(config.campaigns.map(row => [row.id, { ...row, questsById: new Map(row.quests.map(quest => [quest.id, quest])) }]));
  const campaign = campaigns.get("trail")!;
  const team = config.campaigns[1];
  const scope = { id: "scope", revision: 0 };
  const entity = { remove: vi.fn() };
  const player = { getComponent: () => undefined };
  const container = mockContainer(500);
  let preference: unknown = {};
  const runtime = loadRuntime<{
    populate: (view: unknown) => void;
    activate: (view: unknown, action: { kind: string }) => void;
    pollModal: (view: unknown) => void;
    pollDetail: (view: unknown) => void;
    openAt: (view: unknown, aim: { campaign: string; quest: string }) => boolean;
  }>("ui/chest.js", ["populate", "activate", "pollModal", "pollDetail", "openAt"], {
    ItemStack, campaigns, key: () => "", read: () => preference, write: (_: unknown, __: string, next: unknown) => { preference = next; },
    layouts: built.tree, bookModals: built.modals, modalStart: built.modalStart, inspect: vi.fn(), dependencyState: vi.fn(),
    scopeFor: () => scope, stateFor: () => "active", recordFor: () => ({ revision: 0 }),
    detailPageTag: (page: string, id: string) => `${page}|detail:${id}|panel:01|`,
    chestSlots: (layout: { token: string }) => [{ text: `page:${layout.token.split("/").at(-1)}` }],
    detailSlots: () => [{ action: { kind: "back" } }],
    resetDetail: (view: { detail?: { start: number } }, restore: (view: unknown) => void) => {
      container.setItem(view.detail!.start);
      view.detail = undefined;
      restore(view);
    },
  });
  const view = { campaign, chapter: campaign.chapters[0], page: campaign.chapters[0].pages[0], entity, player, scope, container, slots: [] };
  const click = (tag: string, kind: string, id?: string) => {
    const modal = built.modals.find(modal => modal.tag === tag)!;
    const button = modalButtons(modal).find(row => row.action.kind === kind && (id === undefined || row.action.id === id))!;
    container.setItem(built.modalStart + button.offset);
    runtime.pollModal(view);
  };

  runtime.populate(view);
  runtime.activate(view, { kind: "back" });
  click("|modal:campaign|", "modal_campaign", team.id);
  runtime.activate(view, { kind: "list" });
  expect(container.getItem(0)?.nameTag).toContain(`|modal:list:${team.id}:${team.chapters[0].id}|`);
  expect(entity.remove).not.toHaveBeenCalled();
  click(`|modal:list:${team.id}:${team.chapters[0].id}|`, "modal_close");
  runtime.activate(view, { kind: "back" });
  click("|modal:campaign|", "modal_campaign", "trail");

  runtime.activate(view, { kind: "list" });
  const tag = "|modal:list:trail:start|";
  const next = "|modal:list:trail:start:1|";
  click(tag, "modal_page", next);
  expect(container.getItem(0)?.nameTag).toContain(next);
  const target = built.modals.find(modal => modal.tag === next)!.rows[0].action.id;
  click(next, "modal_quest", target);
  expect(container.getItem(0)?.nameTag).toMatch(/\|detail:/);
  expect(view.page.id).toBe("route");
  container.setItem(built.pages[0].detailStart!);
  runtime.pollDetail(view);
  expect(container.getItem(0)?.nameTag).toContain(next);
  expect(entity.remove).not.toHaveBeenCalled();

  // A quest chosen in the search opens on its own page, from any series.
  const wanted = campaign.quests.at(-1)!;
  Object.assign(view, { campaign: campaigns.get(team.id), chapter: team.chapters[0], page: team.chapters[0].pages[0], modal: undefined });
  expect(runtime.openAt(view, { campaign: "trail", quest: wanted.id })).toBe(true);
  expect(view.page.id).toBe(wanted.pageId);
  expect((view as unknown as { detail: { quest: { id: string } } }).detail.quest.id).toBe(wanted.id);
  expect(container.getItem(0)?.nameTag).toMatch(/\|detail:/);
  expect(runtime.openAt(view, { campaign: "trail", quest: "gone" })).toBe(false);
});
