import { expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { pageEdges } from "../../src/schema/edges";
import type { Edge } from "../../src/schema/quest";
import { useEditor } from "../../src/store/editorStore";

function setup(route: Edge["route"], waypoints?: Edge["waypoints"]) {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const page = campaign.chapters[0].pages[0];
  const [from, to] = campaign.quests.filter(quest => quest.chapterId === "start" && quest.pageId === "route");
  Object.assign(from, { x: 30, y: 30 });
  Object.assign(to, { x: 140, y: 100 });
  page.edges = [{ from: from.id, to: to.id, route, waypoints }];
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route" });
  return {
    ...useEditor.getState(),
    edge: () => pageEdges(useEditor.getState().config, "trail", "start", "route")[0],
  };
}

it("preserves automatic orthogonal bends when inserting a waypoint", () => {
  const { insertWaypoint, edge } = setup("orthogonal");
  insertWaypoint(0, { x: 77.4, y: 30 });
  expect(edge()).toMatchObject({ route: "manual", waypoints: [{ x: 77, y: 30 }, { x: 140, y: 30 }] });
});

it("inserts before waypoint zero on the first segment and between waypoints on the second", () => {
  const { insertWaypoint, edge } = setup("manual", [{ x: 80, y: 30 }, { x: 120, y: 60 }]);
  insertWaypoint(0, { x: 65, y: 30 });
  insertWaypoint(0, { x: 100, y: 45 });
  expect(edge().waypoints).toEqual([{ x: 65, y: 30 }, { x: 80, y: 30 }, { x: 100, y: 45 }, { x: 120, y: 60 }]);
});

it("removes only the requested waypoint and keeps manual routing when empty", () => {
  const { removeWaypoint, edge } = setup("manual", [{ x: 80, y: 30 }, { x: 120, y: 60 }]);
  removeWaypoint(0, 1);
  expect(edge().waypoints).toEqual([{ x: 80, y: 30 }]);
  removeWaypoint(0, 0);
  expect(edge()).toMatchObject({ route: "manual", waypoints: [] });
});
