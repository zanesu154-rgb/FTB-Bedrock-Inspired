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

export function loadTemplate(): Map<string, Uint8Array> {
  const root = path.resolve("public/template");
  const map = new Map<string, Uint8Array>();
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const abs = path.join(dir, name);
      const rel = path.relative(root, abs).split(path.sep).join("/");
      if (rel === "manifest.json") continue;
      if (fs.statSync(abs).isDirectory()) walk(abs);
      else map.set(rel, fs.readFileSync(abs));
    }
  };
  walk(path.join(root, "Quests_BP"));
  walk(path.join(root, "Quests_RP"));
  return map;
}

export const loadPublicFrame = (source: string) => fs.promises.readFile(path.join("public", source));

export { loadSampleConfig };
