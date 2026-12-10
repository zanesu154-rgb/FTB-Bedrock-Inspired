import fs from "node:fs";
import path from "node:path";
import { loadSampleConfig, sampleLang } from "../src/schema/sample";
import { parseConfig, type Quest, type QuestConfig } from "../src/schema/quest";
import { prototypeSkin } from "../src/skin/vanilla-icons";
import { validate, type ValidateContext } from "../src/schema/validate";

export function context(extra: Partial<ValidateContext> = {}): ValidateContext {
  return { lang: structuredClone(sampleLang), skin: prototypeSkin(), ...extra };
}

export function errorCodes(config: QuestConfig, extra?: Partial<ValidateContext>) {
  return validate(config, context(extra)).filter((issue) => issue.severity === "error").map((issue) => issue.code);
}

export function warningCodes(config: QuestConfig, extra?: Partial<ValidateContext>) {
  return validate(config, context(extra)).filter((issue) => issue.severity === "warning").map((issue) => issue.code);
}

export function minimal(): QuestConfig {
  return parseConfig({
    schemaVersion: 1,
    campaigns: [{
      id: "trail",
      titleKey: "tzgq.campaign.trail.title",
      progressMode: "solo",
      chapters: [{ id: "start", titleKey: "tzgq.campaign.trail.start", icon: "book", order: 1, pages: [{ id: "route", width: 220, height: 220, edges: [] }] }],
      quests: [node("ready")],
    }],
  });
}

export function node(id: string, patch: Partial<Quest> = {}): Quest {
  return {
    id,
    chapterId: "start",
    pageId: "route",
    x: 40,
    y: 40,
    titleKey: `tzgq.campaign.trail.${id === "ready" ? "ready" : id}`,
    descriptionKey: `tzgq.campaign.trail.${id === "ready" ? "ready_desc" : `${id}_desc`}`,
    icon: "book",
    shape: "normal",
    deps: [],
    depMode: "all",
    conditions: [{ id: "confirm", type: "checkmark" }],
    rewards: [],
    ...patch,
  };
}

export function withLang(config: QuestConfig): ValidateContext {
  const lang = structuredClone(sampleLang);
  for (const campaign of config.campaigns) {
    lang.en_US[campaign.titleKey] ??= campaign.id;
    lang.zh_CN[campaign.titleKey] ??= campaign.id;
    for (const chapter of campaign.chapters) {
      lang.en_US[chapter.titleKey] ??= chapter.id;
      lang.zh_CN[chapter.titleKey] ??= chapter.id;
    }
    for (const quest of campaign.quests) {
      lang.en_US[quest.titleKey] ??= quest.id;
      lang.en_US[quest.descriptionKey] ??= quest.id;
      lang.zh_CN[quest.titleKey] ??= quest.id;
      lang.zh_CN[quest.descriptionKey] ??= quest.id;
    }
  }
  return { lang, skin: prototypeSkin() };
}

/** Same files the web export downloads: `public/template/manifest.json`, not a directory walk. */
export function loadTemplate(): Map<string, Uint8Array> {
  const root = path.resolve("public/template");
  const list = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8")) as unknown;
  if (!Array.isArray(list) || list.some(entry => typeof entry !== "string")) {
    throw new Error("public/template/manifest.json 不是路径列表");
  }
  const map = new Map<string, Uint8Array>();
  for (const rel of list) {
    const abs = path.resolve(root, rel);
    const inside = abs === root || abs.startsWith(root + path.sep);
    if (!inside || !fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      throw new Error(`模板清单引用了缺失文件 ${rel}`);
    }
    map.set(rel, fs.readFileSync(abs));
  }
  return map;
}

export const loadPublicFrame = (source: string) => fs.promises.readFile(path.join("public", source));

export { loadSampleConfig };

/**
 * Returns a modal overlay in its pre-modal shape (shield first, then the overlay's own groups), so
 * structure tests can keep reading `controls[1].body`. See modalOverlay in src/export/detailUi.ts.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function unwrapModal<T extends { controls?: any[] }>(overlay: T): T {
  const [first, ...rest] = overlay.controls ?? [];
  if (!first) return overlay;
  const [name, shield] = Object.entries(first)[0] as [string, { inline_modal?: boolean; controls?: Record<string, { controls?: unknown[] }>[] }];
  if (!shield?.inline_modal) return overlay;
  const groups = shield.controls ?? [];
  const body = groups.find(group => "modal_content" in group)?.modal_content;
  return { ...overlay, controls: [{ [name]: { ...shield, controls: groups.filter(group => !("modal_content" in group)) } }, ...(body?.controls ?? []), ...rest] };
}
