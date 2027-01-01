/** The manual has its own, smaller set of languages (docs/spec/user-manual.md). Others read English. */
export const LANGUAGES = {
  zh_CN: { path: "zh", html: "zh-CN" },
  en_US: { path: "en", html: "en" },
} as const;
export type Locale = keyof typeof LANGUAGES;
export const ISSUES = "https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired/issues/new";
export const DISCORD = "https://discord.gg/dN8xkz7Quu";
