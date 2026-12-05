import { FRAME_PREFIX } from "../export/contract";
import { isConfigId } from "../schema/quest";

export type SkinOverrides = Record<string, string>;

export function isUploadIconId(id: string): boolean {
  return isConfigId(id) && !id.startsWith(FRAME_PREFIX) && !id.startsWith("edge_");
}

export function isPng(bytes: Uint8Array): boolean {
  return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
}

export async function resolveIconBlobs(
  rows: readonly { logicalId: string; blob: Blob }[],
  overrides: SkinOverrides,
): Promise<Map<string, Blob>> {
  const pngs = new Map<string, Blob>();
  const sources = new Set(Object.values(overrides));
  for (const { logicalId, blob } of rows) {
    if (!sources.has(logicalId) && !isUploadIconId(logicalId)) continue;
    if (isPng(new Uint8Array(await blob.slice(0, 8).arrayBuffer()))) pngs.set(logicalId, blob);
  }
  const icons = new Map([...pngs].filter(([id]) => isUploadIconId(id)));
  for (const [id, source] of Object.entries(overrides)) {
    if (!isUploadIconId(id) || icons.has(id)) continue;
    const blob = pngs.get(source);
    if (blob) icons.set(id, blob);
    else icons.delete(id);
  }
  return icons;
}
