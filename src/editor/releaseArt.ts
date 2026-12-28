import variants from "./entityArtVariants.json";
import itemVariants from "./itemArtVariants.json";
import entityItemIconsJson from "./entityItemIcons.json";
import type { OfficialCatalog } from "./officialCatalog";
import entityAliases from "./entityArtAliases.json";
import { releaseIdFor } from "../skin/vanilla-icons";
import { editorIconUrl, shownIcon } from "../skin/itemArt";
import type { Condition, Quest, QuestConfig } from "../schema/quest";
import { bountyArtConfig } from "../schema/bounty";
import { carouselMembers, questCarousel } from "../schema/anyOf";
import { shownCells } from "../schema/recipe";
import { conditionIconItem } from "../schema/conditionArt";
import { bundleIcons, carouselReleaseIds, isReleasePng, nodeReleaseKey, usedVanillaIcons } from "../export/releaseIcons";
import { useEffect, useState, useSyncExternalStore } from "react";
import { publicUrl } from "../publicUrl";
import { isPng } from "../skin/uploads";

export type ArtSource = "release" | "official-render" | "official-flat" | "spawn-egg";
export type ReleaseArt = { texturePaths?: Readonly<Record<string, string>>; blocks: ReadonlySet<string>; items: ReadonlySet<string>; entities?: ReadonlySet<string>; entityAliases?: Record<string, string>; sources?: Record<string, ArtSource>; catalog?: OfficialCatalog };
const INDEX_TIMEOUT_MS = 20_000;
const PNG_TIMEOUT_MS = 15_000;
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000];
let art: ReleaseArt | undefined;
let pending: Promise<void> | undefined;
let indexFailed = false;
let iconDownloadFailed = false;
let artEpoch = 0;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const notify = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
export function installTourIndex(sources: Record<string, ArtSource>, entityAliases?: Record<string, string>) {
  const folders = { blocks: new Set<string>(), items: new Set<string>(), entities: new Set<string>() };
  for (const key of Object.keys(sources)) {
    const [folder, name] = key.split("/");
    folders[folder as keyof typeof folders].add(name);
  }
  art = { ...folders, entityAliases, sources: { ...sources } };
  notify();
}

/**
 * The tour starts with the few pictures its sample needs. The rest follow quietly, for the pickers:
 * this counts as no new art, because the sample's own pictures stay the same and its preview need not be built again.
 */
export async function installFullTourIndex(signal: AbortSignal) {
  const full = await fetchIndex(signal);
  signal.throwIfAborted();
  art = full;
  notify();
}

export const getReleaseArt = () => art;
export const releaseArtEpoch = () => artEpoch;
export const releaseArtDownloadFailed = () => indexFailed || iconDownloadFailed;

function clearRetry() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = undefined;
}

function scheduleRetry() {
  if (retries >= RETRY_DELAYS_MS.length) return;
  const delay = RETRY_DELAYS_MS[retries++];
  clearRetry();
  const timer = setTimeout(() => { void loadReleaseArt(); }, delay);
  if (typeof timer === "object" && timer && "unref" in timer) timer.unref();
  retryTimer = timer;
}

async function fetchIndex(signal: AbortSignal): Promise<ReleaseArt> {
  const response = await fetch(publicUrl("editor-art/index.json"), { signal });
  if (!response.ok) throw new Error(String(response.status));
  const data = await response.json();
  if (!Array.isArray(data.blocks) || !Array.isArray(data.items)) throw new Error("format");
  return { texturePaths: data.texturePaths, blocks: new Set(data.blocks), items: new Set(data.items), entities: new Set(Array.isArray(data.entities) ? data.entities : []), entityAliases: data.entityAliases, sources: data.sources, catalog: data.catalog };
}

async function readIndex() {
  art = await fetchIndex(AbortSignal.timeout(INDEX_TIMEOUT_MS));
  indexFailed = false;
  retries = 0;
  artEpoch++;
  notify();
}

export async function loadReleaseArt() {
  if (art) return art;
  let task = pending;
  if (!task) {
    task = readIndex();
    pending = task;
    task.then(() => {
      if (pending === task) pending = undefined;
    }, () => {
      if (pending === task) pending = undefined;
      indexFailed = true;
      notify();
      scheduleRetry();
    });
  }
  try { await task; } catch { /* A failed index stays retryable; bundled art still works. */ }
  return art;
}

/** Copied from the official textures when the site is published (scripts/official-editor-art.mjs). */
export const backdropUrl = (texture: string) => publicUrl(`editor-art/backdrop/${texture}.png`);

