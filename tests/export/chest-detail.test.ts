import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { resourceName } from "../../src/editor/forms/summaries";
import { detailLanguage } from "../../src/export/detailUi";
import { buildLayouts } from "../../src/export/layout";
import { validate } from "../../src/schema/validate";
import { context, loadSampleConfig } from "../helpers";

it("generates one unique detail marker per quest and reserves 39 slots globally", async () => {
  const config = loadSampleConfig();
  const { pages } = await buildLayouts(config);
  const start = Math.max(...pages.map(page => page.actions.length + page.edges.length + 1));
  expect(pages.every(page => page.detailStart === start)).toBe(true);
  const details = pages.flatMap(page => page.details ?? []);
  expect(details).toHaveLength(config.campaigns.flatMap(campaign => campaign.quests).length);
  expect(new Set(details.map(({ id }) => id)).size).toBe(details.length);
  const chapter = config.campaigns[0].chapters[0];
  const quest = config.campaigns[0].quests[0];
  config.campaigns[0].quests.push(...Array.from({ length: 470 }, (_, i) => ({
    ...quest, id: `extra_${i}`, chapterId: chapter.id, pageId: chapter.pages[0].id,
  })));
  await expect(buildLayouts(config)).rejects.toThrow(/500 槽/);
});

it("reports oversized details and unresolved names", () => {
  const config = loadSampleConfig();
  const ctx = context();
  const quest = config.campaigns[0].quests[0];
  ctx.lang.zh_CN[quest.descriptionKey] = "字".repeat(999);
  expect(validate(config, ctx).filter(issue => issue.code === "detail.description")).toEqual([]);
  ctx.lang.zh_CN[quest.descriptionKey] = "字".repeat(1001);
  quest.conditions = Array.from({ length: 13 }, (_, i) => ({
    id: `collect_${i}`, type: "collect", itemId: "custom:unknown", count: 10,
  }));
  const issues = validate(config, ctx);
  expect(issues).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "detail.limit", severity: "error", loc: expect.objectContaining({ field: "conditions.12" }), message: expect.stringMatching(/13/) }),
    expect.objectContaining({ code: "detail.description", severity: "error" }),
    expect.objectContaining({ code: "detail.name", severity: "warning" }),
  ]));
});

it("uses the same bilingual biome names in the editor, validation and exported details", () => {
  const config = loadSampleConfig();
  const ctx = context();
  const quest = config.campaigns[0].quests[0];
  const names = [
    ["minecraft:ocean", "Ocean", "海洋"],
    ["minecraft:soulsand_valley", "Soul Sand Valley", "灵魂沙峡谷"],
    ["minecraft:sulfur_caves", "Sulfur Caves", "硫磺洞穴"],
    ["minecraft:dappled_forest", "Dappled Forest", "斑驳森林"],
    ["minecraft:ice_caves", "Ice Caves", "寒冰洞穴"],
  ];
  quest.conditions = names.map(([biomeId], index) => ({ type: "reach_biome", id: `biome_${index}`, biomeId }));
  ctx.lang.en_US["tzgq.ui.reach_biome"] = "Reach %1";
  ctx.lang.zh_CN["tzgq.ui.reach_biome"] = "到达%1";
  const exported = detailLanguage([{ id: quest.id, quest }], ctx.lang);
  for (const [index, [biomeId, en, zh]] of names.entries()) {
    expect(resourceName(biomeId, "reach_biome", { locale: "en_US" })).toBe(en);
    expect(resourceName(biomeId, "reach_biome", { locale: "zh_CN" })).toBe(zh);
    expect(exported.en_US[`tzgq.detail.${quest.id}.condition.${index}`]).toBe(`Reach ${en}`);
    expect(exported.zh_CN[`tzgq.detail.${quest.id}.condition.${index}`]).toBe(`到达${zh}`);
  }
  expect(validate(config, ctx).filter(issue => issue.code === "detail.name" && issue.loc?.questId === quest.id)).toEqual([]);
});

