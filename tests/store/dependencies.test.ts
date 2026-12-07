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
