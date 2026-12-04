import { publicUrl } from "../publicUrl";

export async function loadTemplate() {
  const response = await fetch(publicUrl("template/manifest.json"));
  if (!response.ok) throw new Error("无法读取模板清单");
  const list = await response.json() as string[];
  return new Map(await Promise.all(list.map(async (file) => [file, await fetchAsset(`template/${file}`)] as const)));
}

export async function fetchAsset(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(publicUrl(path));
  if (!response.ok) throw new Error(`无法读取素材 ${path}（HTTP ${response.status}）`);
  return new Uint8Array(await response.arrayBuffer());
}
