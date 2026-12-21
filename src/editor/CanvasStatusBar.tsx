import { journalPageOverflow } from "./journalLines";
import { projectLabels } from "../i18n/registry";
import { useSyncExternalStore } from "react";
import { selectedIds, useEditor } from "../store/editorStore";
import { uiText } from "../ui/siteLanguage";

const KEY = "tzgq.statusBar";
const EVENT = "tzgq:status-bar";
const subscribe = (listener: () => void) => {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
};
const visible = () => localStorage.getItem(KEY) !== "hidden";

export function useStatusBarVisible() {
  return useSyncExternalStore(subscribe, visible, () => true);
}

export function StatusBarToggle() {
  const shown = useStatusBarVisible();
  return <label className="field-check"><input type="checkbox" checked={shown} onChange={event => {
    if (event.target.checked) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, "hidden");
    window.dispatchEvent(new Event(EVENT));
  }} /><span>{uiText("ui.statusBar")}</span></label>;
}

/** Bottom line of the canvas: cursor in page units, selection size, page size, preview language. */
export function CanvasStatusBar({ cursor, page }: { cursor?: { x: number; y: number }; page?: { width: number; height: number } }) {
  const selection = useEditor(state => state.selection);
  const locale = useEditor(state => state.locale);
  const journal = useEditor(state => state.skinId === "journal");
  const shown = useStatusBarVisible();
  if (!shown) return null;
  const parts = [
    `${uiText("ui.cursor")} ${cursor ? `${Math.round(cursor.x)}, ${Math.round(cursor.y)}` : "—"}`,
    `${uiText("ui.selected")} ${selectedIds(selection).length}`,
    ...(page ? [`${uiText("ui.page")} ${page.width}×${page.height}`] : []),
    ...(journal && page && journalPageOverflow(page) ? [uiText("ui.journalPageLimit")] : []),
    `${uiText("ui.previewLanguage")} ${projectLabels[locale]}`,
  ];
  return <div className="canvas-status-bar" data-status-bar>{parts.map(part => <span key={part}>{part}</span>)}</div>;
}
