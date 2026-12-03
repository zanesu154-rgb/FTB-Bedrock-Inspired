import { isPng, isUploadIconId } from "../skin/uploads";
import { PANEL_TEXTURES, resolveFrame, resolvePanelTexture, resolveStateIcon } from "../skin/frames";
import JSZip from "jszip";
import { edgePolyline } from "../editor/edgeGeometry";
import { renderLang, type LangPack } from "../schema/lang";
import { pageEdges } from "../schema/edges";
import { exportGate, validate, type SkinView, type ValidateContext } from "../schema/validate";
import { questShape, type QuestConfig, type Shape } from "../schema/quest";
import { ACTIVE, CLAIMABLE, COMPLETE, FRAME_PREFIX, LOCKED } from "./contract";
import { configSource } from "./configJs";
import { buildJsonUi } from "./jsonUi";
import { buildLayouts } from "./layout";
import { encodePNG } from "./png";
import { EDGE_COLORS, rasterPolyline } from "./raster";
import { selfCheck } from "./selfCheck";
import type { ExportIdentity } from "../store/progressMode";

const ZIP_EPOCH = new Date(1980, 0, 1, 0, 0, 0);
const STATES = [LOCKED, ACTIVE, CLAIMABLE, COMPLETE] as const;
const EDGE_STATES = [LOCKED, ACTIVE, COMPLETE] as const;
const SHELL = ["shell", "sidebar", "canvas", "hover"] as const;

export type PackInput = {
  config: QuestConfig;
  lang: LangPack;
  identity: ExportIdentity;
  skin: SkinView;
  template: Map<string, Uint8Array>;
  loadFrame?: (path: string) => Promise<Uint8Array>;
  uploads?: Map<string, Uint8Array>;
  confirmOverLimit?: boolean;
  lockedModes?: Record<string, "solo" | "team">;
  progressModeLocked?: boolean;
};

export type PackResult = { bytes: Uint8Array; ignoredWarnings: number; overLimit: number };

