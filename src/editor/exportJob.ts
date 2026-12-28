import { PACK_BACKUP } from "../store/packBackup";
import { buildPack, withPackFile, withPackVersion, type PackInput, type PackResult } from "../export/mcaddon";
import { exportContentHash, identityForTarget, type PackKind } from "../export/packIdentity";
import type { ExportIdentity } from "../store/progressMode";

type Version = ExportIdentity["version"];
export function exportVersion(text: string, published?: ExportIdentity, hash?: string) {
  const parts = text.split(".").map(Number);
  if (!/^\d+\.\d+\.\d+$/.test(text) || !parts.every(Number.isSafeInteger)) {
    return { error: "ui.enterThreeVersionNumbersEG10" } as const;
  }
  if (published) {
    const index = parts.findIndex((n, i) => n !== published.version[i]);
    // With no preview, defer only the equal-version content comparison until the retry.
    if (index < 0 ? !published.contentHash || (hash !== undefined && hash !== published.contentHash)
      : parts[index] < published.version[index]) {
      return { error: "ui.theExportVersionMustBeNewerThanThe" } as const;
    }
  }
  return { version: parts as Version } as const;
}

type Prepared = { result: PackResult; version: Version; contentHash: string };
/** One instance per project snapshot and set of export settings. Never cache failures. */
export function createExportJob(identity: ExportIdentity, primary: PackKind,
  load: () => Promise<Omit<PackInput, "identity">>, build = buildPack) {
  const cache = new Map<PackKind, Prepared>();
  let contentHash: string | undefined;
  let inputs: Promise<Omit<PackInput, "identity">> | undefined;
  async function prepare(target: PackKind, version: Version) {
    const cached = cache.get(target);
    if (cached?.version.join(".") === version.join(".")) return cached;
    let result: PackResult;
    if (cached) {
      result = await withPackVersion(cached.result, version);
    } else {
      const input = await (inputs ??= load().catch(error => { inputs = undefined; throw error; }));
      result = await build({
        ...input, identity: identityForTarget({ ...identity, version }, target, primary),
        bookTarget: target === "custom" ? input.bookTarget : { kind: target },
      });
    }
    const prepared = { result, version, contentHash: exportContentHash(result.files) };
    cache.set(target, prepared);
    return prepared;
  }
  return {
    async preview() {
      const pack = await prepare(primary, identity.version);
      contentHash = pack.contentHash;
      return pack;
    },
    get contentHash() { return contentHash; },
    async download(text: string, published: ExportIdentity | undefined, both: boolean,
      /** The project as it is after this export, to go into the packs. */
      backup?: (stored: ExportIdentity) => Promise<string>) {
      const checked = exportVersion(text, published, contentHash);
      if (!checked.version) throw Error(checked.error);
      const version = checked.version;
      const first = await prepare(primary, version);
      // A failed second target must not change which hash is compared with the published version.
      if (published?.version.join(".") === version.join(".")) contentHash = first.contentHash;
      const error = exportVersion(text, published, first.contentHash).error;
      if (error) throw Error(error);
      const packs = [{ target: primary, result: first.result }];
      if (both) {
        const target = primary === "phone" ? "desktop" : "phone";
        packs.push({ target, result: (await prepare(target, version)).result });
      }
      contentHash = first.contentHash;
      const stored = { ...identity, version, contentHash };
      if (backup) {
        const text = await backup(stored);
        for (const pack of packs) pack.result = await withPackFile(pack.result, PACK_BACKUP, text);
      }
      return { packs, stored };
    },
  };
}
