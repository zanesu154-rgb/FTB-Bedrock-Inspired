import { expect, it } from "vitest";
import { exclusiveLockedProgress } from "../../src/schema/exclusive";
import { effectiveLockedProgress } from "../../src/schema/lockedProgress";
import type { Quest } from "../../src/schema/quest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { validate } from "../../src/schema/validate";
import { errorCodes, loadPublicFrame, loadTemplate, minimal, node, withLang } from "../helpers";

function book(quests: (Partial<Quest> & { id: string })[]) {
  const config = minimal();
  config.campaigns[0].quests.push(...quests.map(({ id, ...rest }, i) => node(id, { x: 60 + i * 34, y: 90, ...rest })));
  config.campaigns[0].chapters[0].pages[0].width = 600;
  config.campaigns[0].chapters[0].pages[0].height = 200;
  return config;
}
const codes = (config: ReturnType<typeof book>) => validate(config, withLang(config)).map(issue => issue.code).filter(code => code.startsWith("exclusive"));
const fork = [{ id: "a", deps: ["ready"], exclusiveGroup: "g" }, { id: "b", deps: ["ready"], exclusiveGroup: "g" }];

it("accepts routes that join with any, and finds dead ends several quests later", () => {
  const tail = [{ id: "a2", deps: ["a"] }, { id: "b2", deps: ["b"] }];
  expect(codes(book([...fork, ...tail, { id: "join", deps: ["a2", "b2"], depMode: "any" }]))).toEqual([]);
  const stuck = book([...fork, ...tail, { id: "join", deps: ["a2", "b2"] }, { id: "after", deps: ["join"] }]);
  const found = validate(stuck, withLang(stuck)).filter(issue => issue.code === "exclusive.impossible");
  expect(found.map(issue => issue.loc?.questId)).toEqual(["join"]);
  expect(codes(book([{ id: "a", exclusiveGroup: "g" }, { id: "b", deps: ["a"], exclusiveGroup: "g" }]))).toEqual(["exclusive.impossible"]);
  const three = [...fork, { id: "c", deps: ["ready"], exclusiveGroup: "g" }];
  expect(codes(book([...three, { id: "two", deps: ["a", "b", "c"], depMode: "count", depCount: 2 }]))).toEqual(["exclusive.impossible"]);
});

it("reports lone, repeatable, crowded and instant routes", () => {
  expect(codes(book([{ id: "a", exclusiveGroup: "g" }]))).toEqual(["exclusive.single"]);
  expect(codes(book([{ ...fork[0], repeatable: { cooldownSec: 60 } }, fork[1]]))).toEqual(["exclusive.repeatable"]);
  expect(codes(book(Array.from({ length: 9 }, (_, i) => ({ id: "r" + i, exclusiveGroup: "g" }))))).toEqual(["exclusive.limit"]);
  expect(codes(book([{ ...fork[0], conditions: [{ id: "c", type: "has_tag", tag: "vip" }] }, fork[1]]))).toEqual(["exclusive.instant"]);
});

it("reports a chapter that needs two routes at once", () => {
  const config = book(fork);
  const [first] = config.campaigns[0].chapters;
  config.campaigns[0].chapters.push({ ...structuredClone(first), id: "late", order: first.order + 1, requires: { quests: ["a", "b"], mode: "all" } });
  expect(codes(config)).toEqual(["exclusive.chapter"]);
});

it("limits early progress on routes and on what follows them", () => {
  const { campaigns: [campaign] } = book([...fork, { id: "a2", deps: ["a"] }, { id: "join", deps: ["a", "b"], depMode: "any" }]);
  const effective = (id: string) => effectiveLockedProgress(campaign, campaign.quests.find(quest => quest.id === id));
  expect(["ready", "a", "b", "a2", "join"].map(effective)).toEqual(["complete", "afterUnlock", "afterUnlock", "remember", "complete"]);
  expect(exclusiveLockedProgress(campaign, campaign.quests.find(quest => quest.id === "a2")!, "afterUnlock")).toBeUndefined();
});

it("exports the group, its texts and the runtime only when a book has one", async () => {
  const build = async (config: ReturnType<typeof book>) => {
    const { lang, skin } = withLang(config);
    lang.en_US[config.campaigns[0].quests.at(-1)!.titleKey] = "Warrior";
    const { files, chestUi } = await buildPackFiles({ config, lang, skin, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });
    const read = (path: string) => new TextDecoder().decode(files.get(path));
    return { ui: JSON.stringify(chestUi), config: read("Quests_BP/scripts/config/quests_config.js"), english: read("Quests_RP/texts/en_US.lang"),
      scripts: [...files.keys()].filter(path => path.endsWith(".js")).map(read).join("\n") };
  };
  const plain = await build(book([{ id: "a", deps: ["ready"], exclusiveGroup: "g" }]));
  expect(plain.scripts).not.toMatch(/exclusive|closedRoutes|route_chosen/i);
  expect(plain.ui).not.toContain("|closed|");
  const chosen = await build(book(fork));
  expect(chosen.scripts).toContain("closedRoutes");
  expect(chosen.scripts).not.toContain("@exclusive");
  expect(chosen.config.match(/"exclusiveGroup": "g"/g)).toHaveLength(2);
  expect(chosen.config.match(/"lockedProgress": "afterUnlock"/g)).toHaveLength(2);
  expect(chosen.english).toMatch(/\.route=Choose only one: Warrior/);
  expect(chosen.ui).toContain("|pick|");
  expect(chosen.ui).toContain("|closed|");
});
it("keeps error codes of ordinary books unchanged", () => {
  const config = book([]);
  expect(errorCodes(config, withLang(config)).filter(code => code.startsWith("exclusive"))).toEqual([]);
});
