import type { LangPack } from "../schema/lang";
import { ACTIVE, dependencyState, LOCKED, type EdgeState, type QuestState } from "../export/contract";

export type PreviewMode = "derived" | QuestState;

export function nodeVisual(mode: PreviewMode, deps: readonly string[]): QuestState {
  if (mode !== "derived") return mode;
  return deps.length === 0 ? ACTIVE : LOCKED;
}

export function edgeVisual(mode: PreviewMode, fromDeps: readonly string[], toDeps: readonly string[]): EdgeState {
  return dependencyState(nodeVisual(mode, fromDeps), nodeVisual(mode, toDeps));
}

export function localized(lang: LangPack, locale: keyof LangPack, key: string) {
  return lang[locale][key] || lang.en_US[key] || key;
}

export function simulatedNodeVisual(mode: PreviewMode, deps: readonly string[], override?: QuestState): QuestState {
  return override ?? nodeVisual(mode, deps);
}
