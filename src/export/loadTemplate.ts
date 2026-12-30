import { uiText } from "../i18n/messages";
import { journalRoot, journalInputs } from "../skin/journalAssets";
import { publicUrl } from "../publicUrl";

export const CLIENT_BUILD = typeof __BTB_BUILD__ === "string" ? __BTB_BUILD__ : "dev";
export const STALE_BUILD_MESSAGE = uiText("error.loadTemplate.77");

export async function verifyBuild(expected = CLIENT_BUILD): Promise<string> {
  const response = await fetch(publicUrl("template/build.json"), { cache: "no-cache" });
  if (!response.ok) throw new Error(uiText("error.loadTemplate.78"));
  const data = await response.json() as { build?: unknown };
  if (typeof data?.build !== "string" || data.build !== expected) {
    throw new Error(uiText("error.loadTemplate.77"));
  }
  return data.build;
}

export async function loadTemplate(expectedBuild = CLIENT_BUILD, journal = true) {
  // Guide books have scripts of their own (docs/spec/guide-book.md).
  return loadFiles(expectedBuild, file => !file.startsWith("Guide_BP/") && (!file.startsWith(journalRoot) || (journal && journalInputs.has(file))));
}

/** What buildGuidePack takes from the template. */
export const loadGuideTemplate = () => loadFiles(CLIENT_BUILD, file => file.startsWith("Guide_BP/") || file === "Quests_BP/pack_icon.png" ||
  file.startsWith(journalRoot + "pat_") || file.startsWith("Quests_RP/textures/tzgq/recipe/") || /\/quest_book_view\.(?:entity\.|geo\.)?json$/.test(file));

async function loadFiles(expectedBuild: string, wanted: (file: string) => boolean) {
  await verifyBuild(expectedBuild);
  const response = await fetch(publicUrl("template/manifest.json"), { cache: "no-cache" });
  if (!response.ok) throw new Error(uiText("error.loadTemplate.79"));
  const assets = (await response.json() as string[]).filter(wanted);
  return new Map(await Promise.all(assets.map(async (file) => [file, await fetchAsset(`template/${file}`)] as const)));
}

export async function fetchAsset(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const init = path.startsWith("template/") ? { cache: "no-cache" as const } : undefined;
  const response = await fetch(publicUrl(path), init);
  if (!response.ok) throw new Error(uiText("error.loadTemplate.80", { p0: path, p1: response.status }));
  return new Uint8Array(await response.arrayBuffer());
}
