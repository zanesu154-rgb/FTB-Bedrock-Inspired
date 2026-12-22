import { publicUrl } from "../publicUrl";
import type { QuestState } from "../export/contract";
import { uiText } from "../ui/siteLanguage";
import { JOURNAL_FLOW } from "../export/journal";
import { journalMetrics, journalBadge, journalLinePieces, JOURNAL_HIT_PADDING, type JournalLinePiece } from "./journalLines";
import { useCarouselIcon } from "./entityArtMotion";
import { McText } from "./mcText";
import type { Point } from "./geometry";
import type { ReactNode } from "react";
import "./journalCanvas.css";

const root = "template/Quests_RP/textures/tzgq/journal/";

export function journalArt(name: string) {
  return publicUrl(root + name + ".png");
}

export function JournalFlowShell({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const { width, height, inner } = JOURNAL_FLOW;
  const dotsWidth = Math.max(0, width - 4 - 13 - 7 - 11);
  return <div className="journal-flow-shell" data-journal-flow-shell="" style={{ width, height }}>
    <div className="journal-canvas-fill" style={{ width, height, borderImageSource: `url("${journalArt("journal_sheet")}")` }} />
    <div className="journal-canvas-header-inner" data-journal-header="" style={{ width, height: 20 }}>
      <span className="journal-canvas-title"><McText text={title} /></span>
      <span className="journal-canvas-dots" style={{ width: dotsWidth, backgroundImage: `url("${journalArt("journal_dots")}")` }} />
      <button type="button" className="journal-canvas-close" aria-label={uiText("ui.close")}
        style={{
          left: width - 4 - 13,
          ["--journal-close" as string]: `url("${journalArt("journal_close_default")}")`,
          ["--journal-close-hover" as string]: `url("${journalArt("journal_close_hover")}")`,
          ["--journal-close-pressed" as string]: `url("${journalArt("journal_close_pressed")}")`,
        }}
        onClick={onClose} />
    </div>
    <div className="journal-flow-viewport" data-journal-flow-viewport="" style={{ left: inner.x, top: inner.y, width: inner.width, height: inner.height }}>
      {children}
    </div>
  </div>;
}

export function JournalNodeArtwork({ frameSize, state, icon, entityId, sequence, selected, overflow, badges = false, hover = false, pressed = false }: {
  frameSize?: number; state: QuestState; icon?: string | null; entityId?: string; sequence?: readonly string[]; selected: boolean; overflow?: boolean; badges?: boolean; hover?: boolean; pressed?: boolean;
}) {
  const { frame, hit, icon: pixels, inset: iconInset } = journalMetrics(frameSize);
  const image = useCarouselIcon(icon, entityId, sequence);
  pressed ||= selected;
  const badge = badges ? journalBadge(state) : undefined;
  const button = pressed ? "journal_node_pressed" : hover ? "journal_node_hover" : "journal_node_default";
  return <svg className="journal-node-art" width={hit} height={hit}
    viewBox={`0 0 ${hit} ${hit}`} aria-hidden="true" overflow="visible"
    data-journal-node="button" data-journal-button={pressed ? "pressed" : hover ? "hover" : "default"}>
    <rect className="journal-node-hit" width={hit} height={hit} fill="transparent" />
    <g transform={`translate(${JOURNAL_HIT_PADDING} ${JOURNAL_HIT_PADDING})`}>
      <foreignObject className="journal-node-frame" width={frame} height={frame} pointerEvents="none">
        <div className="journal-node-button" style={{ borderImageSource: `url("${journalArt(button)}")` }} />
      </foreignObject>
      {image && <image className="journal-node-icon" href={image} x={iconInset} y={iconInset} width={pixels} height={pixels} />}
      {badge && <image className="journal-node-badge" data-journal-badge={state} href={journalArt(badge)}
        x={frame - 7} y={-2} width={7} height={badge === "journal_badge_lock" ? 8 : 7} />}
      {overflow && <rect className="node-ring" x={0.5} y={0.5} width={frame - 1} height={frame - 1}
        fill="none" stroke="var(--game-overflow)" strokeWidth={2} />}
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
