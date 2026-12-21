import { publicUrl } from "../publicUrl";
import type { QuestState } from "../export/contract";
import { uiText } from "../ui/siteLanguage";
import { JOURNAL_FLOW } from "../export/journal";
import { journalBadge, journalLinePieces, JOURNAL_HIT_SIZE, JOURNAL_NODE_SIZE, type JournalLinePiece } from "./journalLines";
import type { Point } from "./geometry";
import "./journalCanvas.css";

const root = "template/Quests_RP/textures/tzgq/journal/";
const inset = (JOURNAL_HIT_SIZE - JOURNAL_NODE_SIZE) / 2;

export function journalArt(name: string) {
  return publicUrl(root + name + ".png");
}

export function JournalCanvasBackground({ x, y }: { x: number; y: number }) {
  const href = journalArt("journal_canvas");
  const { width, height, inner } = JOURNAL_FLOW;
  return <foreignObject className="journal-canvas-bg" x={x} y={y} width={width} height={height} pointerEvents="none" data-journal-canvas="">
    <div className="journal-canvas-fill" style={{ width, height, borderImageSource: `url("${href}")` }}>
      <i className="journal-canvas-mask" data-journal-inner-mask="" style={{
        clipPath: `polygon(evenodd, 0 0, ${width}px 0, ${width}px ${height}px, 0 ${height}px, 0 0, ${inner.x}px ${inner.y}px, ${inner.x}px ${inner.y + inner.height}px, ${inner.x + inner.width}px ${inner.y + inner.height}px, ${inner.x + inner.width}px ${inner.y}px, ${inner.x}px ${inner.y}px)`,
      }} />
    </div>
  </foreignObject>;
}

export function JournalCanvasHeader({ x, y, width, onClose }: { x: number; y: number; width: number; onClose: () => void }) {
  const dotsWidth = Math.max(0, width - 4 - 13 - 7 - 11);
  return <foreignObject className="journal-canvas-header" x={x} y={y} width={width} height={20} pointerEvents="none" data-journal-header="">
    <div className="journal-canvas-header-inner" style={{ width, height: 20 }}>
      <span className="journal-canvas-title">{uiText("ui.journal.flowchart")}</span>
      <span className="journal-canvas-dots" style={{ width: dotsWidth, backgroundImage: `url("${journalArt("journal_dots")}")` }} />
      <button type="button" className="journal-canvas-close" aria-label={uiText("ui.close")}
        style={{
          left: width - 4 - 13,
          ["--journal-close" as string]: `url("${journalArt("journal_close_default")}")`,
          ["--journal-close-hover" as string]: `url("${journalArt("journal_close_hover")}")`,
          ["--journal-close-pressed" as string]: `url("${journalArt("journal_close_pressed")}")`,
        }}
        onPointerDown={event => event.stopPropagation()}
        onClick={event => { event.stopPropagation(); onClose(); }} />
    </div>
  </foreignObject>;
}

export function JournalNodeArtwork({ state, icon, selected, overflow, badges = false, hover = false, pressed = false }: {
  state: QuestState; icon?: string | null; selected: boolean; overflow?: boolean; badges?: boolean; hover?: boolean; pressed?: boolean;
}) {
  const badge = badges ? journalBadge(state) : undefined;
  const button = pressed ? "journal_node_pressed" : hover ? "journal_node_hover" : "journal_node_default";
  return <svg className="journal-node-art" width={JOURNAL_HIT_SIZE} height={JOURNAL_HIT_SIZE}
    viewBox={`0 0 ${JOURNAL_HIT_SIZE} ${JOURNAL_HIT_SIZE}`} aria-hidden="true" overflow="visible"
    data-journal-node="button" data-journal-button={pressed ? "pressed" : hover ? "hover" : "default"}>
    <rect className="journal-node-hit" width={JOURNAL_HIT_SIZE} height={JOURNAL_HIT_SIZE} fill="transparent" />
    <g transform={`translate(${inset} ${inset})`}>
      <foreignObject className="journal-node-frame" width={JOURNAL_NODE_SIZE} height={JOURNAL_NODE_SIZE} pointerEvents="none">
        <div className="journal-node-button" style={{ borderImageSource: `url("${journalArt(button)}")` }} />
      </foreignObject>
      {icon && <image className="journal-node-icon" href={icon} x={6} y={6} width={16} height={16} />}
      {badge && <image className="journal-node-badge" data-journal-badge={state} href={journalArt(badge)}
        x={21} y={-2} width={7} height={badge === "journal_badge_lock" ? 8 : 7} />}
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
