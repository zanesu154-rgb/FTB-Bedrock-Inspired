import type { QuestConfig } from "../schema/quest";
import { isReleasePng, usedVanillaIcons } from "../export/releaseIcons";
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

async function loadReleaseArt() {
  pending ??= fetch(publicUrl("editor-art/index.json")).then(async response => {
      if (!response.ok) return;
      const data = await response.json();
      if (!Array.isArray(data.blocks) || !Array.isArray(data.items)) return;
      art = { blocks: new Set(data.blocks), items: new Set(data.items) };
      for (const listener of listeners) listener();
    }).catch(() => { /* The bundled art remains usable offline. */ });
  await pending;
  return art;
}

export function useReleaseArt() {
  useEffect(() => { void loadReleaseArt(); }, []);
  return useSyncExternalStore(subscribe, snapshot, () => undefined);
}

export function releaseIcon(art: ReleaseArt | undefined, id: string, itemOnly = false) {
  if (!art || !id.startsWith("minecraft:")) return;
  const name = id.slice("minecraft:".length);
  if (!/^[a-z0-9_]+$/.test(name)) return;
  const folder = !itemOnly && art.blocks.has(name) ? "blocks" : art.items.has(name) ? "items" : undefined;
  return folder ? publicUrl(`editor-art/${folder}/${name}.png`) : undefined;
}

export async function loadPackReleaseIcons(config: QuestConfig) {
  const index = await loadReleaseArt();
  const icons = new Map<string, Uint8Array>();
  let unavailable = !index;
  const ids = [...usedVanillaIcons(config)];
  // Keep large projects from opening a request per icon at the same time.
  for (let offset = 0; index && offset < ids.length; offset += 16) {
    await Promise.all(ids.slice(offset, offset + 16).map(async id => {
      const url = releaseIcon(index, id);
      if (!url) return;
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(String(response.status));
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (!isReleasePng(bytes)) throw new Error("Invalid icon");
        icons.set(id, bytes);
      } catch {
        unavailable = true;
      }
    }));
  }
  return { icons, unavailable, bytes: [...icons.values()].reduce((total, bytes) => total + bytes.byteLength, 0) };
}
