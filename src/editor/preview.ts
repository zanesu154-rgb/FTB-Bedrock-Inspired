import { ACTIVE, dependencyState, LOCKED, type EdgeState, type QuestState } from "../export/contract";

export type PreviewMode = "derived" | QuestState;

export function nodeVisual(mode: PreviewMode, deps: readonly string[]): QuestState {
  if (mode !== "derived") return mode;
  return deps.length === 0 ? ACTIVE : LOCKED;
}

export function edgeVisual(mode: PreviewMode, fromDeps: readonly string[], toDeps: readonly string[]): EdgeState {
  return dependencyState(nodeVisual(mode, fromDeps), nodeVisual(mode, toDeps));
}
