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

export function selfCheck(files: Map<string, Uint8Array>, requiredPng: string[], externalTextures?: ReadonlySet<string>): string[] {
  const errors: string[] = [];
  const text = (path: string) => new TextDecoder().decode(files.get(path) ?? new Uint8Array());
  for (const [path, bytes] of files) {
    if (!TEXT.test(path)) continue;
    const body = new TextDecoder().decode(bytes);
    if (path.endsWith(".json")) {
      try {
        JSON.parse(body);
      } catch (error) {
        errors.push(`${path} 不是合法 JSON：${error instanceof Error ? error.message : error}`);
      }
    }
    for (const rule of forbidden(body)) errors.push(`${path} 含有禁止字样 ${rule}`);
    for (const uuid of TEMPLATE_UUIDS) if (body.includes(uuid)) errors.push(`${path} 仍使用模板 UUID ${uuid}`);
  }
  const bp = readJson(files, "Quests_BP/manifest.json", errors) as Manifest | undefined;
  const rp = readJson(files, "Quests_RP/manifest.json", errors) as Manifest | undefined;
  if (bp && rp) {
    const dep = bp.dependencies?.find((entry) => entry.uuid);
    if (!dep || dep.uuid !== rp.header?.uuid) errors.push("BP 依赖的 UUID 不是 RP header");
    if (JSON.stringify(dep?.version) !== JSON.stringify(rp.header?.version)) errors.push("BP 依赖版本与 RP header 不一致");
    if (JSON.stringify(bp.header?.version) !== JSON.stringify(rp.header?.version)) errors.push("BP/RP 版本不一致");
    const script = bp.modules?.find((entry) => entry.type === "script");
    if (script?.entry !== "scripts/main.js") errors.push("脚本入口不是 scripts/main.js");
    const uuids = [bp.header?.uuid, ...(bp.modules ?? []).map((entry) => entry.uuid), rp.header?.uuid, ...(rp.modules ?? []).map((entry) => entry.uuid)];
    if (new Set(uuids).size !== uuids.length) errors.push("manifest UUID 有重复");
    if (JSON.stringify(bp.header?.min_engine_version) !== JSON.stringify([1, 26, 0])) errors.push("最低引擎版本被改掉了");
  }
  const entityPath = "Quests_BP/entities/quest_book_view.json";
  const entityFile = readJson(files, entityPath, errors) as {
    "minecraft:entity"?: { description?: { identifier?: string; is_summonable?: boolean; is_spawnable?: boolean } };
  } | undefined;
  const entity = entityFile?.["minecraft:entity"]?.description;
  if (entity?.identifier !== "tzgq:quest_book_view" || entity.is_summonable !== true || entity.is_spawnable !== false) {
    errors.push(`${entityPath}：任务书实体必须允许脚本召唤，且不能生成刷怪蛋`);
  }
  const layouts = readLayouts(text("Quests_BP/scripts/generated/layout.js"), errors);
  errors.push(...checkChestUi(files, layouts, externalTextures));
  const have = new Set([...files.keys()].filter((path) => path.startsWith("Quests_RP/textures/tzgq/")));
  for (const texture of requiredPng) {
    if (!have.has(`Quests_RP/${texture}`)) errors.push(`缺少素材 ${texture}`);
  }
  for (const path of have) {
    const rel = path.slice("Quests_RP/".length);
    if (rel.endsWith(".json")) {
      const png = `${rel.slice(0, -5)}.png`;
      if (!requiredPng.includes(png)) errors.push(`多余的九宫格 ${rel}`);
    } else if (!requiredPng.includes(rel)) errors.push(`多余素材 ${rel}`);
  }
  const referenced = new Set<string>();
  const itemTexture = readJson(files, "Quests_RP/textures/item_texture.json", errors);
  if (itemTexture) collectTextures(itemTexture, referenced);
  for (const texture of referenced) {
    if (!texture.startsWith("textures/tzgq/")) continue;
    if (!files.has(`Quests_RP/${texture}.png`)) errors.push(`JSON 引用了缺失贴图 ${texture}`);
  }
  for (const name of ["time_day", "time_night"] as const) {
    const texture = `textures/tzgq/${name}`;
    const referenced = [...files.entries()].some(([path, bytes]) =>
      /\.(json|js|lang)$/i.test(path) && new TextDecoder().decode(bytes).includes(texture));
    if (referenced && !files.has(`Quests_RP/${texture}.png`)) errors.push(`缺少昼夜图标 ${texture}.png`);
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
      if (!files.has(resolved)) errors.push(`${path} 引用了缺失脚本 ${spec}`);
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
  dependencies?: { uuid?: string; version?: number[] }[];
};

function readJson(files: Map<string, Uint8Array>, path: string, errors: string[]): unknown {
  const bytes = files.get(path);
  if (!bytes) {
    errors.push(`缺少 ${path}`);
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
    errors.push("layout.js 没有 JSON.parse");
    return undefined;
  }
  const arg = source.slice(start + marker.length, source.lastIndexOf(")"));
  try {
    return JSON.parse(JSON.parse(arg)) as LayoutIndex;
  } catch (error) {
    errors.push(`layout.js 无法解析：${error instanceof Error ? error.message : error}`);
    return undefined;
  }
}

function collectTextures(value: unknown, out: Set<string>) {
  if (typeof value === "string" && value.startsWith("textures/")) out.add(value);
  else if (Array.isArray(value)) for (const entry of value) collectTextures(entry, out);
  else if (value && typeof value === "object") for (const entry of Object.values(value)) collectTextures(entry, out);
}