/** The address of a block's picture once it has loaded. Until then the canvas keeps its own look. */
export function useBackdrop(texture: string | undefined) {
  const epoch = useReleaseArtEpoch();
  const [ready, setReady] = useState<string>();
  useEffect(() => {
    if (!texture) return;
    const url = backdropUrl(texture), image = new Image();
    image.onload = () => setReady(url);
    image.onerror = () => { iconDownloadFailed = true; notify(); };
    image.src = url;
    return () => { image.onload = image.onerror = null; };
  }, [texture, epoch]);
  return texture && ready === backdropUrl(texture) ? ready : undefined;
}

export function retryReleaseArt() {
  clearRetry();
  retries = 0;
  indexFailed = false;
  iconDownloadFailed = false;
  releasePngCache.clear();
  artEpoch++;
  notify();
  if (!art) void loadReleaseArt();
}

export function resetReleaseArtForTests() {
  clearRetry();
  art = undefined;
  pending = undefined;
  indexFailed = false;
  iconDownloadFailed = false;
  artEpoch = 0;
  retries = 0;
  releasePngCache.clear();
}

export function useReleaseArt() {
  useEffect(() => { void loadReleaseArt(); }, []);
  return useSyncExternalStore(subscribe, getReleaseArt, () => undefined);
}

export function useReleaseArtProblem() {
  useEffect(() => { void loadReleaseArt(); }, []);
  return useSyncExternalStore(subscribe, releaseArtDownloadFailed, () => false);
}

export function useReleaseArtEpoch() {
  return useSyncExternalStore(subscribe, releaseArtEpoch, () => 0);
}

export function releaseItemIconIds(art: ReleaseArt | undefined): string[] {
  if (!art) return [];
  return [...new Set([...art.blocks, ...art.items])].filter(name => /^[a-z0-9_]+$/.test(name))
    .map(name => `minecraft:${name}`);
}

export function artSource(art: ReleaseArt | undefined, url: string | null | undefined) {
  const key = url?.match(/(?:^|\/)editor-art\/((?:blocks|items|entities)\/[a-z0-9_]+)\.png$/)?.[1];
  return key ? art?.sources?.[key] ?? "release" : undefined;
}

export function releaseIcon(art: ReleaseArt | undefined, id: string, itemOnly = false): string | undefined {
  const canonical = releaseIdFor(id);
  if (!art || !canonical) return;
  const name = canonical.slice("minecraft:".length);
  if (!itemOnly && Object.hasOwn(entityArtVariants, name)) return releaseEntityIcon(art, canonical);
  if (Object.hasOwn(itemArtVariants, name) && !itemArtVariants[name].includes(name)) {
    const first = releaseItemIcons(art, canonical)[0];
    if (first) return first;
  }
  if (!/^[a-z0-9_]+$/.test(name)) return;
  const block = !itemOnly && art.blocks.has(name);
  const item = art.items.has(name);
  const rank: Record<ArtSource, number> = { release: 0, "official-render": 1, "official-flat": 2, "spawn-egg": 3 };
  const priority = (folder: string) => rank[art.sources?.[`${folder}/${name}`] ?? "release"];
  const folder = item && (!block || priority("items") < priority("blocks")) ? "items" : block ? "blocks" : undefined;
  return folder ? publicUrl(`editor-art/${folder}/${name}.png`) : undefined;
}

export function timeArt(art: ReleaseArt | undefined, time: "day" | "night") {
  return releaseIcon(art, time === "day" ? "minecraft:clock" : "minecraft:clock_32", true);
}

export function editorArtwork(icon: string, urls: Record<string, string | null>, art?: ReleaseArt, uploadedIds?: ReadonlySet<string>) {
  if (icon === "time:day" || icon === "time:night") return timeArt(art, icon === "time:day" ? "day" : "night");
  const custom = urls[icon];
  const imported = urls[releaseIdFor(icon) ?? icon];
  return (custom && (!uploadedIds || uploadedIds.has(icon)) ? custom : undefined) ??
    (imported?.startsWith("data:image/png;base64,") ? imported : undefined) ?? releaseIcon(art, icon) ?? custom ?? shownIcon(icon);
}

const releasePngCache = new Map<string, Promise<Uint8Array>>();

