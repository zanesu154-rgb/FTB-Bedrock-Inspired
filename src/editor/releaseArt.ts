import { useEffect, useSyncExternalStore } from "react";
import { publicUrl } from "../publicUrl";

export type ReleaseArt = { blocks: ReadonlySet<string>; items: ReadonlySet<string> };
let art: ReleaseArt | undefined;
let pending: Promise<void> | undefined;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const snapshot = () => art;

export function useReleaseArt() {
  useEffect(() => {
    pending ??= fetch(publicUrl("editor-art/index.json")).then(async response => {
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data.blocks) || !Array.isArray(data.items)) return;
      art = { blocks: new Set(data.blocks), items: new Set(data.items) };
      for (const listener of listeners) listener();
    }).catch(() => { /* The bundled art remains usable offline. */ });
  }, []);
  return useSyncExternalStore(subscribe, snapshot, () => undefined);
}

export function releaseIcon(art: ReleaseArt | undefined, id: string, itemOnly = false) {
  if (!art || !id.startsWith("minecraft:")) return;
  const name = id.slice("minecraft:".length);
  if (!/^[a-z0-9_]+$/.test(name)) return;
  const folder = !itemOnly && art.blocks.has(name) ? "blocks" : art.items.has(name) ? "items" : undefined;
  return folder ? publicUrl(`editor-art/${folder}/${name}.png`) : undefined;
}
