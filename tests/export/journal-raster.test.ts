// @vitest-environment happy-dom
import { decode } from "fast-png";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { JournalLines } from "../../src/editor/JournalCanvas";
import { journalPathRouter } from "../../src/editor/journalLines";
import { journalRaster } from "../../src/export/journalRaster";
import { buildPackFiles } from "../../src/export/mcaddon";
import { pageEdges } from "../../src/schema/edges";
import { journalRoot } from "../../src/skin/journalAssets";
import { skinView } from "../../src/skin/vanilla-icons";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate, node } from "../helpers";

it("matches every pixel of the editor's JournalLines sprites on the sample route page", async () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  const chapter = campaign.chapters[0];
  const page = chapter.pages[0];
  const nodes = campaign.quests.filter(q => q.chapterId === chapter.id && q.pageId === page.id);
  const edges = pageEdges(config, campaign.id, chapter.id, page.id);
  const route = journalPathRouter(nodes);
  const paths = edges.map(edge => ({ points: route(edge, edges), arrow: !edge.decorative }));
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(createElement("svg", null, createElement(JournalLines, { paths })));
  expect(host.querySelectorAll('[data-journal-line="journal_arrow_r"]')).toHaveLength(2);
  expect(host.querySelector('[data-journal-line="journal_line_t_left"]')).toBeTruthy();

  const template = loadTemplate();
  const { files, built } = await buildPackFiles({
    ...context(), config, template, skin: skinView("journal"), identity: newIdentity(), loadFrame: loadPublicFrame,
  });
  const layout = built.pages.find(p => p.campaignId === campaign.id && p.chapterId === chapter.id && p.pageId === page.id)!;
  const texture = decode(files.get(journalRoot + "flow_" + layout.layoutId + ".png")!);
  expect([texture.width, texture.height, texture.channels]).toEqual([page.width, page.height, 4]);

  // Paint the actual SVG images in DOM order. The line parts have binary alpha.
  const expected = new Uint8Array(page.width * page.height * 4);
  for (const image of host.querySelectorAll("[data-journal-line]")) {
    const sprite = decode(template.get(journalRoot + image.getAttribute("data-journal-line") + ".png")!);
    const [x, y, w, h] = ["x", "y", "width", "height"].map(key => Number(image.getAttribute(key)));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const source = (Math.floor(j * sprite.height / h) * sprite.width + Math.floor(i * sprite.width / w)) * 4;
      if (sprite.data[source + 3]) expected.set([110, 82, 58, 255], ((y + j) * page.width + x + i) * 4);
    }
  }
  expect(Buffer.from(new Uint8Array(texture.data)).equals(Buffer.from(expected))).toBe(true);
});

it("keeps manual decorative lines at actual frame boundaries and excludes both hiding rules", async () => {
  const template = loadTemplate();
  const nodes = [node("a", { frameSize: 20 }), node("b", { x: 120, frameSize: 40 }), node("c", { y: 110, hideIncomingEdges: true })];
  const png = await journalRaster({ id: "route", width: 160, height: 400, edges: [
    { from: "a", to: "b", route: "manual", waypoints: [{ x: 40, y: 300 }, { x: 120, y: 300 }], decorative: true },
    { from: "b", to: "c" }, { from: "b", to: "a", hidden: true },
  ] }, nodes, async path => template.get(path)!);
  const { data, width } = decode(png);
  const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3];
  expect([alpha(40, 49), alpha(40, 50), alpha(80, 300), alpha(120, 60), alpha(120, 59)]).toEqual([0, 255, 255, 255, 0]);
  expect([alpha(80, 40), alpha(80, 110), alpha(121, 62)]).toEqual([0, 0, 0]);
});