export async function loadPackReleaseIcons(project: QuestConfig, uploadedIds?: ReadonlySet<string>) {
  const config = bountyArtConfig(project);
  const index = await loadReleaseArt();
  const icons = new Map<string, Uint8Array>();
  const iconSequences = new Map<string, Uint8Array[]>();
  let unavailable = !index;
  const carouselIds = carouselReleaseIds(config);
  const ids = [...new Set([...usedVanillaIcons(config, uploadedIds), ...carouselIds])];
  const explicitIcons = new Set(config.campaigns.flatMap(campaign => campaign.quests.flatMap(quest =>
    quest.iconIds?.length ? [quest.icon, ...quest.iconIds] : [])));
  // Book art may supply a pack icon but must not create extra quest UI textures.
  const bookIcon = config.bookItem?.icon;
  if (bookIcon && !uploadedIds?.has(bookIcon)) {
    const id = releaseIdFor(bookIcon);
    if (id) {
      if (!ids.includes(id)) ids.push(id);
      explicitIcons.add(id);
    }
  }
  for (const campaign of config.campaigns) {
    for (const quest of campaign.quests) {
      for (const condition of quest.conditions) {
        if (!("when" in condition)) continue;
        if (condition.when?.time === "day") ids.push("minecraft:clock");
        if (condition.when?.time === "night") ids.push("minecraft:clock_32");
      }
    }
  }
  const independentIcons = new Set(config.campaigns.flatMap(campaign => [
    ...campaign.chapters.map(chapter => chapter.icon),
    ...campaign.quests.flatMap(quest => [quest.icon,
      ...shownCells(quest).map(cell => cell.items[0].itemId),
      ...quest.rewards.flatMap(reward => reward.type === "item" ? [reward.itemId] : []),
      ...quest.conditions.flatMap(condition => condition.type === "collect" ? [condition.itemId] : [])]),
  ]));
  for (const { reroll } of config.bounties ?? []) if (reroll?.cost.type === "item") independentIcons.add(reroll.cost.itemId);
  explicitIcons.forEach(id => independentIcons.add(id));
  bundleIcons(config).forEach(id => independentIcons.add(id));
  const fetchPng = (url: string) => {
    // Preview refreshes ask for the same icons again; keep each download (and its buffer identity).
    let cached = releasePngCache.get(url);
    if (!cached) {
      cached = (async () => {
        if (url.startsWith("data:image/png;base64,")) return Uint8Array.from(atob(url.slice(22)), c => c.charCodeAt(0));
        let last: unknown;
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const response = await fetch(url, { signal: AbortSignal.timeout(PNG_TIMEOUT_MS) });
            if (!response.ok) throw new Error(String(response.status));
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (!isPng(bytes)) throw new Error("Invalid icon");
            return bytes;
          } catch (error) {
            last = error;
          }
        }
        throw last;
      })();
      releasePngCache.set(url, cached);
      cached.catch(() => releasePngCache.delete(url));
    }
    return cached;
  };
  const noteIconFailure = () => {
    unavailable = true;
    if (!iconDownloadFailed) {
      iconDownloadFailed = true;
      notify();
    }
  };
  // Keep large projects from opening a request per icon at the same time.
  for (let offset = 0; index && offset < ids.length; offset += 8) {
    await Promise.all(ids.slice(offset, offset + 8).map(async id => {
      if (id.startsWith("entity:")) {
        const urls = releaseEntityIcons(index, id.slice("entity:".length));
        if (!urls.length) return;
        const frames: Uint8Array[] = [];
        for (const url of urls) {
          try {
            const bytes = await fetchPng(url);
            if (!isReleasePng(bytes)) throw new Error("Invalid icon size");
            frames.push(bytes);
          } catch {
            noteIconFailure();
          }
        }
        if (frames.length) {
          icons.set(id, frames[0]);
          if (frames.length >= 2) iconSequences.set(id, frames);
        }
        return;
      }
      const variants = releaseItemIcons(index, id);
      if (variants.length >= 2) {
        const frames: Uint8Array[] = [];
        for (const url of variants) {
          try {
            const bytes = await fetchPng(url);
            if (!isReleasePng(bytes)) throw new Error("Invalid icon size");
            frames.push(bytes);
          } catch {
            noteIconFailure();
          }
        }
        if (frames.length) icons.set(id, frames[0]);
        if (frames.length >= 2) iconSequences.set(id, frames);
        return;
      }
      const url = releaseIcon(index, id);
      if (id.endsWith("_spawn_egg") && ids.includes("entity:" + id.slice(0, -10)) &&
          releaseEntityIcon(index, id.slice(0, -10)) && !independentIcons.has(id)) return;
      if (!url) return;
      try {
        const bytes = await fetchPng(url);
        if (!isReleasePng(bytes)) throw new Error("Invalid icon size");
        icons.set(id, bytes);
      } catch {
        noteIconFailure();
      }
    }));
  }
  for (const id of new Set([...explicitIcons, ...carouselIds])) {
    if (uploadedIds?.has(id) || icons.has(id) || icons.has(nodeReleaseKey(id) ?? id)) continue;
    const url = editorIconUrl(id);
    if (!url) continue;
    try { icons.set(id, await fetchPng(url)); } catch { noteIconFailure(); }
  }
  return { icons, iconSequences, unavailable, bytes: [...icons.values()].reduce((total, bytes) => total + bytes.byteLength, 0) };
}

