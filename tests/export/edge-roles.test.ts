import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { newIdentity } from "../../src/store/progressMode";
import { pageEdges } from "../../src/schema/edges";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { loadRuntime } from "../runtime/chest-harness";

it("omits hidden slot, textures and hover copies while retaining the actual dependency", async () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0],
    chapter = campaign.chapters[0],
    page = chapter.pages[0];
  page.edges = pageEdges(config, campaign.id, chapter.id, page.id).map((e) => ({ ...e, hidden: true }));
  const input = { config, ...context(), template: loadTemplate(), identity: newIdentity(), loadFrame: loadPublicFrame };
  const hidden = await buildPackFiles(input);
  const first = hidden.built.pages[0];
  expect(first.edges).toEqual([]);
  expect([...hidden.files.keys()].some((path) => path.includes("edge_" + first.layoutId + "_"))).toBe(false);
  expect(JSON.stringify(hidden.chestUi)).not.toContain("edge_" + first.layoutId + "_");
  const edge = page.edges.find((e) => e.to === "supplies")!;
  const target = campaign.quests.find((q) => q.id === edge.to)!;
  const { unlocked } = loadRuntime<{ unlocked: (...args: unknown[]) => boolean }>("progress/store.js", ["unlocked"], {
    world: {},
  });
  const canStart = () => unlocked({}, campaign, target, { complete: () => false });
  expect(canStart()).toBe(false);
  delete edge.hidden;
  edge.decorative = true;
  target.deps = [];
  expect(canStart()).toBe(true);
  const result = await buildPackFiles(input);
  const layout = result.built.pages[0];
  expect(layout.edges).toHaveLength(1);
  const [line] = layout.edges;
  expect(line.decorative).toBe(true);
  expect(result.files.has("Quests_RP/textures/tzgq/" + line.texture + "_hover.png")).toBe(true);
  expect(JSON.stringify(result.chestUi)).toContain(line.texture + "_hover");
  const { chestSlots } = loadRuntime<{ chestSlots: (...args: unknown[]) => { text: string }[] }>(
    "ui/chestSlots.js",
    ["chestSlots"],
    {},
  );
  for (const state of ["active", "claimable", "complete"]) {
    const slots = chestSlots(
      layout,
      new Map(campaign.quests.map((q) => [q.id, q])),
      (q: { id: string }) => (q.id === edge.from ? state : "active"),
      () => "unused",
    );
    expect(slots.at(-1)?.text).toBe("textures/tzgq/" + line.texture + (state === "active" ? "_locked" : "_complete"));
  }
});
