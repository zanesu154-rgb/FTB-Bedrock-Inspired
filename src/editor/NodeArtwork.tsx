import { useAnimatedEntityIcon } from "./entityArtMotion";
import type { QuestState } from "../export/contract";
import type { Shape } from "../schema/quest";
import { resolveFrame, resolveNodeHover, resolvePanelTexture, visualFrameShape, type SkinId } from "../skin/frames";
import { publicUrl } from "../publicUrl";
import { NODE_HALF, NODE_SIZE } from "./geometry";

export function NodeArtwork({ skin, shape, state, icon, entityId, selected, overflow, showLock = false }: {
  skin: SkinId;
  shape: Shape;
  state: QuestState;
  icon?: string | null;
  entityId?: string;
  selected: boolean;
  overflow?: boolean;
  showLock?: boolean;
}) {
  const image = useAnimatedEntityIcon(icon, entityId);
  const visualShape = visualFrameShape(skin, shape);
  const source = resolveFrame(skin, shape, state);
  const frame = source && publicUrl(source);
  const badge = state === "claimable" || state === "complete" ? publicUrl(resolvePanelTexture(state)) : null;
  return <svg className="node-artwork" width={NODE_SIZE} height={NODE_SIZE}
    viewBox={`0 0 ${NODE_SIZE} ${NODE_SIZE}`} aria-hidden="true">
    {frame && <>
      <image className="node-frame" href={frame} width={NODE_SIZE} height={NODE_SIZE} />
      <image className="node-hover" href={publicUrl(resolveNodeHover(skin, shape))}
        width={NODE_SIZE} height={NODE_SIZE} preserveAspectRatio="none" />
    </>}
    {image && <image className="node-icon" href={image} x={7} y={7} width={20} height={20} />}
    {showLock && state === "locked" && <>
      <g className="node-locked-shade" fill="#000000" fillOpacity={0.4}>
        {visualShape === "circle" ? <circle cx={NODE_HALF} cy={NODE_HALF} r={NODE_HALF} />
          : visualShape === "square" ? <rect width={NODE_SIZE} height={NODE_SIZE} />
          : <polygon points={`${NODE_HALF},0 ${NODE_SIZE},${NODE_HALF} ${NODE_HALF},${NODE_SIZE} 0,${NODE_HALF}`} />}
      </g>
      <image className="node-locked-icon" href={publicUrl("template/Quests_RP/textures/tzgq/icon_lock.png")} x={22} y={23} width={12} height={11} />
    </>}
    {badge && <image className="node-badge" href={badge} x={24} width={10} height={10} />}
    {(selected || overflow) && <g className="node-ring" fill="none" stroke={overflow ? "var(--game-overflow)" : "var(--game-text)"} strokeWidth={overflow ? 2 : 1} strokeLinejoin="round">
      {visualShape === "circle" ? <circle cx={NODE_HALF} cy={NODE_HALF} r={NODE_HALF - 0.5} />
        : visualShape === "square" ? <rect x={0.5} y={0.5} width={NODE_SIZE - 1} height={NODE_SIZE - 1} />
        : <polygon points="17,0.5 33.5,17 17,33.5 0.5,17" />}
    </g>}
  </svg>;
}
