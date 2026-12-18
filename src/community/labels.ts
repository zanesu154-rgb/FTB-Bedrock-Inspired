import { siteLanguages } from "../i18n/registry";
import { uiText as t } from "../i18n/messages";
import { licenses } from "./api";
export const c = (key: string, args?: Record<string, unknown>) => t("community." + key, args);
export const languageName = (id: string) => siteLanguages.find((row) => row.id === id)?.label || id;
export const licenseName = (id: string) =>
  id === licenses[0] ? c("play") : id === licenses[1] ? c("credit") : id;
