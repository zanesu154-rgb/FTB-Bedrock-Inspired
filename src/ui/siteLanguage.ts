import { useEditor } from "../store/editorStore";
import { message } from "../i18n/messages";

export function uiText(key: string, locale = useEditor.getState().siteLocale) {
  // Captions may also receive already formatted messages and identifiers.
  return /^(ui|tour|locale)\./.test(key) ? message(locale, key) : key;
}
