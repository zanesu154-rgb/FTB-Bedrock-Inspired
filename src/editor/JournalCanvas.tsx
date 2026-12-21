import { publicUrl } from "../publicUrl";
import type { QuestState } from "../export/contract";
import { journalBadge, journalLinePieces, JOURNAL_NODE_SIZE, type JournalLinePiece } from "./journalLines";
import type { Point } from "./geometry";
import "./journalCanvas.css";

const root = "template/Quests_RP/textures/tzgq/journal/";

export function journalArt(name: string) {
  return publicUrl(root + name + ".png");
}

export function JournalCanvasBackground({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const href = journalArt("journal_canvas");
  return <foreignObject className="journal-canvas-bg" x={x} y={y} width={width} height={height} pointerEvents="none" data-journal-canvas="">
    <div className="journal-canvas-fill" style={{ width, height, borderImageSource: `url("${href}")` }} />
  </foreignObject>;
}

export function JournalNodeArtwork({ state, icon, selected }: { state: QuestState; icon?: string | null; selected: boolean }) {
  const badge = journalBadge(state);
  return <svg className="journal-node-art" width={JOURNAL_NODE_SIZE} height={JOURNAL_NODE_SIZE}
    viewBox={`0 0 ${JOURNAL_NODE_SIZE} ${JOURNAL_NODE_SIZE}`} aria-hidden="true" data-journal-node={selected ? "selected" : "node"}>
    <image className="journal-node-frame" href={journalArt(selected ? "journal_node_selected" : "journal_node")}
      width={JOURNAL_NODE_SIZE} height={JOURNAL_NODE_SIZE} />
    {icon && <image className="journal-node-icon" href={icon} x={5} y={5} width={16} height={16} />}
    {badge && <image className="journal-node-badge" data-journal-badge={state} href={journalArt(badge)} x={19} y={0} width={7} height={7} />}
  </svg>;
}

export function JournalLines({ paths }: { paths: readonly { points: readonly Point[]; arrow?: boolean }[] }) {
  const pieces = journalLinePieces(paths);
  return <g className="journal-lines" pointerEvents="none" data-journal-lines="">
    {pieces.map((piece, index) => <JournalPiece key={index} piece={piece} />)}
  </g>;
}

function JournalPiece({ piece }: { piece: JournalLinePiece }) {
  return <image data-journal-line={piece.name} href={journalArt(piece.name)} x={piece.x} y={piece.y}
    width={piece.width} height={piece.height} preserveAspectRatio="none" />;
}
