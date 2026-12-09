import { useAnimatedEntityIcon, useAnimatedIconSequence } from "./entityArtMotion";
import { useEditor } from "../store/editorStore";
import type { QuestState } from "../export/contract";
import type { QuestVisibility, Shape } from "../schema/quest";
import { resolveFrame, resolveNodeHover, resolvePanelTexture, visualFrameShape, type SkinId } from "../skin/frames";
import { publicUrl } from "../publicUrl";
import { NODE_HALF, NODE_SIZE } from "./geometry";

export function NodeArtwork({ skin, shape, state, icon, entityId, sequence, selected, overflow, showLock = false, optional = false, visibility, showVisibilityBadge = false, exported = false }: {
  skin: SkinId;
  shape: Shape;
  state: QuestState;
  icon?: string | null;
  entityId?: string;
  /** Any-of carousel frames; when given they replace the static or entity icon. */
  sequence?: readonly string[];
  selected: boolean;
  overflow?: boolean;
  showLock?: boolean;
  optional?: boolean;
  visibility?: QuestVisibility;
  showVisibilityBadge?: boolean;
  /** The exported page layer already draws this node: keep only the hit area and editor overlays. */
  exported?: boolean;
}) {
  const animate = useEditor(state => state.animateIconSequences);
  const entityImage = useAnimatedEntityIcon(icon, entityId);
  const carousel = useAnimatedIconSequence(sequence ?? [], animate);
  const image = sequence && sequence.length > 1 ? carousel : entityImage;
  const visualShape = visualFrameShape(skin, shape);
  const source = resolveFrame(skin, shape, state);
  const frame = source && publicUrl(source);
  const badge = state === "claimable" || state === "complete" ? publicUrl(resolvePanelTexture(state)) : null;
  const ringShape = visualShape === "circle" ? <circle cx={NODE_HALF} cy={NODE_HALF} r={NODE_HALF - 0.5} />
    : visualShape === "square" ? <rect x={0.5} y={0.5} width={NODE_SIZE - 1} height={NODE_SIZE - 1} />
    : <polygon points="17,0.5 33.5,17 17,33.5 0.5,17" />;
  return <svg className="node-artwork" width={NODE_SIZE} height={NODE_SIZE}
    viewBox={`0 0 ${NODE_SIZE} ${NODE_SIZE}`} aria-hidden="true">
    {exported && <rect className="node-hit" width={NODE_SIZE} height={NODE_SIZE} fill="transparent" />}
    {frame && <>
      <image className="node-frame" href={frame} width={NODE_SIZE} height={NODE_SIZE} opacity={exported ? 0 : undefined} />
      <image className="node-hover" href={publicUrl(resolveNodeHover(skin, shape))}
        width={NODE_SIZE} height={NODE_SIZE} preserveAspectRatio="none" />
    </>}
    {image && <image className="node-icon" href={image} x={7} y={7} width={20} height={20} opacity={exported ? 0 : undefined} />}
    {!exported && showLock && state === "locked" && <>
      <g className="node-locked-shade" fill="#000000" fillOpacity={0.4}>
        {visualShape === "circle" ? <circle cx={NODE_HALF} cy={NODE_HALF} r={NODE_HALF} />
          : visualShape === "square" ? <rect width={NODE_SIZE} height={NODE_SIZE} />
          : <polygon points={`${NODE_HALF},0 ${NODE_SIZE},${NODE_HALF} ${NODE_HALF},${NODE_SIZE} 0,${NODE_HALF}`} />}
      </g>
      <image className="node-locked-icon" href={publicUrl("template/Quests_RP/textures/tzgq/icon_lock.png")} x={22} y={23} width={12} height={11} />
    </>}
    {!exported && badge && <image className="node-badge" href={badge} x={24} width={10} height={10} />}
    {optional && <g className="node-optional-ring" fill="none" stroke="var(--game-text)" strokeOpacity={0.75} strokeWidth={1.2} strokeDasharray="3 2" strokeLinejoin="round">
      {ringShape}
    </g>}
    {showVisibilityBadge && (visibility === "secret" || visibility === "hidden") && (
      <g className="node-visibility-badge" data-visibility-badge={visibility} transform="translate(1 1)">
        <circle cx={4.5} cy={4.5} r={4.5} fill="#000000" fillOpacity={0.75} />
        <path d="M1.2 4.5C2.1 2.9 3.2 2.3 4.5 2.3S6.9 2.9 7.8 4.5C6.9 6.1 5.8 6.7 4.5 6.7S2.1 6.1 1.2 4.5Z"
          fill="none" stroke="#ffffff" strokeWidth={0.9} />
        <circle cx={4.5} cy={4.5} r={1.1} fill={visibility === "secret" ? "#ffd54f" : "#ffffff"} />
        {visibility === "hidden" && <line x1={1.8} y1={7.2} x2={7.2} y2={1.8} stroke="#ff6b6b" strokeWidth={1.1} />}
      </g>
    )}
    {(selected || overflow) && <g className="node-ring" fill="none" stroke={overflow ? "var(--game-overflow)" : "var(--game-text)"} strokeWidth={overflow ? 2 : 1} strokeLinejoin="round">
      {ringShape}
    </g>}
  </svg>;
}