const entityItemIcons: Record<string, string> = entityItemIconsJson;

export const entityArtVariants: Record<string, string[]> = variants;
/** Items with one ID and several looks (the 16 banner colors); their icon cycles through them. */
export const itemArtVariants: Record<string, string[]> = itemVariants;

export function releaseItemIcons(art: ReleaseArt | undefined, id: string): string[] {
  const name = id.slice(id.lastIndexOf(":") + 1);
  return (itemArtVariants[name] ?? []).flatMap(variant => releaseIcon(art, "minecraft:" + variant) ?? []);
}

export function releaseEntityIcon(art: ReleaseArt | undefined, id: string) {
  return releaseEntityIcons(art, id)[0];
}

export function releaseEntityIcons(art: ReleaseArt | undefined, id: string): string[] {
  if (!art || !/^minecraft:[a-z0-9_]+$/.test(id)) return [];
  const name = id.slice("minecraft:".length);
  const available = entityArtVariants[name]?.filter(variant => art.entities?.has(variant));
  if (available?.length) return available.map(variant => publicUrl(`editor-art/entities/${variant}.png`));
  const sharedAliases: Record<string, string> = entityAliases;
  const item = releaseIcon(art, entityItemIcons[name] ?? "");
  if (item) return [item];
  const shared = name === "villager_v2" || name === "zombie_villager_v2" ? sharedAliases[name] : undefined;
  const candidates: string[] = [];
  for (let candidate = shared ?? name; candidate && !candidates.includes(candidate); candidate = art.entityAliases?.[candidate] ?? sharedAliases[candidate]) {
    candidates.push(candidate);
  }
  if (shared && !candidates.includes(name)) candidates.push(name);
  const variant = candidates.flatMap(candidate => [candidate, candidate + "_adult"])
    .filter(candidate => art.entities?.has(candidate))
    .sort((a, b) => Number(art.sources?.[`entities/${a}`] === "spawn-egg") -
      Number(art.sources?.[`entities/${b}`] === "spawn-egg"))[0];
  return variant ? [publicUrl(`editor-art/entities/${variant}.png`)] : [];
}

/** Editor art for each member of the any-of carousel a quest node shares, in order. */
export function carouselFrames(quest: Pick<Quest, "icon" | "iconIds" | "conditions">, urls: Record<string, string | null>, art?: ReleaseArt, uploadedIds?: ReadonlySet<string>) {
  const members = questCarousel(quest);
  if (!members || (members.kind !== "icon" && uploadedIds?.has(quest.icon))) return undefined;
  const frames = members.ids.flatMap(id => memberIcon(members.kind, id, urls, art, uploadedIds) ?? []);
  return frames.length > 1 ? frames : undefined;
}

/** Entities use their rendered art; the spawn egg is only the last resort, as in the exported pack. */
function memberIcon(kind: string, id: string, urls: Record<string, string | null>, art?: ReleaseArt, uploadedIds?: ReadonlySet<string>) {
  return kind === "entity"
    ? urls["entity:" + id] ?? releaseEntityIcon(art, id) ?? editorArtwork(id + "_spawn_egg", urls, art, uploadedIds)
    : editorArtwork(id, urls, art, uploadedIds);
}

/** Editor art for a condition's target slot: the same picture or carousel conditionArt exports. */
export function conditionIcon(condition: Condition, urls: Record<string, string | null>, art?: ReleaseArt, uploadedIds?: ReadonlySet<string>) {
  const members = carouselMembers(condition);
  const sequence = members?.ids.flatMap(id => memberIcon(members.kind, id, urls, art, uploadedIds) ?? []);
  if (sequence && sequence.length > 1) return { icon: sequence[0], sequence };
  const entity = "entityId" in condition ? condition.entityId : undefined;
  const id = entity ?? conditionIconItem(condition);
  return { id, icon: id ? memberIcon(entity ? "entity" : "item", id, urls, art, uploadedIds) : undefined };
}
