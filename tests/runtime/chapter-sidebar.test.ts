import { expect, it, vi } from "vitest";
import { buildLayouts, sidebarEntries } from "../../src/export/layout";
import { buildPackFiles } from "../../src/export/mcaddon";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { parseConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate, withLang } from "../helpers";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";
import fixture from "../fixtures/v2-migration/runtime-v2.json";

// docs/spec/chapter-sidebar.md
const { chestSlots } = loadRuntime<{ chestSlots: (...args: unknown[]) => { text?: string }[] }>("ui/chestSlots.js", ["chestSlots"], {});

it("orders ungrouped chapters first, then each group header with its chapters, and skips empty groups", () => {
  const chapters = [{ id: "c", order: 3, group: "side" }, { id: "a", order: 1 }, { id: "b", order: 2, group: "main" }, { id: "d", order: 4, group: "gone" }];
  expect(sidebarEntries(chapters, [{ id: "main", titleKey: "k.main" }, { id: "side", titleKey: "k.side", collapsed: true }, { id: "empty", titleKey: "k.empty" }])).toEqual([
    { kind: "chapter", id: "a" }, { kind: "chapter", id: "d" },
    { kind: "group", id: "main" }, { kind: "chapter", id: "b", group: "main" },
    { kind: "group", id: "side", collapsed: true }, { kind: "chapter", id: "c", group: "side" },
  ]);
});

it("gives visible entries consecutive rows; folded groups and hidden chapters take none", () => {
  const layout = { token: "TZGQ/v1/x", edges: [], actions: [
    { kind: "chapter", id: "a" },
    { kind: "group", id: "g" }, { kind: "chapter", id: "b", group: "g" }, { kind: "chapter", id: "c", group: "g" },
    { kind: "group", id: "h", collapsed: true }, { kind: "chapter", id: "d", group: "h" },
    { kind: "group", id: "only_hidden" }, { kind: "chapter", id: "e", group: "only_hidden" },
    { kind: "chapter", id: "f" },
  ] };
  const status: Record<string, object> = { a: { progress: "1/2" }, b: { locked: true, hidden: true }, c: { progress: "0/1" },
    d: { progress: "2/2" }, e: { locked: true, hidden: true }, f: { locked: true } };
  const run = (collapsed: Record<string, boolean> = {}) => chestSlots(layout, new Map(), () => "locked", () => "", (id: string) => status[id] ?? {},
    () => true, () => "visible", undefined, () => false, () => false,
    { current: "c", collapsed: (group: string, byDefault: boolean) => collapsed[group] ?? byDefault, seen: (id: string) => id !== "a" }).map(slot => slot.text);
  expect(run()).toEqual(["page:x",
    "|y:00||new|1/2", "|y:01||group_open|", "|chapter_hidden|", "|y:02||cur|0/1",
    "|y:03||group_closed|", "|chapter_collapsed|", "|group_hidden|", "|chapter_hidden|", "|y:04||chapter_locked|"]);
  // Folding g pulls everything below it up.
  expect(run({ g: true, h: false })).toEqual(["page:x",
    "|y:00||new|1/2", "|y:01||group_closed|", "|chapter_hidden|", "|chapter_collapsed|",
    "|y:02||group_open|", "|y:03|2/2", "|group_hidden|", "|chapter_hidden|", "|y:04||chapter_locked|"]);
});