export async function buildPack(input: PackInput): Promise<PackResult> {
  const uploads = new Map([...(input.uploads ?? [])].filter(([id, bytes]) => isUploadIconId(id) && isPng(bytes)));
  const iconsForValidation = new Set([...input.skin.icons, ...uploads.keys()]);
  const context = {
    lang: input.lang,
    skin: { ...input.skin, icons: iconsForValidation },
    progressModeLocked: input.progressModeLocked,
    lockedModes: input.lockedModes,
  } satisfies ValidateContext;
  const issues = validate(input.config, context);
  const gate = exportGate(issues, input.confirmOverLimit === true);
  if (!gate.ok) {
    const detail = gate.reason === "confirm"
      ? `超限页需要确认：\n${gate.overLimit.map((issue) => issue.message).join("\n")}`
      : issues.filter((issue) => issue.severity === "error").map((issue) => issue.message).join("\n");
    throw new Error(detail || "校验未通过");
  }
  const availableIcons = new Set([...iconsForValidation].filter((id) =>
    uploads.has(id) || STATES.every((state) => input.template.has(resolveStateIcon(id, state).local.slice("template/".length))),
  ));
  if (availableIcons.size !== iconsForValidation.size) {
    const missing = validate(input.config, { ...context, skin: { ...context.skin, icons: availableIcons } })
      .filter((issue) => issue.code === "texture.unknown");
    if (missing.length) throw new Error(missing.map((issue) => issue.message).join("\n"));
  }

  const files = new Map<string, Uint8Array>();
  for (const [path, bytes] of input.template) {
    if (path.startsWith("Quests_BP/") || path.startsWith("Quests_RP/")) {
      if (!replaced(path)) files.set(path, bytes);
    }
  }
  const built = await buildLayouts(input.config);
  const ui = buildJsonUi(built.pages, new Set(uploads.keys()));
  const required: string[] = [];
  const put = (path: string, bytes: Uint8Array) => {
    files.set(path, bytes);
    if (path.startsWith("Quests_RP/textures/tzgq/") && path.endsWith(".png")) required.push(path.slice("Quests_RP/".length));
  };
  putText(files, "Quests_BP/scripts/config/quests_config.js", configSource(input.config));
  putText(files, "Quests_BP/scripts/generated/layout.js", built.source);
  putText(files, "Quests_RP/ui/tzgq/layouts.json", `${JSON.stringify(ui.layouts, null, 2)}\n`);
  putText(files, "Quests_RP/ui/server_form.json", `${JSON.stringify(ui.serverForm, null, 2)}\n`);
  putText(files, "Quests_RP/ui/_ui_defs.json", `${JSON.stringify(ui.uiDefs, null, 2)}\n`);
  putText(files, "Quests_RP/texts/languages.json", `${JSON.stringify(["en_US", "zh_CN"])}\n`);
  const enTemplate = decode(input.template.get("Quests_RP/texts/en_US.lang"));
  const zhTemplate = decode(input.template.get("Quests_RP/texts/zh_CN.lang"));
  putText(files, "Quests_RP/texts/en_US.lang", renderLang(enTemplate, input.lang.en_US));
  putText(files, "Quests_RP/texts/zh_CN.lang", renderLang(zhTemplate, input.lang.zh_CN));
  putText(files, "Quests_BP/manifest.json", `${JSON.stringify(bpManifest(input.identity), null, 2)}\n`);
  putText(files, "Quests_RP/manifest.json", `${JSON.stringify(rpManifest(input.identity), null, 2)}\n`);
  putText(files, "Quests_RP/textures/item_texture.json", `${JSON.stringify(itemTexture(), null, 2)}\n`);

  const shapes = new Set<Shape>();
  const icons = new Set<string>();
  for (const campaign of input.config.campaigns) {
    for (const chapter of campaign.chapters) if (!chapter.icon.includes(":")) icons.add(chapter.icon);
    for (const quest of campaign.quests) {
      shapes.add(questShape(quest));
      if (!quest.icon.includes(":")) icons.add(quest.icon);
    }
  }
  const frames = new Map<string, Uint8Array>();
  for (const shape of shapes) {
    for (const state of STATES) {
      const source = resolveFrame(input.skin.id, shape, state);
      if (!source) throw new Error(`形状 ${shape} 缺少 ${state} 底框`);
      let bytes = frames.get(source);
      if (!bytes) {
        bytes = source.startsWith("template/") ? input.template.get(source.slice("template/".length)) : undefined;
        bytes ??= await input.loadFrame?.(source);
        if (!bytes || !isPng(bytes)) throw new Error(`缺少可用的 PNG 底框素材 ${source}`);
        frames.set(source, bytes);
      }
      put(`Quests_RP/textures/tzgq/${FRAME_PREFIX}${shape}_${state}.png`, bytes);
    }
  }
  for (const icon of icons) {
    for (const state of STATES) {
      const { name } = resolveStateIcon(icon, state);
      const uploaded = uploads.get(icon);
      if (uploaded) put(`Quests_RP/textures/tzgq/${name}`, uploaded);
      else copyTexture(input, put, name);
    }
  }
  for (const part of [...SHELL, "claimable", "complete", "close"] as const) {
    const source = resolvePanelTexture(part);
    const bytes = input.template.get(source.slice("template/".length));
    if (!bytes) throw new Error(`缺少素材 ${source}`);
    put(`Quests_RP/textures/tzgq/${PANEL_TEXTURES[part]}.png`, bytes);
  }
  for (const part of SHELL) copyTexture(input, put, `${PANEL_TEXTURES[part]}.json`);
  const book = input.template.get("Quests_RP/textures/tzgq/start_quest_book.png");
  if (book) put("Quests_RP/textures/tzgq/quest_book.png", book);
  else throw new Error("模板缺少任务书图标");

  for (const page of built.pages) {
    const campaign = input.config.campaigns.find((entry) => entry.id === page.campaignId);
    const quests = campaign?.quests.filter((quest) => quest.chapterId === page.chapterId && quest.pageId === page.pageId) ?? [];
    const geometry = pageEdges(input.config, page.campaignId, page.chapterId, page.pageId);
    page.edges.forEach((edge, index) => {
      const points = edgePolyline(quests, geometry[index] ?? edge);
      for (const state of EDGE_STATES) {
        const rgba = rasterPolyline(page.width, page.height, points, EDGE_COLORS[state]);
        put(`Quests_RP/textures/tzgq/${edge.texture}_${state}.png`, encodePNG(rgba, page.width, page.height));
      }
    });
  }

  const problems = selfCheck(files, required);
  if (problems.length) throw new Error(problems.join("\n"));
  return { bytes: await zipBytes(files), ignoredWarnings: gate.ignored, overLimit: gate.overLimit.length };
}

