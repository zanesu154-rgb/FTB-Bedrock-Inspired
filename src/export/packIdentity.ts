import type { ExportIdentity } from "../store/progressMode";

export type PackKind = "full" | "desktop" | "phone" | "custom";

/**
 * Resource-pack files that follow the target device. They stay out of the content hash.
 * The resource-pack manifest is included because its UUIDs are per target, not per quest.
 */
export const TARGET_SPECIFIC_RP_FILES = [
  "Quests_RP/manifest.json",
  "Quests_RP/ui/chest_screen.json",
  "Quests_RP/textures/tzgq/btb_btn_default.json",
  "Quests_RP/textures/tzgq/btb_btn_default.png",
] as const;

export function isTargetSpecificRp(path: string) {
  return (TARGET_SPECIFIC_RP_FILES as readonly string[]).includes(path);
}

function fnv(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mix(hash: number, bytes: Uint8Array) {
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Stable UUID from a name. The other target's resource pack is derived from the behavior-pack header. */
export function stableUuid(name: string): string {
  const chunks = [0, 1, 2, 3].map(part => fnv(`${part}\0${name}`).toString(16).padStart(8, "0"));
  const hex = chunks.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function resourceIdsFor(bpHeader: string, target: PackKind) {
  return {
    rpHeader: stableUuid(`rp-header:${bpHeader}:${target}`),
    rpModule: stableUuid(`rp-module:${bpHeader}:${target}`),
  };
}

export function phoneResourceIds(bpHeader: string) {
  return resourceIdsFor(bpHeader, "phone");
}

/**
 * Saved resource-pack UUIDs belong to identity.rpTarget, or to savedFor when an older project
 * has not recorded one yet. The other target gets a derived id.
 */
export function identityForTarget(identity: ExportIdentity, target: PackKind, savedFor: PackKind = identity.rpTarget ?? "desktop"): ExportIdentity {
  const owner = identity.rpTarget ?? savedFor;
  // A full-screen pack replaces the one players already have, so two books never compete in a world.
  if (owner === target || target === "full") return identity;
  return { ...identity, ...resourceIdsFor(identity.bpHeader, target) };
}

function withoutResourceDependency(bpBytes: Uint8Array, rpBytes: Uint8Array | undefined) {
  const bp = JSON.parse(new TextDecoder().decode(bpBytes));
  const rpUuid = rpBytes ? JSON.parse(new TextDecoder().decode(rpBytes)).header?.uuid as string | undefined : undefined;
  bp.dependencies = (bp.dependencies ?? []).filter((entry: { uuid?: string; module_name?: string }) =>
    entry.module_name || entry.uuid !== rpUuid);
  return new TextEncoder().encode(JSON.stringify(bp));
}

/** Hash of the built pack, ignoring pieces that exist only because of the target device. */
export function exportContentHash(files: Map<string, Uint8Array>) {
  let hash = 0x811c9dc5;
  for (const path of [...files.keys()].sort()) {
    if (isTargetSpecificRp(path)) continue;
    const raw = files.get(path)!;
    const bytes = path === "Quests_BP/manifest.json"
      ? withoutResourceDependency(raw, files.get("Quests_RP/manifest.json"))
      : raw;
    hash = mix(hash, new TextEncoder().encode(`${path}\0`));
    hash = mix(hash, bytes);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function nextPackVersion(current: [number, number, number] | undefined, published: boolean, sameContent: boolean): [number, number, number] {
  if (!current) return [1, 0, 0];
  if (!published || sameContent) return [...current];
  return [current[0], current[1], current[2] + 1];
}
