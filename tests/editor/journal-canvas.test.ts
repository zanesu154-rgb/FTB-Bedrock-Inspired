// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { JournalLines, JournalNodeArtwork } from "../../src/editor/JournalCanvas";
import { clampJournalPage, journalMetrics, journalAutoPath, journalBadge, journalLinePieces, journalRoute, orthogonalPath } from "../../src/editor/journalLines";
import { JOURNAL_FLOW } from "../../src/export/journal";
import { buildLayouts } from "../../src/export/layout";
import { loadSampleConfig } from "../helpers";
import { NodeArtwork } from "../../src/editor/NodeArtwork";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("caps the page width but keeps the authored height independent of the viewport", () => {
  expect(clampJournalPage(500, 5000)).toEqual({ width: 312, height: 5000 });
  expect(JOURNAL_FLOW).toEqual({ width: 320, height: 210, inner: { x: 4, y: 22, width: 312, height: 184 } });
});

it("draws journal nodes and orthogonal line pieces from the journal sprites", () => {
  expect(orthogonalPath([{ x: 0, y: 0 }, { x: 10, y: 8 }])).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }]);
  expect(journalRoute([{ x: 13, y: 0 }, { x: 20, y: 0 }, { x: 27, y: 8 }], { x: 0, y: 0 }, { x: 40, y: 20 }))
    .toEqual([{ x: 14, y: 0 }, { x: 20, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 6 }]);
  expect(journalBadge("complete")).toBe("journal_badge_done");
  expect(journalBadge("claimable")).toBe("journal_badge_claimable");
  expect(journalBadge("locked")).toBe("journal_badge_lock");
  expect(journalBadge("active")).toBeUndefined();
  expect(journalAutoPath({ id: "a", x: 36, y: 60 }, { id: "b", x: 112, y: 60 }, [])).toEqual([{ x: 50, y: 60 }, { x: 98, y: 60 }]);
  expect(journalAutoPath({ id: "a", x: 36, y: 60 }, { id: "b", x: 112, y: 40 }, [{ id: "b", x: 112, y: 40 }, { id: "c", x: 112, y: 91 }]))
    .toEqual([{ x: 50, y: 60 }, { x: 74, y: 60 }, { x: 74, y: 40 }, { x: 98, y: 40 }]);
  expect(journalAutoPath({ id: "a", x: 112, y: 40 }, { id: "b", x: 36, y: 60 }, [])).toBeUndefined();
  const corner = journalLinePieces([{ points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }], arrow: true }]);
  expect(corner.some(piece => piece.name === "journal_line_corner_tr")).toBe(true);
  expect(corner.some(piece => piece.name === "journal_line_px")).toBe(true);
  expect(corner.some(piece => piece.name === "journal_arrow_d")).toBe(true);

  const fork = journalLinePieces([
    { points: [{ x: 0, y: 4 }, { x: 12, y: 4 }], arrow: true },
    { points: [{ x: 6, y: 4 }, { x: 6, y: 12 }], arrow: true },
  ]);
  expect(fork.some(piece => piece.name === "journal_line_t_down")).toBe(true);

  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(createElement("svg", null,
    createElement(JournalNodeArtwork, { state: "locked", icon: "icon.png", selected: true, badges: true }),
    createElement(JournalLines, { paths: [{ points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }], arrow: true }] }),
  )));
  const html = host.innerHTML;
  expect(html).toContain("journal_node_pressed.png");
  expect(html).not.toContain("journal_button_default.png");
  expect(html).toContain("journal_badge_lock.png");
  expect(html).not.toContain("node-ring");
  expect(html).not.toContain("journal_slot.png");
  expect(html).not.toContain("icon_lock.png");
  expect(html).toContain("journal_line_corner_tr.png");
  expect(html).toContain("journal_arrow_d.png");
  expect(html).toContain("journal_line_px.png");
  act(() => root.render(createElement("svg", null,
    createElement(JournalNodeArtwork, { state: "complete", selected: false, badges: true }),
  )));
  expect(host.innerHTML).toContain("journal_badge_done.png");
  expect(host.innerHTML).not.toContain("journal_slot_done.png");
  act(() => root.render(createElement("svg", null,
    createElement(JournalNodeArtwork, { state: "claimable", selected: false, badges: true, hover: true }),
  )));
  expect(host.innerHTML).toContain("journal_badge_claimable.png");
  expect(host.innerHTML).toContain("journal_node_hover.png");
  act(() => root.render(createElement("svg", null,
    createElement(JournalNodeArtwork, { state: "active", selected: false, pressed: true }),
  )));
  expect(host.innerHTML).toContain("journal_node_pressed.png");
  expect(host.innerHTML).not.toContain("journal_badge_lock.png");
  act(() => root.unmount());
});

it("keeps the quest-graph node artwork unchanged", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(createElement(NodeArtwork, {
    skin: "adrift", shape: "circle", state: "active", icon: "icon.png", selected: false,
  })));
  expect(host.innerHTML).toMatchSnapshot();
  act(() => root.unmount());
});

it("sizes journal hits, icons and both ends of an edge independently", () => {
  expect(journalMetrics(16)).toEqual({ frame: 16, hit: 20, icon: 11, inset: 3 });
  expect(journalMetrics(36)).toEqual({ frame: 36, hit: 40, icon: 20, inset: 8 });
  expect(journalMetrics(28)).toEqual({ frame: 28, hit: 32, icon: 16, inset: 6 });
  expect(journalMetrics(56)).toEqual({ frame: 56, hit: 60, icon: 32, inset: 12 });
  const a = { id: "a", x: 20, y: 20, frameSize: 16 };
  const b = { id: "b", x: 80, y: 20, frameSize: 36 };
  const ends = [{ x: 28, y: 20 }, { x: 62, y: 20 }];
  expect(journalAutoPath(a, b, [])).toEqual(ends);
  expect(journalRoute([a, b], a, b)).toEqual(ends);
});

it.each([
  [16, 11, 3],
  [23, 15, 4],
  [24, 16, 4],
  [40, 22, 9],
])("renders the actual %i-unit frame, hit area and integer-pixel icon", (frameSize, pixels, inset) => {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() => root.render(createElement(JournalNodeArtwork, {
    state: "active", selected: true, hover: true, icon: "icon.png", frameSize,
  })));
  const attr = (selector: string, name: string) => host.querySelector(selector)?.getAttribute(name);
  for (const dimension of ["width", "height"]) {
    expect(attr(".journal-node-hit", dimension)).toBe(String(frameSize + 4));
    expect(attr(".journal-node-frame", dimension)).toBe(String(frameSize));
    expect(attr(".journal-node-icon", dimension)).toBe(String(pixels));
  }
  for (const axis of ["x", "y"]) expect(attr(".journal-node-icon", axis)).toBe(String(inset));
  expect(attr(".journal-node-art", "data-journal-button")).toBe("pressed");
  expect(host.querySelector(".node-ring")).toBeNull();
  act(() => root.unmount());
});

it("exports original coordinates and tall pages without fitting to the popup", async () => {
  const sample = loadSampleConfig();
  const chapter = sample.campaigns[0].chapters[0];
  const authored = chapter.pages.find(page => page.id === "layout_demo")!;
  authored.height = 500;
  const nodes = sample.campaigns[0].quests.filter(q => q.chapterId === chapter.id && q.pageId === authored.id);
  const before = structuredClone(nodes);
  const page = (await buildLayouts(sample, undefined, true)).pages.find(p => p.pageId === authored.id)!;
  expect(page.height).toBe(500);
  expect(page.width).toBe(authored.width);
  expect(page.flow?.nodes).toEqual(before);
});
