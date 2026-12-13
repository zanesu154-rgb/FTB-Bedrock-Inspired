import { useState } from "react";
import { uiText } from "../ui/siteLanguage";

export function usePickerSelection(primary: string, alternatives: readonly string[], limit: number) {
  const [ids, setIds] = useState(() => [...new Set([primary, ...alternatives].filter(Boolean))]);
  const [multiple, setMultiple] = useState(alternatives.length > 0);
  function toggleMultiple(enabled: boolean) {
    if (!enabled && ids.length > 1) {
      if (!window.confirm(uiText("ui.turningOffMultipleSelectionKeepsTheFirstSelection"))) return;
      setIds(ids.slice(0, 1));
    }
    setMultiple(enabled);
  }
  function pick(id: string) {
    setIds(current => !multiple ? [id] : current.includes(id) ? current.filter(other => other !== id) :
      current.length < limit ? [...current, id] : current);
  }
  return { ids, multiple, toggleMultiple, pick };
}