it("derives slots from persistent progress on reopen and discards stale confirmations", async () => {
  // Imported from its file so its own import of ./lottery.js resolves.
  const { detailSlots, detailAction, detailPageTag, resetDetail } = await import(
    /* @vite-ignore */ new URL("../../public/template/Quests_BP/scripts/ui/chestDetail.js", import.meta.url).href
  );
  const quest = { conditions: [{ id: "collect", count: 10, type: "collect", consume: true }], rewards: [{ id: "reward" }] };
  const active = { complete: false, conditions: { collect: { count: 3 } }, rewards: {} };
  const incomplete = detailSlots(quest, active, "active", undefined, () => 3);
  expect(incomplete[5].text).toBe("|incomplete|");
  expect(incomplete[31].text).toBe("3/10");
  expect(incomplete[17]).toBeUndefined();
  const initial = detailSlots(quest, active, "active", undefined, () => 10);
  expect(initial[5].text).toBe("|ready|");
  expect(initial[31].text).toBe("10/10");
  expect(detailSlots(quest, active, "locked", undefined, () => 10)[17]).toBeUndefined();
  const request = initial[17].action;
  const { pending } = detailAction(request, undefined, 1);
  const confirmation = detailSlots(quest, active, "active", pending);
  expect(confirmation[17]).toBeUndefined();
  expect(confirmation[0]).toBeUndefined();
  expect(confirmation[29].action.kind).toBe("confirm");
  expect(confirmation[30].action.kind).toBe("cancel");
  expect(detailAction(confirmation[29].action, pending, 2).execute).toBeUndefined();
  expect(detailAction(confirmation[29].action, pending, 1).execute).toMatchObject(request);
  const claimed = { complete: true, conditions: { collect: { count: 10, done: true } }, rewards: { reward: { state: "claimed" } } };
  const pageTag = "page:route";
  expect(detailPageTag(pageTag, "example")).toBe("page:route|detail:example|panel:01||overlay|");
  const stacks = new Map(initial.map((entry: unknown, i: number) => [20 + i, entry]));
  stacks.set(0, detailPageTag(pageTag, "example"));
  stacks.set(1, "original graph slot");
  const chapter = { id: "chapter" };
  const page = { id: "route" };
  const view = { chapter, page, detail: { start: 20, slots: initial }, container: {
    setItem: (slot: number) => stacks.delete(slot),
  } };
  resetDetail(view, (target: typeof view) => {
    expect(target.chapter).toBe(chapter);
    expect(target.page).toBe(page);
    expect(target.detail).toBeUndefined();
    stacks.set(0, pageTag);
  });
  expect([...stacks]).toEqual([[0, pageTag], [1, "original graph slot"]]);
  const reopened = detailSlots(quest, claimed, "complete");
  expect(reopened[0].action.kind).toBe("back");
  expect(reopened[5].text).toBe("|done|");
  expect(reopened[31].text).toBe("10/10");
  expect(reopened[11].text).toBe("|claimed|");
  expect(reopened[23]).toBeUndefined();
  expect(reopened[29]).toBeUndefined();
});

it("marks a chapter with unclaimed rewards on another page without allocating a new slot", async () => {
  const source = await readFile(new URL("../../public/template/Quests_BP/scripts/ui/chestSlots.js", import.meta.url), "utf8");
  const { chestSlots } = await import(
    /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
  );
  const quests = new Map([["other-page", { id: "other-page", chapterId: "start" }]]);
  const layout = { token: "TZGQ/v1/fixture", actions: [{ kind: "chapter", id: "start" }], edges: [] };
  expect(chestSlots(layout, quests, () => "claimable", () => "active")).toEqual([
    { text: "page:fixture" }, { text: "|y:00||chapter_claimable|", action: layout.actions[0] },
  ]);
  expect(chestSlots(layout, quests, () => "complete", () => "active")[1].text).toBe("|y:00|");
});

it("restores the chest title after a queued realm assignment without rewriting it every tick", async () => {
  const source = await readFile(new URL("../../public/template/Quests_BP/scripts/ui/chestTitleGuard.js", import.meta.url), "utf8");
  const { protectChestTitle } = await import(
    /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
  );
  const tags = new Set<string>();
  let nameTag = "§a[天枢初期] 任务书";
  let writes = 0;
  const entity = {
    hasTag: (tag: string) => tags.has(tag),
    addTag: (tag: string) => tags.add(tag),
    removeTag: (tag: string) => tags.delete(tag),
    get nameTag() { return nameTag; },
    set nameTag(value: string) { nameTag = value; writes++; },
  };
  const title = "§r§0§f§d§r";
  protectChestTitle(entity, title);
  expect(tags).toEqual(new Set(["ms_realm_skip"]));
  tags.add("ms_realm_set");
  nameTag = "§a[天枢初期] 任务书";
  protectChestTitle(entity, title);
  expect(tags).toEqual(new Set(["ms_realm_skip"]));
  expect(entity.nameTag).toBe(title);
  protectChestTitle(entity, title);
  expect(writes).toBe(2);
});
