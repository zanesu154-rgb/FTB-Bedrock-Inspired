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
  }} /><span>{uiText("状态栏")}</span></label>;
}

/** Bottom line of the canvas: cursor in page units, selection size, page size, edit language. */
export function CanvasStatusBar({ cursor, page }: { cursor?: { x: number; y: number }; page?: { width: number; height: number } }) {
  const selection = useEditor(state => state.selection);
  const editLocale = useEditor(state => state.editLocale);
  const shown = useStatusBarVisible();
  if (!shown) return null;
  const parts = [
    `${uiText("光标")} ${cursor ? `${Math.round(cursor.x)}, ${Math.round(cursor.y)}` : "—"}`,
    `${uiText("已选")} ${selectedIds(selection).length}`,
    ...(page ? [`${uiText("页面")} ${page.width}×${page.height}`] : []),
    `${uiText("编辑语言")} ${editLocale === "zh_CN" ? "中文" : "English"}`,
  ];
  return <div className="canvas-status-bar" data-status-bar>{parts.map(part => <span key={part}>{part}</span>)}</div>;
}
