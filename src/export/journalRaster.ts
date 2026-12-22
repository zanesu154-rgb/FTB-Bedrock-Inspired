import { decode } from "fast-png";
import { journalLinePieces, journalPathRouter } from "../editor/journalLines";
import { visibleEdges } from "../schema/edges";
import type { Page, Quest } from "../schema/quest";
import { journalRoot } from "../skin/journalAssets";
import { encodePNG } from "./png";

/** Composite the editor's 1×1 strokes and 5×5 sprites at native page resolution. */
export async function journalRaster(page: Page, nodes: Quest[], read: (path: string) => Promise<Uint8Array>) {
  const { width, height } = page;
  const edges = visibleEdges(page.edges ?? nodes.flatMap(q => q.deps.map(from => ({ from, to: q.id }))), nodes);
  const route = journalPathRouter(nodes);
  const pieces = journalLinePieces(edges.map(edge => ({ points: route(edge, edges), arrow: !edge.decorative })));
  const sprites = new Map(await Promise.all([...new Set(pieces.map(piece => piece.name))].map(async name =>
    [name, decode(await read(journalRoot + name + ".png"))] as const)));
  const pixels = new Uint8Array(width * height * 4);
  for (const piece of pieces) {
    const sprite = sprites.get(piece.name)!;
    for (let y = Math.max(0, piece.y); y < Math.min(height, piece.y + piece.height); y++) {
      for (let x = Math.max(0, piece.x); x < Math.min(width, piece.x + piece.width); x++) {
        // The source sprites are RGBA with binary alpha; transparent pixels preserve the previous stroke.
        const i = piece.kind === "line" ? 0 : ((y - piece.y) * sprite.width + x - piece.x) * 4;
        if (sprite.data[i + 3]) pixels.set(sprite.data.subarray(i, i + 4), (y * width + x) * 4);
      }
    }
  }
  return encodePNG(pixels, width, height, 3);
}
