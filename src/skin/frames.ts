import { FRAME_PREFIX, type QuestState } from "../export/contract";
import { shapes, type Shape } from "../schema/quest";

export type SkinId = "prototype" | "adrift";

export function resolveFrame(skin: SkinId, shape: Shape, state: QuestState): string | undefined {
  if (!shapes.includes(shape)) return undefined;
  const phase = state === "claimable" ? "active" : state;
  if (shape === "normal" || shape === "milestone") {
    return `template/Quests_RP/textures/tzgq/${FRAME_PREFIX}${shape}_${phase}.png`;
  }
  // Both skins use the stock frames for the four standard shapes.
  const fileState = phase === "active" ? "uncomplete" : phase;
  const source = skin === "prototype" ? "adrift" : skin;
  if (source === "adrift") return `skin/quests/background_${fileState}_${shape}.png`;
}
