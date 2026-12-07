import { describe, expect, it } from "vitest";
import { anchorOffset, arrangePoints, canPlace, chainPoints, pastePoints, pointsInMarquee, snapToAxes } from "../../src/editor/editGeometry";
import { edgePolyline } from "../../src/editor/edgeGeometry";
import { pagePlacement } from "../../src/export/layout";
import { loadSampleConfig } from "../../src/schema/sample";

describe("package and editing geometry", () => {
  it("uses the same top-left and centre anchor formula without changing starter placements", () => {
    const { campaigns: [campaign] } = loadSampleConfig();
    const [chapter] = campaign.chapters;
    const { screen, placed } = pagePlacement(campaign.chapters, chapter, chapter.pages[0], campaign.quests);
    expect(screen).toMatchObject({ width: 252, height: 198, footerY: 173 });
    const ready = placed.find(({ id }) => id === "ready")!;
    expect(anchorOffset({ x: 0, y: 0, ...screen }, ready.size, ready.offset)).toEqual({ x: 105, y: 66 });
    expect(anchorOffset({ x: 0, y: 0, ...screen }, [16, 16], [0, 0], [.5, .5], [.5, .5])).toEqual({ x: 118, y: 91 });
  });

  it("joins node boundaries on both axes and retains explicit waypoints", () => {
    const rounded = (...args: Parameters<typeof edgePolyline>) => edgePolyline(...args).map(({ x, y }) => ({ x: Math.round(x), y: Math.round(y) }));
    const quests = [{ id: "a", x: 48, y: 48, shape: "circle" }, { id: "b", x: 88, y: 48, shape: "circle" }, { id: "c", x: 48, y: 8, shape: "circle" }] as const;
    expect(rounded(quests, { from: "a", to: "b" })).toEqual([{ x: 61, y: 48 }, { x: 75, y: 48 }]);
    expect(rounded(quests, { from: "a", to: "c" })).toEqual([{ x: 48, y: 35 }, { x: 48, y: 21 }]);
    expect(rounded(quests, { from: "a", to: "b", waypoints: [{ x: 48, y: 70 }, { x: 88, y: 70 }] }))
      .toEqual([{ x: 48, y: 61 }, { x: 48, y: 70 }, { x: 88, y: 70 }, { x: 88, y: 61 }]);
    expect(rounded([{ ...quests[0], shape: "normal" }, quests[1]], { from: "a", to: "b" })[0]).toEqual({ x: 61, y: 48 });
    const diamonds = [{ ...quests[0], shape: "diamond" }, { ...quests[1], x: 78, y: 69, shape: "diamond" }];
    expect(rounded(diamonds, { from: "a", to: "b" })).toEqual([{ x: 55, y: 53 }, { x: 71, y: 64 }]);
    expect(snapToAxes({ x: 49, y: 44 }, quests)).toEqual({ x: 48, y: 44 });
  });

  it("makes chains, box selects in either direction, aligns, distributes and pastes safely", () => {
    const row = chainPoints({ x: 24, y: 40 }, 3, "x", false);
    expect(row).toEqual([{ x: 24, y: 40 }, { x: 64, y: 40 }, { x: 104, y: 40 }]);
    expect(chainPoints(row[0], 1, "y", true)).toEqual([{ x: 24, y: 80 }]);
    expect(pointsInMarquee(row, { x: 74, y: 50 }, { x: 2, y: 13 })).toEqual(row.slice(0, 2));
    const page = { width: 140, height: 120 };
    expect(canPlace(row, [], page)).toBe(true);
    expect(canPlace(row, [row[0]], page)).toBe(false);
    expect(arrangePoints([{ x: 0, y: 4 }, { x: 25, y: 7 }, { x: 100, y: 9 }], "x", true).map(({ x }) => x))
      .toEqual([0, 50, 100]);
    expect(arrangePoints([{ x: 1, y: 1 }, { x: 3, y: 5 }], "y", false).map(({ y }) => y)).toEqual([1, 1]);
    expect(pastePoints(row, row, page)).toEqual([{ x: 17, y: 85 }, { x: 57, y: 85 }, { x: 97, y: 85 }]);
    expect(pastePoints(row, [], { width: 30, height: 30 })).toBeUndefined();
  });
});
