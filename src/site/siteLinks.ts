import { message } from "../i18n/messages";
import { useEditor } from "../store/editorStore";

function text(key: string, args: Record<string, unknown> = {}) {
  return message(useEditor.getState().siteLocale, key, args);
}

export const REPOSITORY = "https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired";
export const DISCORD_INVITE = "https://discord.gg/dN8xkz7Quu";

export const THIRD_PARTY_NOTICES = `${REPOSITORY}/blob/main/NOTICE.md`;

export type SponsorId = "wechat" | "alipay";

export function sponsorOrder(locale: string, available: Record<SponsorId, boolean>): SponsorId[] {
  const preferred: SponsorId = locale === "zh_CN" ? "wechat" : "alipay";
  return available[preferred] ? [preferred] : [];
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