function copyTexture(input: PackInput, put: (path: string, bytes: Uint8Array) => void, name: string) {
  const bytes = input.template.get(`Quests_RP/textures/tzgq/${name}`);
  if (!bytes) throw new Error(`缺少素材 ${name}`);
  put(`Quests_RP/textures/tzgq/${name}`, bytes);
}

function replaced(path: string): boolean {
  return path.startsWith("Quests_RP/textures/tzgq/")
    || path === "Quests_BP/scripts/config/quests_config.js"
    || path === "Quests_BP/scripts/generated/layout.js"
    || path === "Quests_BP/manifest.json"
    || path === "Quests_RP/manifest.json"
    || path === "Quests_RP/ui/tzgq/layouts.json"
    || path === "Quests_RP/ui/server_form.json"
    || path === "Quests_RP/ui/_ui_defs.json"
    || path === "Quests_RP/texts/en_US.lang"
    || path === "Quests_RP/texts/zh_CN.lang"
    || path === "Quests_RP/texts/languages.json"
    || path === "Quests_RP/textures/item_texture.json";
}

function putText(files: Map<string, Uint8Array>, path: string, text: string) {
  files.set(path, new TextEncoder().encode(text));
}

function decode(bytes: Uint8Array | undefined): string {
  return new TextDecoder().decode(bytes ?? new Uint8Array());
}

function versioned(identity: ExportIdentity) {
  return {
    name: identity.name,
    description: "Configurable quest campaigns for Minecraft Bedrock",
    version: identity.version,
    min_engine_version: [1, 26, 0],
  };
}

function bpManifest(identity: ExportIdentity) {
  return {
    format_version: 2,
    header: { ...versioned(identity), uuid: identity.bpHeader },
    modules: [
      { type: "data", uuid: identity.bpData, version: identity.version },
      { type: "script", language: "javascript", entry: "scripts/main.js", uuid: identity.bpScript, version: identity.version },
    ],
    dependencies: [
      { uuid: identity.rpHeader, version: identity.version },
      { module_name: "@minecraft/server", version: "2.4.0" },
      { module_name: "@minecraft/server-ui", version: "2.0.0" },
    ],
  };
}

function rpManifest(identity: ExportIdentity) {
  return {
    format_version: 2,
    header: { ...versioned(identity), uuid: identity.rpHeader },
    modules: [{ type: "resources", uuid: identity.rpModule, version: identity.version }],
  };
}

function itemTexture() {
  return {
    resource_pack_name: "tzgq",
    texture_name: "atlas.items",
    texture_data: { tzgq_quest_book: { textures: "textures/tzgq/quest_book" } },
  };
}

async function zipBytes(files: Map<string, Uint8Array>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const path of [...files.keys()].sort()) {
    zip.file(path, files.get(path)!, { date: ZIP_EPOCH, compression: "DEFLATE", compressionOptions: { level: 9 } });
  }
  for (const entry of Object.values(zip.files)) entry.date = ZIP_EPOCH;
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE", compressionOptions: { level: 9 }, platform: "UNIX" });
}
