import { publicUrl } from "../publicUrl";

export const CLIENT_BUILD = typeof __BTB_BUILD__ === "string" ? __BTB_BUILD__ : "dev";
export const STALE_BUILD_MESSAGE = "网页已更新，请刷新页面后再导出";

export async function verifyBuild(expected = CLIENT_BUILD): Promise<string> {
  const response = await fetch(publicUrl("template/build.json"), { cache: "no-cache" });
  if (!response.ok) throw new Error("无法读取模板构建信息");
  const data = await response.json() as { build?: unknown };
  if (typeof data?.build !== "string" || data.build !== expected) {
    throw new Error(STALE_BUILD_MESSAGE);
  }
  return data.build;
}

export async function loadTemplate(expectedBuild = CLIENT_BUILD) {
  await verifyBuild(expectedBuild);
  const response = await fetch(publicUrl("template/manifest.json"), { cache: "no-cache" });
  if (!response.ok) throw new Error("无法读取模板清单");
  const list = await response.json() as string[];
  return new Map(await Promise.all(list.map(async (file) => [file, await fetchAsset(`template/${file}`)] as const)));
}

export async function fetchAsset(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const init = path.startsWith("template/") ? { cache: "no-cache" as const } : undefined;
  const response = await fetch(publicUrl(path), init);
  if (!response.ok) throw new Error(`无法读取素材 ${path}（HTTP ${response.status}）`);
  return new Uint8Array(await response.arrayBuffer());
}
