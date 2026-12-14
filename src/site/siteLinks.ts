import { message } from "../i18n/messages";
import { useEditor } from "../store/editorStore";

function text(key: string, args: Record<string, unknown> = {}) {
  return message(useEditor.getState().siteLocale, key, args);
}

export const REPOSITORY = "https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired";
/** Empty until the author provides a permanent invite. The menu hides the button. */
export const DISCORD_INVITE = "";
export const vercountScript = "https://cn.vercount.one/js";

export function vercountEnabled(flag = import.meta.env.VITE_ENABLE_VERCOUNT) {
  return flag === "1";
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
