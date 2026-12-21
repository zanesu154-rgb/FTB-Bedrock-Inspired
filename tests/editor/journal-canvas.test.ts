// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { JournalLines, JournalNodeArtwork } from "../../src/editor/JournalCanvas";
import { journalBadge, journalLinePieces, journalRoute, orthogonalPath } from "../../src/editor/journalLines";
import { NodeArtwork } from "../../src/editor/NodeArtwork";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("draws journal nodes and orthogonal line pieces from the journal sprites", () => {
  expect(orthogonalPath([{ x: 0, y: 0 }, { x: 10, y: 8 }])).toEqual([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }]);
  expect(journalRoute([{ x: 13, y: 0 }, { x: 20, y: 0 }, { x: 27, y: 8 }], { x: 0, y: 0 }, { x: 40, y: 20 }))
    .toEqual([{ x: 9, y: 0 }, { x: 20, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 11 }]);
  expect(journalBadge("complete")).toBe("journal_badge_done");
  expect(journalBadge("claimable")).toBe("journal_badge_claimable");
  expect(journalBadge("locked")).toBeUndefined();
  expect(journalBadge("active")).toBeUndefined();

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
    createElement(JournalNodeArtwork, { state: "locked", icon: "icon.png", selected: true }),
    createElement(JournalLines, { paths: [{ points: [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 8, y: 8 }], arrow: true }] }),
  )));
  const html = host.innerHTML;
  expect(html).toContain("journal_slot.png");
  expect(html).toContain("icon_lock.png");
  expect(html).toContain("node-ring");
  expect(html).not.toContain("journal_node");
  expect(html).toContain("journal_line_corner_tr.png");
  expect(html).toContain("journal_arrow_d.png");
  expect(html).toContain("journal_line_px.png");
  act(() => root.render(createElement("svg", null,
    createElement(JournalNodeArtwork, { state: "complete", selected: false }),
  )));
  expect(host.innerHTML).toContain("journal_slot_done.png");
  expect(host.innerHTML).toContain("journal_badge_done.png");
  act(() => root.render(createElement("svg", null,
    createElement(JournalNodeArtwork, { state: "claimable", selected: false }),
  )));
  expect(host.innerHTML).toContain("journal_badge_claimable.png");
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
