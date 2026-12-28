import { BOOK_RECIPE, checkBookRecipe } from "./bookRecipe";
import { bookIconId, bookVanillaTexture } from "./bookArt";
import type { PackInput } from "./mcaddon";
import { EDIT_SCRIPTS, packVersions, STRUCTURE_SCRIPT } from "./packVersions";
import { uiText } from "../i18n/messages";
import { checkChestUi } from "./checkChestUi";
import { type LayoutIndex } from "./checkJsonUi";

const TEMPLATE_UUIDS = [
  "7a7c435a-8c55-4b99-b169-09cd28ea699e",
  "f3b2f822-074e-4a74-8be3-5343e39d1bcd",
  "d22e30ab-408b-45c0-b843-7ef40ea4c2f6",
  "b1c0cd84-0095-4d42-9cd9-d735187753bc",
  "f4c6e715-7a12-4d70-a6a3-e99b79599dc7",
];

const TEXT = /\.(json|js|lang)$/i;

export function selfCheck(files: Map<string, Uint8Array>, requiredPng: string[], externalTextures?: ReadonlySet<string>, input?: PackInput): string[] {
  const errors: string[] = [];
  const text = (path: string) => new TextDecoder().decode(files.get(path) ?? new Uint8Array());
  for (const [path, bytes] of files) {
    if (!TEXT.test(path)) continue;
    const body = new TextDecoder().decode(bytes);
    if (path.endsWith(".json")) {
      try {
        JSON.parse(body);
      } catch (error) {
        errors.push(uiText("error.selfCheck.87", { p0: path, p1: error instanceof Error ? error.message : error }));
      }
    }
    for (const rule of forbidden(body)) errors.push(uiText("error.selfCheck.88", { p0: path, p1: rule }));
    for (const uuid of TEMPLATE_UUIDS) if (body.includes(uuid)) errors.push(uiText("error.selfCheck.89", { p0: path, p1: uuid }));
  }
  const bp = readJson(files, "Quests_BP/manifest.json", errors) as Manifest | undefined;
  const rp = readJson(files, "Quests_RP/manifest.json", errors) as Manifest | undefined;
  if (bp && rp) {
    const dep = bp.dependencies?.find((entry) => entry.uuid);
    if (!dep || dep.uuid !== rp.header?.uuid) errors.push(uiText("error.selfCheck.90"));
    if (JSON.stringify(dep?.version) !== JSON.stringify(rp.header?.version)) errors.push(uiText("error.selfCheck.91"));
    if (JSON.stringify(bp.header?.version) !== JSON.stringify(rp.header?.version)) errors.push(uiText("error.selfCheck.92"));
    const script = bp.modules?.find((entry) => entry.type === "script");
    if (script?.entry !== "scripts/main.js") errors.push(uiText("error.selfCheck.93"));
    const uuids = [bp.header?.uuid, ...(bp.modules ?? []).map((entry) => entry.uuid), rp.header?.uuid, ...(rp.modules ?? []).map((entry) => entry.uuid)];
    if (new Set(uuids).size !== uuids.length) errors.push(uiText("error.selfCheck.94"));
    const expected = packVersions(files.has(STRUCTURE_SCRIPT), files.has(EDIT_SCRIPTS + "index.js"));
    const server = bp.dependencies?.find(entry => entry.module_name === "@minecraft/server");
    if (server?.version !== expected.server || [bp, rp].some(pack =>
      JSON.stringify(pack.header?.min_engine_version) !== JSON.stringify(expected.engine))) {
      errors.push(uiText("error.selfCheck.95"));
    }
  }
  const entityPath = "Quests_BP/entities/quest_book_view.json";
  const entityFile = readJson(files, entityPath, errors) as {
    "minecraft:entity"?: { description?: { identifier?: string; is_summonable?: boolean; is_spawnable?: boolean } };
  } | undefined;
  const entity = entityFile?.["minecraft:entity"]?.description;
  if (entity?.identifier !== "tzgq:quest_book_view" || entity.is_summonable !== true || entity.is_spawnable !== false) {
    errors.push(uiText("error.selfCheck.96", { p0: entityPath }));
  }
  const layouts = readLayouts(text("Quests_BP/scripts/generated/layout.js"), errors);
  errors.push(...checkChestUi(files, layouts, externalTextures));
  const have = new Set([...files.keys()].filter((path) => path.startsWith("Quests_RP/textures/tzgq/")));
  for (const texture of requiredPng) {
    if (!have.has(`Quests_RP/${texture}`)) errors.push(uiText("error.mcaddon.86", { p0: texture }));
  }
  for (const path of have) {
    const rel = path.slice("Quests_RP/".length);
    if (rel.endsWith(".json")) {
      const png = `${rel.slice(0, -5)}.png`;
      if (!requiredPng.includes(png)) errors.push(uiText("error.selfCheck.97", { p0: rel }));
    } else if (!requiredPng.includes(rel)) errors.push(uiText("error.selfCheck.98", { p0: rel }));
  }
  const book = input?.config.bookItem;
  if (book?.recipe?.kind === "none") {
    if (files.has(BOOK_RECIPE)) errors.push(uiText("ui.bookItem.invalidRecipe"));
  } else if (input || files.has(BOOK_RECIPE)) {
    const recipe = readJson(files, BOOK_RECIPE, errors);
    if (recipe !== undefined) errors.push(...checkBookRecipe(recipe, input?.importedResources));
  }
  const referenced = new Set<string>();
  const itemTexture = readJson(files, "Quests_RP/textures/item_texture.json", errors);
  if (itemTexture) collectTextures(itemTexture, referenced);
  const atlas = itemTexture as { texture_data?: { tzgq_quest_book?: { textures?: unknown } } } | undefined;
  const bookTexture = atlas?.texture_data?.tzgq_quest_book?.textures;
  const native = input ? bookVanillaTexture(bookIconId(input), input.releaseArt?.texturePaths) : undefined;
  const missing = (id: string) => errors.push(uiText("ui.bookItem.missingTexture", { id }));
  if (typeof bookTexture !== "string" || !bookTexture.startsWith("textures/")) missing("tzgq_quest_book");
  if (book?.packIcon) {
    for (const path of ["Quests_BP/pack_icon.png", "Quests_RP/pack_icon.png"]) {
      if (!files.get(path)?.length) missing(path);
    }
  }
  for (const texture of referenced) {
    if (externalTextures?.has(texture) || files.get(`Quests_RP/${texture}.png`)?.length) continue;
    if (texture === bookTexture) {
      if ((input && texture !== native) || texture === "textures/items/tzgq_quest_book" || texture.startsWith("textures/tzgq/")) missing(texture);
    } else if (texture.startsWith("textures/tzgq/")) errors.push(uiText("error.selfCheck.99", { p0: texture }));
  }
  for (const name of ["time_day", "time_night"] as const) {
    const texture = `textures/tzgq/${name}`;
    const referenced = [...files.entries()].some(([path, bytes]) =>
      /\.(json|js|lang)$/i.test(path) && new TextDecoder().decode(bytes).includes(texture));
    if (referenced && !files.has(`Quests_RP/${texture}.png`)) errors.push(uiText("error.selfCheck.100", { p0: texture }));
  }
  errors.push(...missingScriptImports(files));
  return errors;
}