it("folds a group on click, remembers it per player, and lights up only chapters unlocked after the first visit", async () => {
  const config = parseConfig(fixture);
  const model = config.campaigns[0];
  model.chapterGroups = [{ id: "later", titleKey: `tzgq.campaign.${model.id}.group.later` }];
  model.chapters[1].group = "later";
  const campaign = { ...model, questsById: new Map(model.quests.map(q => [q.id, q])) };
  const built = await buildLayouts(config);
  const player = { id: "tester", getComponent: () => undefined };
  const scope = { id: player.id, revision: 0 };
  const container = mockContainer(500);
  const stored = new Map<string, unknown>();
  const unlocked = new Set([model.chapters[0].id]);
  const runtime = loadRuntime<{
    selectPage: (player: unknown) => { chapter: { id: string }; page: { id: string } };
    populate: (view: unknown) => void;
    activate: (view: unknown, action: { kind: string; id?: string }) => void;
  }>("ui/chest.js", ["selectPage", "populate", "activate"], {
    ItemStack, campaigns: new Map([[campaign.id, campaign]]), layouts: built.tree, bookModals: built.modals, modalStart: built.modalStart,
    key: (...parts: string[]) => parts.join(":"), read: (_: unknown, name: string, fallback: unknown) => stored.get(name) ?? fallback,
    write: (_: unknown, name: string, value: unknown) => stored.set(name, value), scopeFor: () => scope,
    recordFor: () => ({ complete: false, rewards: {}, revision: 0 }), claim: vi.fn(), inspect: vi.fn(), chestSlots,
    stateFor: () => "active", dependencyState: () => "locked",
    chapterForScope: (_: unknown, __: unknown, chapter: { id: string }) => unlocked.has(chapter.id),
  });
  const view = { ...runtime.selectPage(player), campaign, player, scope, container, slots: [], modal: undefined };
  runtime.populate(view);
  const slotOf = (kind: string, id: string) => 1 + built.pages[0].actions.findIndex(action => action.kind === kind && action.id === id);
  const text = (kind: string, id: string) => container.getItem(slotOf(kind, id))?.nameTag ?? "";
  expect(stored.get(`sidebar:${model.id}`)).toMatchObject({ version: 1, seen: [model.chapters[0].id] });
  expect(text("chapter", model.chapters[0].id)).toContain("|cur|");
  expect(text("group", "later")).toContain("|group_open|");
  // The chapter unlocked after the first visit sparkles until it is opened.
  unlocked.add(model.chapters[1].id);
  runtime.populate(view);
  expect(text("chapter", model.chapters[1].id)).toContain("|new|");
  runtime.activate(view, { kind: "group", id: "later" });
  expect(text("group", "later")).toContain("|group_closed|");
  expect(text("chapter", model.chapters[1].id)).toBe("|chapter_collapsed|");
  expect(stored.get(`sidebar:${model.id}`)).toMatchObject({ collapsed: { later: true } });
  runtime.activate(view, { kind: "group", id: "later" });
  runtime.activate(view, { kind: "chapter", id: model.chapters[1].id });
  expect(text("chapter", model.chapters[1].id)).not.toContain("|new|");
  expect((stored.get(`sidebar:${model.id}`) as { seen: string[] }).seen).toContain(model.chapters[1].id);
});

it("exports group rows, row copies sharing one template per entry, and the four sidebar textures", async () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  campaign.chapterGroups = [{ id: "side", titleKey: `tzgq.campaign.${campaign.id}.group.side`, collapsed: true }];
  campaign.chapters[1].group = "side";
  const { lang } = withLang(config);
  lang.zh_CN[campaign.chapterGroups[0].titleKey] = "支线";
  lang.en_US[campaign.chapterGroups[0].titleKey] = "Side";
  const { files } = await buildPackFiles({ ...context(), config, lang, template: loadTemplate(), loadFrame: loadPublicFrame,
    identity: { ...newIdentity(), version: [1, 0, 0] } });
  const raw = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")));
  const templates = Object.keys(raw).filter(key => key.startsWith(`tzgq_tpl_sidebar_${campaign.id}_`));
  expect(templates).toHaveLength(campaign.chapters.length + 1);
  const ui = JSON.stringify(expandChestTemplates(raw));
  for (const tag of ["|group_open|", "|group_closed|", "|cur|", "|new|", "|y:02|"]) expect(ui).toContain(tag);
  expect(ui).not.toContain(" or ");
  for (const name of ["sidebar_current", "sidebar_group_open", "sidebar_group_closed", "sidebar_new"]) {
    expect(files.has(`Quests_RP/textures/tzgq/${name}.png`)).toBe(true);
  }
  const layout = new TextDecoder().decode(files.get("Quests_BP/scripts/generated/layout.js")).replace(/\\"/g, "\"");
  expect(layout).toContain('"kind":"group","id":"side","collapsed":true');
  expect(new TextDecoder().decode(files.get("Quests_RP/texts/zh_CN.lang"))).toContain(`${campaign.chapterGroups[0].titleKey}.sidebar_group_0=支线`);
});

it("checks groups: unknown group, duplicate and empty groups, too many rows, names that do not fit", () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const key = (id: string) => `tzgq.campaign.${campaign.id}.group.${id}`;
  campaign.chapterGroups = [{ id: "a", titleKey: key("a") }, { id: "a", titleKey: key("a") }, { id: "empty", titleKey: key("empty") }];
  campaign.chapters[0].group = "missing";
  const ctx = withLang(config);
  for (const locale of ["en_US", "zh_CN"] as const) for (const id of ["a", "empty"]) ctx.lang[locale][key(id)] = id;
  ctx.lang.zh_CN[campaign.chapters[1].titleKey] = "一个非常非常长的章节名称";
  const codes = validate(config, ctx).map(issue => `${issue.severity}:${issue.code}`);
  expect(codes).toEqual(expect.arrayContaining(["error:chapter.group.unknown", "error:campaign.group.duplicate",
    "warning:campaign.group.empty", "warning:chapter.title.too_long"]));
});
