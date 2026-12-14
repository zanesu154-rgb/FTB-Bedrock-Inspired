import { message } from "../i18n/messages";
import { useEditor } from "../store/editorStore";

function text(key: string, args: Record<string, unknown> = {}) {
  return message(useEditor.getState().siteLocale, key, args);
}

export const REPOSITORY = "https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired";
export const DISCORD_INVITE = "https://discord.gg/dN8xkz7Quu";
export const vercountScript = "https://cn.vercount.one/js";

export function vercountEnabled(flag = import.meta.env.VITE_ENABLE_VERCOUNT) {
  return flag === "1";
}

type VercountDocument = {
  querySelector(selector: string): unknown;
  createElement(tag: "script"): { src: string; defer: boolean; dataset: { vercount?: string } };
  body: { append(node: unknown): void };
};

/** Insert the visit counter once per page. Later calls, including opening the feedback dialog, do not add another copy. */
export function ensureVercount(doc: VercountDocument = document, enabled = vercountEnabled()) {
  if (!enabled || doc.querySelector("script[data-vercount]")) return;
  const script = doc.createElement("script");
  script.src = vercountScript;
  script.defer = true;
  script.dataset.vercount = "1";
  doc.body.append(script);
}

export function visitLabel(pv: string | null | undefined, uv: string | null | undefined) {
  if (!pv || !uv || !/^[1-9]\d*$/.test(pv) || !/^[1-9]\d*$/.test(uv)) return "";
  return text("ui.visits", { pv, uv });
}

export type SponsorId = "wechat" | "alipay";

export function sponsorOrder(locale: string, available: Record<SponsorId, boolean>): SponsorId[] {
  const preferred: SponsorId = locale === "zh_CN" ? "wechat" : "alipay";
  const rest: SponsorId = preferred === "wechat" ? "alipay" : "wechat";
  return [preferred, rest].filter(id => available[id]);
}

export function issueLink(template: "bug.yml" | "feature.yml", fields: Record<string, string> = {}) {
  const url = new URL(`${REPOSITORY}/issues/new`);
  url.searchParams.set("template", template);
  for (const [key, value] of Object.entries(fields)) url.searchParams.set(key, value);
  return url.toString();
}

export function diagnosticLines(info: { version: string; browser: string; language: string; target: string }) {
  return [
    text("ui.diagnosticVersion", info),
    text("ui.diagnosticBrowser", info),
    text("ui.diagnosticLanguage", info),
    text("ui.diagnosticTarget", info),
  ].join("\n");
}
