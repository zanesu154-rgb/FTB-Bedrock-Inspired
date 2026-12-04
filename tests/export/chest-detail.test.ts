import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { buildLayouts } from "../../src/export/layout";
import { validate } from "../../src/schema/validate";
import { context, loadSampleConfig } from "../helpers";

it("generates one unique detail marker per quest and reserves 31 slots globally", async () => {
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
  ctx.lang.zh_CN[quest.descriptionKey] = "字".repeat(241);
  quest.conditions = Array.from({ length: 7 }, (_, i) => ({
    id: `collect_${i}`, type: "collect", itemId: "custom:unknown", count: 10,
  }));
  const issues = validate(config, ctx);
  expect(issues).toEqual(expect.arrayContaining([
    expect.objectContaining({ code: "detail.limit", severity: "error" }),
    expect.objectContaining({ code: "detail.description", severity: "error" }),
    expect.objectContaining({ code: "detail.name", severity: "warning" }),
  ]));
});

it("derives slots from persistent progress on reopen and discards stale confirmations", async () => {
  const source = await readFile(new URL("../../public/template/Quests_BP/scripts/ui/chestDetail.js", import.meta.url), "utf8");
  const { detailSlots, detailAction, detailPageTag, resetDetail } = await import(
    /* @vite-ignore */ `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
  );
  const quest = { conditions: [{ id: "collect", count: 10, type: "collect", consume: true }], rewards: [{ id: "reward" }] };
  const active = { complete: false, conditions: { collect: { count: 3 } }, rewards: {} };
  const initial = detailSlots(quest, active, "active");
  expect(initial[5].text).toBe("3/10");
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
  expect(detailPageTag(pageTag, "example")).toBe("page:route|detail:example|panel:01|");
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
  expect(reopened[5].text).toBe("10/10|done|");
  expect(reopened[11].text).toBe("|claimed|");
  expect(reopened[23]).toBeUndefined();
  expect(reopened[29]).toBeUndefined();
});
