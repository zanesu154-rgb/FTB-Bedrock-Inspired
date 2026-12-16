import { useState } from "react";
import { message } from "../i18n/messages";
import { useEditor } from "../store/editorStore";
import { uiText } from "./siteLanguage";

export type SiteNotice = { key: string; args?: Record<string, unknown>; error?: string };

export function useSiteNotice() {
  const locale = useEditor(state => state.siteLocale);
  const [notice, setNotice] = useState<SiteNotice>();
  const text = notice ? message(locale, notice.key, notice.args) : "";
  return [notice?.error ? text + " · " + uiText(notice.error, locale) : text, setNotice] as const;
}

// Some validators return a fully formatted error without a translation key.
// Keep async results tied to the language in which the operation started.
export function useTransientError() {
  const locale = useEditor(state => state.siteLocale);
  const [error, setError] = useState<{ locale: string; text: string }>();
  if (error && error.locale !== locale) setError(undefined);
  return [error?.locale === locale ? error.text : "", (text: string | null) =>
    setError(text ? { locale, text } : undefined)] as const;
}
