import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import type { UiControl } from "../../src/export/jsonUi";
import { encodePNG } from "../../src/export/png";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, minimal, node, withLang } from "../helpers";
import { skinView } from "../../src/skin/vanilla-icons";

const children = (parent: UiControl) => Object.assign({}, ...(parent.controls ?? [])) as Record<string, UiControl>;
const png = (color: number) => new Uint8Array(encodePNG(new Uint8Array(4 * 4 * 4).fill(color), 4, 4));
const layer = { id: "paper", assetId: "paper", visible: true, aboveGraph: false, fit: "original" as const,
  placement: { x: 0, y: 0, width: 150, height: 100 } };

it.each(["desktop", "phone"] as const)("orders ten mixed layers around every edge and node on %s", async kind => {
  const config = minimal();
  const campaign = config.campaigns[0];
  const page = campaign.chapters[0].pages[0];
  page.height = 500;
  delete page.edges;
  campaign.quests.push(node("second", { x: 120, deps: ["ready"] }));
  config.backgroundLayers = Array.from({ length: 10 }, (_, i) => ({
    ...layer, id: "picture" + i, scroll: i % 2 ? "scroll" : "fixed", aboveGraph: i >= 8,
  }));
  const { files } = await buildPackFiles({
    config, ...withLang(config), skin: skinView("btb"), bookTarget: { kind }, identity: newIdentity(),
    template: loadTemplate(), loadFrame: loadPublicFrame, backgrounds: new Map([["paper", png(255)]]),
  });
  const ui = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"))) as Record<string, UiControl>;
  const data = children(children(ui.tzgq_quest_book).tzgq_data);
  const root = Object.entries(data).find(([name]) => name.startsWith("tzgq_page_"))![1];
  const graph = children(children(root).graph);
  const port = graph.graph_port;
  const scroll = children(port)["scroll@common.scrolling_panel"];
  const panel = children(ui[String(scroll.$scrolling_content).slice(6)]).page_layer;
  const items = children(panel);
  const content = Object.entries(items).filter(([name]) => /^(edge|action)_/.test(name));
  expect(content.filter(([n]) => n.startsWith("edge_"))).toHaveLength(1);
  expect(content.filter(([n]) => n.startsWith("action_"))).toHaveLength(2);
  // Reconstruct independently from the two explicit +1 layers in ui_common.json.
  for (const native of [2, 0]) {
    const base = (port.layer ?? 0) + (scroll.layer ?? 0) + native + (panel.layer ?? 0);
    const depths = config.backgroundLayers.map(l => {
      const key = "custom_bg_" + l.id;
      const picture = graph[key] ?? items[key];
      expect(picture.type).toBe("image");
      expect(picture.controls).toBeUndefined();
      expect(picture.collection_index).toBeUndefined();
      return (picture.layer ?? 0) + (graph[key] ? 0 : base);
    });
    if (native === 2) expect(depths).toEqual([...depths].sort((a,b) => a-b));
    for (const [, item] of content) {
      const z = base + (item.layer ?? 0);
      expect(Math.max(...depths.slice(0,8))).toBeLessThan(z);
      const art = Object.values(children(item)).filter(child => child.type === "image");
      for (const picture of [item, ...art]) {
        expect(Math.min(...depths.slice(8))).toBeGreaterThan(z + (picture === item ? 0 : picture.layer ?? 0));
      }
    }
  }
});

it("omits off-page images until the bounds grow and retains other references", async () => {
  const config = minimal();
  const page = config.campaigns[0].chapters[0].pages[0];
  page.backgroundLayers = [{ ...layer, scroll: "scroll", placement: { ...layer.placement, y: 250 } }];
  const build = () => buildPackFiles({ config, ...withLang(config), identity: newIdentity(), template: loadTemplate(),
    loadFrame: loadPublicFrame, backgrounds: new Map([["paper", png(255)]]) });
  const path = "Quests_RP/textures/tzgq/bg/paper.png";
  const empty = await build();
  expect(empty.files.has(path)).toBe(false);
  expect(JSON.stringify(empty.chestUi)).not.toContain("custom_bg_paper");
  page.height = 300;
  const grown = await build();
  expect(grown.files.get(path)).toEqual(png(255));
  expect(JSON.stringify(grown.chestUi)).toContain('"uv_size":[4,2]');
  expect(page.backgroundLayers[0].placement).toMatchObject({ y: 250, height: 100 });
  page.height = 220;
  page.backgroundLayers.push({ ...layer, id: "visible" });
  const shared = await build();
  expect(shared.files.has(path)).toBe(true);
  expect(JSON.stringify(shared.chestUi)).not.toContain("custom_bg_paper");
});
