import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useEditor } from "../store/editorStore";
import { uiText } from "../i18n/messages";
import "./touchGraph.css";

const defaults = { touch: false, multi: false, taskFit: false, frame: undefined as { width: number; height: number } | undefined, detail: false, fit: false };
export const TouchGraph = createContext(defaults);
export function useTouchTools(page: string) {
  const [touch, setTouch] = useState(false);
  const [multi, setMulti] = useState(false);
  useEffect(() => {
    const change = (e: PointerEvent) => {
      if (e.isTrusted && e.pointerType) setTouch(e.pointerType === "touch");
    };
    window.addEventListener("pointerdown", change, true);
    return () => window.removeEventListener("pointerdown", change, true);
  }, []);
  useEffect(() => setMulti(false), [page]);
  return { touch, multi, setMulti };
}

export function TouchActions({ stage, ids, link, connect }: {
  stage: RefObject<HTMLDivElement | null>; ids: string[]; link: boolean; connect: (id: string) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const { detail } = useContext(TouchGraph);
  const id = ids[0];
  useLayoutEffect(() => {
    const node = stage.current, el = bar.current;
    if (!node || !el) return;
    const port = node.closest(".package-viewport")!;
    const place = () => {
      const target = node.querySelector('[data-quest="' + CSS.escape(id) + '"]');
      if (!target) return;
      const r = target.getBoundingClientRect(), p = port.getBoundingClientRect();
      const g = node.getBoundingClientRect();
      const top = Math.max(g.top, p.top), bottom = Math.min(g.bottom, p.bottom);
      el.style.visibility = link || (r.bottom > top && r.top < bottom && r.right > Math.max(g.left,p.left) && r.left < Math.min(g.right,p.right)) ? "visible" : "hidden";
      el.style.maxWidth = p.width + "px";
      el.style.left = Math.max(p.left, Math.min(r.left + (r.width - el.offsetWidth)/2, p.right - el.offsetWidth)) + "px";
      el.style.top = (link ? top : r.top - el.offsetHeight - 6 >= top ? r.top - el.offsetHeight - 6 :
        Math.min(bottom - el.offsetHeight, r.bottom + 6)) + "px";
    };
    const observer = new ResizeObserver(place);
    observer.observe(port);
    observer.observe(el);
    window.addEventListener("scroll", place, true);
    place();
    return () => { observer.disconnect(); window.removeEventListener("scroll", place, true); };
  });
  if (!id || detail) return null;
  const store = useEditor.getState();
  const chain = (axis: "x" | "y") => {
    if (!store.generateChain(1, axis, id)) store.notifyPlacement();
  };
  return createPortal(<div ref={bar} className="touch-actions" role={link ? "status" : "toolbar"}>
    {link ? uiText("ui.touch.link") : <>
      {ids.length === 1 && <>
        <button onClick={() => connect(id)}>{uiText("ui.touch.connect")}</button>
        <button onClick={() => chain("x")}>+{uiText("ui.successor")}</button>
        <button onClick={() => chain("y")}>+{uiText("ui.branch")}</button>
        <button onClick={() => window.dispatchEvent(new Event("tzgq:edit-detail"))}>{uiText("ui.touch.detail")}</button>
      </>}
      <button onClick={store.copyNodes}>{uiText("ui.copy")}</button>
      <button onClick={store.deleteSelection}>{uiText("ui.delete")}</button>
    </>}
  </div>, document.body);
}

let hinted = false;
export function TouchFitHint({ stage }: { stage: RefObject<HTMLDivElement | null> }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = stage.current?.querySelector("[data-quest]");
    if (!node || hinted) return;
    const width = node.getBoundingClientRect().width;
    if (!width || width >= 32) return;
    try {
      if (sessionStorage.getItem("tzgq.touchZoomHint")) return;
      sessionStorage.setItem("tzgq.touchZoomHint", "1");
    } catch { /* in-memory fallback */ }
    hinted = true;
    setVisible(true);
    const timer = setTimeout(() => setVisible(false), 4500);
    return () => clearTimeout(timer);
  }, [stage]);
  const host = stage.current?.closest(".canvas-content");
  return visible && host ? createPortal(<div className="canvas-status-bar" role="status">{uiText("ui.touch.hint")}</div>, host) : null;
}
