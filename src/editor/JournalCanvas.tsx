import { publicUrl } from "../publicUrl";
import type { QuestState } from "../export/contract";
import { journalBadge, journalLinePieces, JOURNAL_HIT_SIZE, JOURNAL_NODE_SIZE, type JournalLinePiece } from "./journalLines";
import type { Point } from "./geometry";
import "./journalCanvas.css";

const root = "template/Quests_RP/textures/tzgq/journal/";
const inset = (JOURNAL_HIT_SIZE - JOURNAL_NODE_SIZE) / 2;

export function journalArt(name: string) {
  return publicUrl(root + name + ".png");
}

export function JournalCanvasBackground({ x, y, width, height }: { x: number; y: number; width: number; height: number }) {
  const href = journalArt("journal_canvas");
  return <foreignObject className="journal-canvas-bg" x={x} y={y} width={width} height={height} pointerEvents="none" data-journal-canvas="">
    <div className="journal-canvas-fill" style={{ width, height, borderImageSource: `url("${href}")` }} />
  </foreignObject>;
}

export function JournalNodeArtwork({ state, icon, selected, overflow, badges = false }: {
  state: QuestState; icon?: string | null; selected: boolean; overflow?: boolean; badges?: boolean;
}) {
  const badge = badges ? journalBadge(state) : undefined;
  const done = badges && state === "complete";
  return <svg className="journal-node-art" width={JOURNAL_HIT_SIZE} height={JOURNAL_HIT_SIZE}
    viewBox={`0 0 ${JOURNAL_HIT_SIZE} ${JOURNAL_HIT_SIZE}`} aria-hidden="true" overflow="visible"
    data-journal-node={done ? "done" : "slot"}>
    <rect className="journal-node-hit" width={JOURNAL_HIT_SIZE} height={JOURNAL_HIT_SIZE} fill="transparent" />
    <g transform={`translate(${inset} ${inset})`}>
      <image className="journal-node-frame" href={journalArt(done ? "journal_slot_done" : "journal_slot")}
        width={JOURNAL_NODE_SIZE} height={JOURNAL_NODE_SIZE} />
      {icon && <image className="journal-node-icon" href={icon} x={2} y={2} width={14} height={14} />}
      {badge && <image className="journal-node-badge" data-journal-badge={state} href={journalArt(badge)} x={12} y={12} width={7} height={7} />}
      {badges && state === "locked" && <image className="journal-node-lock" data-journal-badge="locked"
        href={publicUrl("template/Quests_RP/textures/tzgq/icon_lock.png")}
        x={JOURNAL_NODE_SIZE - 9 + 2} y={-2} width={9} height={8} />}
      {(selected || overflow) && <rect className="node-ring" x={0.5} y={0.5} width={JOURNAL_NODE_SIZE - 1} height={JOURNAL_NODE_SIZE - 1}
        fill="none" stroke={overflow ? "var(--game-overflow)" : "var(--game-text)"} strokeWidth={overflow ? 2 : 1} />}
    </g>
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