/** Relative specifiers in BP scripts. `@minecraft/...` and other bare modules are engine imports. */
export function missingScriptImports(files: Map<string, Uint8Array>): string[] {
  const errors: string[] = [];
  for (const path of [...files.keys()].sort()) {
    if (!path.startsWith("Quests_BP/scripts/") || !path.endsWith(".js")) continue;
    const body = new TextDecoder().decode(files.get(path) ?? new Uint8Array());
    const seen = new Set<string>();
    for (const spec of importedSpecifiers(body)) {
      if (!spec.startsWith(".")) continue;
      const resolved = resolveScriptImport(path, spec);
      const key = `${spec} -> ${resolved}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (!files.has(resolved)) errors.push(uiText("error.selfCheck.101", { p0: path, p1: spec }));
    }
  }
  return errors;
}

export function importedSpecifiers(source: string): string[] {
  const specs: string[] = [];
  const patterns = [
    /(?:^|[;\n])\s*import\s*(?:[^;]*?\bfrom\s*)?["']([^"']+)["']/g,
    /(?:^|[;\n])\s*export\s+[^;]*?\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) specs.push(match[1]);
  }
  return specs;
}

export function resolveScriptImport(fromFile: string, spec: string): string {
  const segments = fromFile.split("/").slice(0, -1);
  for (const part of spec.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") segments.pop();
    else segments.push(part);
  }
  return segments.join("/");
}

export function forbidden(body: string): string[] {
  const hits: string[] = [];
  if (/adrift/i.test(body)) hits.push("adrift");
  if (/(^|[^a-z])raft:/i.test(body)) hits.push("raft:");
  if (/vatonage/i.test(body)) hits.push("vatonage");
  return hits;
}

type Manifest = {
  header?: { uuid?: string; version?: number[]; min_engine_version?: number[] };
  modules?: { type?: string; uuid?: string; entry?: string }[];
  dependencies?: { uuid?: string; module_name?: string; version?: number[] | string }[];
};

function readJson(files: Map<string, Uint8Array>, path: string, errors: string[]): unknown {
  const bytes = files.get(path);
  if (!bytes) {
    errors.push(uiText("error.selfCheck.102", { p0: path }));
    return undefined;
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

function readLayouts(source: string, errors: string[]): LayoutIndex | undefined {
  const marker = "JSON.parse(";
  const start = source.indexOf(marker);
  if (start < 0) {
    errors.push(uiText("error.selfCheck.103"));
    return undefined;
  }
  const arg = source.slice(start + marker.length, source.lastIndexOf(")"));
  try {
    return JSON.parse(JSON.parse(arg)) as LayoutIndex;
  } catch (error) {
    errors.push(uiText("error.selfCheck.104", { p0: error instanceof Error ? error.message : error }));
    return undefined;
  }
}

function collectTextures(value: unknown, out: Set<string>) {
  if (typeof value === "string" && value.startsWith("textures/")) out.add(value);
  else if (Array.isArray(value)) for (const entry of value) collectTextures(entry, out);
  else if (value && typeof value === "object") for (const entry of Object.values(value)) collectTextures(entry, out);
}
