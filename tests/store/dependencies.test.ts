import { expect, it } from "vitest";
import { blockedPrerequisites } from "../../src/schema/dependencies";
import { samePageDepEdges } from "../../src/schema/edges";
import { validate } from "../../src/schema/validate";
import { useEditor } from "../../src/store/editorStore";
import { context, loadSampleConfig } from "../helpers";

function setup(explicit: boolean) {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const page = campaign.chapters[0].pages[0];
  if (explicit) page.edges = samePageDepEdges(config, campaign.id, campaign.chapters[0].id, page.id);
  else delete page.edges;
  const ctx = context();
  useEditor.setState({ config, lang: ctx.lang, campaignId: campaign.id, projectId: null });
  const current = () => useEditor.getState().config;
  return {
    ...useEditor.getState(),
    current,
    edges: () => current().campaigns[0].chapters[0].pages[0].edges,
    deps: (id: string) => current().campaigns[0].quests.find(quest => quest.id === id)?.deps,
    warnings: () => validate(current(), ctx).filter(issue => issue.code === "edge.diverge"),
  };
}

it("keeps explicit edges in sync and preserves geometry of unrelated edges", () => {
  const { addDep, removeDep, deps, edges, warnings } = setup(true);
  const originals = structuredClone(edges());
  addDep("hunter", "supplies");
  addDep("hunter", "supplies");
  expect(deps("supplies")).toEqual(["ready", "hunter"]);
  expect(edges()).toEqual([...originals!, { from: "hunter", to: "supplies" }]);
  expect(warnings()).toEqual([]);
  removeDep("hunter", "supplies");
  expect(deps("supplies")).toEqual(["ready"]);
  expect(edges()).toEqual(originals);
  expect(warnings()).toEqual([]);
});

it("leaves implicit and cross-page edges alone", () => {
  const implicit = setup(false);
  implicit.addDep("hunter", "supplies");
  expect(implicit.deps("supplies")).toContain("hunter");
  implicit.removeDep("hunter", "supplies");
  expect(implicit.edges()).toBeUndefined();

  const explicit = setup(true);
  const before = explicit.edges();
  explicit.removeDep("supplies", "nether");
  expect(explicit.deps("nether")).not.toContain("supplies");
  explicit.addDep("supplies", "nether");
  expect(explicit.deps("nether")).toContain("supplies");
  expect(explicit.edges()).toEqual(before);
  expect(explicit.warnings()).toEqual([]);
});

it("allows a cycle that has an outside any-mode prerequisite, and blocks actual deadlocks", () => {
  const { addDep, current, deps } = setup(true);
  const blocked = blockedPrerequisites(current().campaigns[0].quests, "supplies");
  expect(blocked).toEqual(new Set(["supplies", "nether", "wastes"]));
  addDep("wastes", "supplies");
  addDep("missing", "supplies");
  expect(deps("supplies")).toEqual(["ready", "wastes"]);
  addDep("wastes", "hunter");
  expect(deps("hunter")).toEqual(["ready"]);
});

it("updates both prerequisite groups atomically and only draws unlock edges", async () => {
  const {current, setDepRow, addDep, edges, updateQuest} = setup(true);
  const target = () => current().campaigns[0].quests.find(q => q.id === "supplies")!;
  await updateQuest("supplies", {visibility:"hidden"});
  addDep("hunter", "supplies");
  expect(target().reveal).toBeUndefined();
  setDepRow("hunter", "supplies", true, false);
  setDepRow("ready", "supplies", false, true);
  expect(target().deps).toEqual(["hunter"]);
  expect(target().reveal?.quests).toEqual(["ready"]);
  expect(edges()!.filter(edge => edge.to === "supplies")).toEqual([{from:"hunter",to:"supplies"}]);
  await updateQuest("supplies", {visibility:"visible"});
  expect(target().reveal?.quests).toEqual(["ready"]);
  expect(validate(current(), context()).some(i => i.code === "reveal.ignored")).toBe(true);
  await updateQuest("supplies", {visibility:"secret"});
  setDepRow("ready", "supplies", false, false);
  expect(target().revealEmpty).toBe(true);
  setDepRow("hunter", "supplies", true, true);
  expect(target()).not.toHaveProperty("reveal");
  expect(target()).not.toHaveProperty("revealEmpty");
  setDepRow("hunter", "supplies", false, false);
  expect(target().deps).toEqual([]);
});

it("reports missing reveal targets, circular reveal-only references and empty hidden groups", () => {
  const {current} = setup(true);
  const [a,b] = current().campaigns[0].quests;
  a.visibility = "hidden";
  const issues = () => validate(current(), context()).filter(i => i.code.startsWith("reveal.")).map(i => [i.code,i.severity]);
  expect(issues()).toContainEqual(["reveal.empty","warning"]);
  a.reveal = {quests:[b.id,"missing"]};
  expect(issues()).toContainEqual(["reveal.missing","error"]);
  expect(issues()).toContainEqual(["reveal.cycle","warning"]);
});

it.each(["hidden", "secret"] as const)("warns when %s has only display prerequisites until an unlock is checked", async visibility => {
  const {current, setDepRow, updateQuest} = setup(true);
  const warning = () => validate(current(), context()).find(issue => issue.code === "reveal.noUnlock");
  await updateQuest("supplies", {visibility});
  expect(warning()).toBeUndefined();
  setDepRow("ready", "supplies", false, true);
  expect(warning()).toMatchObject({severity: "warning", loc: {questId: "supplies", field: "deps"}});
  await updateQuest("supplies", {visibility: "visible"});
  expect(warning()).toBeUndefined();
  await updateQuest("supplies", {visibility});
  setDepRow("hunter", "supplies", true, false);
  expect(warning()).toBeUndefined();
});
