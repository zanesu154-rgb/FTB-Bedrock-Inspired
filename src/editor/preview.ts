import { resolveProjectText } from "../schema/projectText";
import type { LangPack } from "../schema/lang";
import { ACTIVE, COMPLETE, dependencyState, LOCKED, type EdgeState, type QuestState } from "../export/contract";

export type PreviewMode = "derived" | QuestState | "cooldown";

export function nodeVisual(mode: PreviewMode, deps: readonly string[]): QuestState {
  if (mode === "cooldown") return COMPLETE;
  if (mode !== "derived") return mode;
  return deps.length === 0 ? ACTIVE : LOCKED;
}

export function edgeVisual(mode: PreviewMode, fromDeps: readonly string[], toDeps: readonly string[]): EdgeState {
  return dependencyState(nodeVisual(mode, fromDeps), nodeVisual(mode, toDeps));
}

export function localized(lang: LangPack, locale: keyof LangPack, key: string) {
  return resolveProjectText(lang, locale, key).value || key;
}

export function simulatedNodeVisual(mode: PreviewMode, deps: readonly string[], override?: QuestState | "cooldown" | "hourglass"): QuestState {
  if (override === "cooldown") return COMPLETE;
  if (override === "hourglass") return LOCKED;
  return override ?? nodeVisual(mode, deps);
}

export function formatCooldown(ms: number): string {
  const total = Math.max(1, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const parts: string[] = [];
  if (hours) parts.push(`${hours}h`);
  if (minutes || hours) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(" ");
}
