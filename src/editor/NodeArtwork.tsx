import { useId } from "react";
import type { QuestState } from "../export/contract";
import type { Shape } from "../schema/quest";
import { resolveFrame, resolvePanelTexture, visualFrameShape, type SkinId } from "../skin/frames";
import { publicUrl } from "../publicUrl";
import { NODE_HALF, NODE_SIZE } from "./geometry";

const LARGE_STAR = "17,1 21.9,11.3 33.2,12.7 24.9,20.6 27.1,32 17,26.4 6.9,32 9.1,20.6 0.8,12.7 12.1,11.3";
const SMALL_STAR = "17,5 20.7,12.8 29.2,13.7 23,19.7 24.6,28.2 17,24 9.4,28.2 11,19.7 4.8,13.7 13.3,12.8";

export function NodeArtwork({ skin, shape, state, icon, selected }: {
  skin: SkinId;
  shape: Shape;
  state: QuestState;
  icon?: string | null;
  selected: boolean;
}) {
  const id = useId();
  const visualShape = visualFrameShape(skin, shape);
  const source = resolveFrame(skin, shape, state);
  const frame = source && publicUrl(source);
  const badge = state === "claimable" || state === "complete" ? publicUrl(resolvePanelTexture(state)) : null;
  return <svg className="node-artwork" width={NODE_SIZE} height={NODE_SIZE}
    viewBox={`0 0 ${NODE_SIZE} ${NODE_SIZE}`} aria-hidden="true">
    {frame && <>
      <defs><mask id={id} maskContentUnits="userSpaceOnUse" style={{ maskType: "alpha" }}>
        <image href={frame} width={NODE_SIZE} height={NODE_SIZE} />
      </mask></defs>
      <image className="node-frame" href={frame} width={NODE_SIZE} height={NODE_SIZE} />
      <image className="node-hover" href={publicUrl(resolvePanelTexture("hover"))} mask={`url(#${id})`}
        width={NODE_SIZE} height={NODE_SIZE} preserveAspectRatio="none" />
    </>}
    {icon && <image className="node-icon" href={icon} x={7} y={7} width={20} height={20} />}
    {badge && <image className="node-badge" href={badge} x={24} width={10} height={10} />}
    {selected && <g className="node-ring" fill="none" stroke="white" strokeWidth="1" strokeLinejoin="round">
      {visualShape === "circle" ? <circle cx={NODE_HALF} cy={NODE_HALF} r={NODE_HALF - 0.5} />
        : visualShape === "square" ? <rect x={0.5} y={0.5} width={NODE_SIZE - 1} height={NODE_SIZE - 1} />
        : visualShape === "normal" ? <rect x={6.5} y={6.5} width={21} height={21} />
        : <polygon points={visualShape === "milestone" ? SMALL_STAR : LARGE_STAR} />}
    </g>}
  </svg>;
}
