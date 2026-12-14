import type { LangPack } from "../schema/lang";
import type { QuestConfig } from "../schema/quest";
import type { ExportIdentity } from "../store/progressMode";

/** Stable UUID from a name. Phone resource packs are derived from the behavior-pack header so a re-export keeps the same id. */
export function stableUuid(name: string): string {
  const chunks = [0, 1, 2, 3].map(part => fnv(`${part}\0${name}`).toString(16).padStart(8, "0"));
  const hex = chunks.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function fnv(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function questContentHash(config: QuestConfig, lang: LangPack) {
  return stableUuid(JSON.stringify({ config, lang })).replaceAll("-", "");
}

export function phoneResourceIds(bpHeader: string) {
  return {
    rpHeader: stableUuid(`rp-header:${bpHeader}:phone`),
    rpModule: stableUuid(`rp-module:${bpHeader}:phone`),
  };
}

/** Desktop keeps the stored resource-pack ids. Phone uses ids derived from the shared behavior pack. */
export function identityForTarget(identity: ExportIdentity, target: "desktop" | "phone"): ExportIdentity {
  if (target !== "phone") return identity;
  return { ...identity, ...phoneResourceIds(identity.bpHeader) };
}

export function nextPackVersion(current: [number, number, number] | undefined, published: boolean, sameContent: boolean): [number, number, number] {
  if (!current) return [1, 0, 0];
  if (!published || sameContent) return [...current];
  return [current[0], current[1], current[2] + 1];
}
