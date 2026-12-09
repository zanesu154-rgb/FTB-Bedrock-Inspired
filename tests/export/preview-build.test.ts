import { describe, expect, it } from "vitest";
import { expandChestControl, expandChestTemplates } from "../../src/export/chestTemplates";
import { buildPackFiles } from "../../src/export/mcaddon";
import { edgeTexture } from "../../src/export/raster";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate } from "../helpers";
import { newIdentity } from "../../src/store/progressMode";

const input = () => {
  const { lang, skin } = context();
  return { config: loadSampleConfig(), lang, skin, template: loadTemplate(), loadFrame: loadPublicFrame, identity: newIdentity() };
};
type Control = { controls?: Record<string, Control>[] };
const pageOf = (root: Control, name: string) => root.controls!.find(group => name in group)![name];

describe("preview build", () => {
  it("returns the UI in memory and leaves the packaged file to real exports", async () => {
    const preview = await buildPackFiles(input(), true);
    expect(preview.files.has("Quests_RP/ui/chest_screen.json")).toBe(false);
    expect(preview.uiStats.total).toBe(0);
    const exported = await buildPackFiles(input());
    expect(exported.files.has("Quests_RP/ui/chest_screen.json")).toBe(true);
    expect(exported.uiStats.total).toBeGreaterThan(0);
  });

  it("draws every page exactly like the factored export once templates are expanded", async () => {
    const preview = await buildPackFiles(input(), true);
    const exported = await buildPackFiles(input());
    const shipped = expandChestTemplates(JSON.parse(new TextDecoder().decode(exported.files.get("Quests_RP/ui/chest_screen.json"))));
    const previewDoc = preview.chestUi as unknown as Record<string, Control>;
    const previewRoot = (previewDoc.tzgq_quest_book.controls![0] as Record<string, Control>).tzgq_data;
    const shippedRoot = shipped.tzgq_quest_book.controls[0].tzgq_data as Control;
    for (const page of preview.built.pages) {
      const name = `tzgq_page_${page.layoutId}`;
      expect(expandChestControl(previewDoc, pageOf(previewRoot, name))).toEqual(pageOf(shippedRoot, name));
    }
  });

  it("reuses an edge texture for the same geometry", () => {
    const points = [{ x: 10, y: 10 }, { x: 80, y: 40 }];
    const first = edgeTexture(120, 80, points, "active", true, 6);
    expect(edgeTexture(120, 80, points.map(point => ({ ...point })), "active", true, 6)).toBe(first);
    expect(edgeTexture(120, 80, points, "locked", true, 6)).not.toBe(first);
  });
});

describe("preview focus page", () => {
  it("draws edge images only for the page on screen but keeps every edge position", async () => {
    const full = await buildPackFiles(input(), true);
    const first = full.built.pages[0];
    const focused = await buildPackFiles({ ...input(), focusPage: { campaignId: first.campaignId, chapterId: first.chapterId, pageId: first.pageId } }, true);
    const edgeFiles = (files: Map<string, Uint8Array>) => [...files.keys()].filter(path => /\/edge_.*_(locked|active|complete|hover)\.png$/.test(path) || path.includes("textures/tzgq/edges/"));
    expect(edgeFiles(focused.files).length).toBeLessThanOrEqual(edgeFiles(full.files).length);
    for (const [index, page] of focused.built.pages.entries()) {
      expect(page.edges.map(edge => edge.rect)).toEqual(full.built.pages[index].edges.map(edge => edge.rect));
    }
    for (const edge of first.edges) {
      expect(focused.files.has(`Quests_RP/textures/tzgq/${edge.texture}_active.png`)).toBe(true);
    }
  });
});
