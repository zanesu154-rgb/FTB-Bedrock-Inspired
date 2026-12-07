import { expect, it } from "vitest";
import { parseConfig } from "../../src/schema/quest";
import { chapterAvailable } from "../../src/schema/dependencies";
import { validate } from "../../src/schema/validate";
import { context } from "../helpers";
import fixture from "../fixtures/v2-migration/runtime-v2.json";

const findIssues = (config: ReturnType<typeof parseConfig>) => validate(config, context());
it("checks distinct prerequisites and points to the threshold field", () => {
  const config = parseConfig(fixture);
  const quest = config.campaigns[0].quests[2];
  quest.deps = ["one", "one"];
  quest.depCount = 2;
  expect(findIssues(config)).toContainEqual(expect.objectContaining({ code: "dep.count",
    loc: expect.objectContaining({ questId: "three", field: "depCount" }) }));
  quest.depCount = 1;
  expect(findIssues(config).some(issue => issue.code === "dep.count")).toBe(false);
});

it("reports chapter reference errors and ambiguous or missing previous chapters", () => {
  const config = parseConfig(fixture);
  const [start, next] = config.campaigns[0].chapters;
  start.requires = { previousChapter: true };
  expect(findIssues(config).some(issue => issue.code === "chapter.previous")).toBe(true);
  delete start.requires;
  next.order = start.order;
  expect(findIssues(config).some(issue => issue.code === "chapter.previous")).toBe(true);
  next.requires = { quests: ["three", "invalid"], mode: "all" };
  expect(findIssues(config).filter(issue => issue.code === "chapter.requires")).toHaveLength(2);
});

it("permits any/count paths with enough outside tasks, detects combined deadlocks and uses chapter ordering", () => {
  const config = parseConfig(fixture);
  const campaign = config.campaigns[0];
  const [start, next] = campaign.chapters;
  campaign.quests[1].deps = ["three"];
  expect(findIssues(config).some(issue => issue.code === "dep.cycle")).toBe(true);
  next.requires = { quests: ["one", "two"], mode: "any" };
  expect(findIssues(config).some(issue => issue.code === "dep.cycle")).toBe(false);
  campaign.quests[2].depCount = 2;
  expect(findIssues(config).some(issue => issue.code === "dep.cycle")).toBe(true);
  campaign.quests[2].depMode = "any";
  delete campaign.quests[2].depCount;
  expect(findIssues(config).some(issue => issue.code === "dep.cycle")).toBe(false);
  start.order = 3;
  next.requires = { previousChapter: true };
  expect(findIssues(config).some(issue => issue.code === "chapter.previous")).toBe(true);
  expect(chapterAvailable(campaign, next, () => true)).toBe(false);
});
