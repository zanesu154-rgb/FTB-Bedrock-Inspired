import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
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

export function TouchActions({ stage, ids, link, connect, anchor, children }: {
  anchor?: { x: number; y: number }; children?: ReactNode;
  stage: RefObject<HTMLDivElement | null>; ids: string[]; link: boolean; connect: (id: string) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const { detail, frame } = useContext(TouchGraph);
  const id = ids[0];
  const docked = !!frame && !link && !anchor && ids.length === 1;
  useLayoutEffect(() => {
    const node = stage.current, el = bar.current;
    if (!node || !el) return;
    const port = node.closest(".package-viewport")!;
    const place = () => {
      const p = port.getBoundingClientRect(), g = node.getBoundingClientRect();
      if (docked) {
        el.style.visibility = "visible";
        el.style.left = p.left + 8 + "px";
        el.style.top = Math.max(p.top, p.bottom - el.offsetHeight - 28) + "px";
        return;
      }
      const matrix = anchor && node.querySelector<SVGSVGElement>(".quest-map-svg")?.getScreenCTM();
      const point = matrix && new DOMPoint(anchor.x, anchor.y).matrixTransform(matrix);
      const r = link ? g : point ? new DOMRect(point.x - 12, point.y - 12, 24, 24)
        : node.querySelector('[data-quest="' + CSS.escape(id) + '"]')?.getBoundingClientRect();
      if (!r) return;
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
  if ((!id && !anchor && !link) || detail) return null;
  const store = useEditor.getState();
  const chain = (axis: "x" | "y") => {
    if (!store.generateChain(1, axis, id)) store.notifyPlacement();
  };
  return createPortal(<div ref={bar} className="touch-actions" data-docked={docked || undefined} role={link ? "status" : "toolbar"}>
    {link ? uiText("ui.touch.link") : children ?? <>
      {ids.length === 1 && <>
        <button aria-label={uiText("ui.touch.connect")} onClick={() => connect(id)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
            <circle cx="3" cy="12" r="2" /><path d="M5 12h3V4h3" /><circle cx="13" cy="4" r="2" />
          </svg> {!docked && uiText("ui.touch.connect")}
        </button>
        {docked ? <>
          <button aria-label={uiText("ui.successor")} onClick={() => chain("x")}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <rect x="1" y="7" width="6" height="6" rx="1"/><path d="M7 10h12m-4-4v8"/>
            </svg>
          </button>
          <button aria-label={uiText("ui.delete")} onClick={store.deleteSelection}>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
              <path d="M3 5h14M7 5V2h6v3M5 5l1 13h8l1-13M8 8v7m4-7v7"/>
            </svg>
          </button>
        </> : <>
          <button onClick={() => chain("x")}>+{uiText("ui.successor")}</button>
          <button onClick={() => chain("y")}>+{uiText("ui.branch")}</button>
          <button onClick={() => window.dispatchEvent(new Event("tzgq:edit-detail"))}>{uiText("ui.touch.detail")}</button>
        </>}
      </>}
      {!docked && <>
        <button onClick={store.copyNodes}>{uiText("ui.copy")}</button>
        <button onClick={store.deleteSelection}>{uiText("ui.delete")}</button>
      </>}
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
