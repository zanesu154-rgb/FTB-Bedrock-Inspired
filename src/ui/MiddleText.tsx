import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

const cache = new Map<string, string>();
let context: CanvasRenderingContext2D | null;
export function fitMiddle(text: string, width: number, font: string) {
  if (!width) return text;
  const key = JSON.stringify([font, width, text]);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  context ??= document.createElement("canvas").getContext("2d");
  if (!context) return text;
  context.font = font;
  const measure = (s: string) => context!.measureText(s).width;
  let result = text;
  if (measure(text) > width + 0.5) {
    const units = Array.from(text);
    let lo = 0, hi = units.length;
    const candidate = (n: number) => units.slice(0, Math.ceil(n / 2)).join("") + "…" +
      units.slice(units.length - Math.floor(n / 2)).join("");
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (measure(candidate(mid)) <= width) lo = mid;
      else hi = mid;
    }
    result = candidate(lo);
  }
  if (cache.size >= 1024) cache.delete(cache.keys().next().value!);
  cache.set(key, result);
  return result;
}

// A single font/theme subscription serves the entire outline and all native selects.
const labels = new Set<() => void>();
let theme: MutationObserver | undefined;
function refresh() {
  cache.clear();
  labels.forEach(update => update());
}

export function observeLabel(el: HTMLElement, update: () => void) {
  if (!labels.size) {
    theme = new MutationObserver(refresh);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-font", "data-theme", "style"] });
    document.fonts?.addEventListener("loadingdone", refresh);
  }
  labels.add(update);
  const resize = new ResizeObserver(update);
  resize.observe(el);
  update();
  return () => {
    resize.disconnect();
    labels.delete(update);
    if (!labels.size) {
      theme?.disconnect();
      document.fonts?.removeEventListener("loadingdone", refresh);
    }
  };
}

export function useTextHint(ref: RefObject<HTMLElement | null>) {
  const [tip, setTip] = useState<{ y: number; text: string }>();
  useLayoutEffect(() => {
    const el = ref.current!;
    let delay: number, hide: number;
    const stop = () => clearTimeout(delay);
    const start = (event: PointerEvent) => {
      if (event.pointerType !== "touch" || !el.title) return;
      stop();
      delay = window.setTimeout(() => {
        setTip({ y: event.clientY, text: el.title });
        clearTimeout(hide);
        hide = window.setTimeout(() => setTip(undefined), 2500);
      }, 500);
    };
    el.addEventListener("pointerdown", start);
    const ends = ["pointerup", "pointermove", "pointercancel"];
    ends.forEach(name => el.addEventListener(name, stop));
    return () => {
      stop();
      clearTimeout(hide);
      el.removeEventListener("pointerdown", start);
      ends.forEach(name => el.removeEventListener(name, stop));
    };
  }, [ref]);
  return tip && createPortal(<div className="middle-tip" role="tooltip"
    style={tip.y > innerHeight / 2 ? { bottom: innerHeight - tip.y + 20 } : { top: tip.y + 20 }}>{tip.text}</div>,
    ref.current?.closest("dialog") ?? document.body);
}

export function MiddleText({ children: text }: { children: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [value, setValue] = useState(text);
  const hint = useTextHint(ref);
  useLayoutEffect(() => {
    const el = ref.current!;
    return observeLabel(el, () => {
      const css = getComputedStyle(el);
      setValue(fitMiddle(text, el.clientWidth, [css.fontStyle, css.fontWeight, css.fontSize, css.fontFamily].join(" ")));
    });
  }, [text]);
  return <span className="middle-text" ref={ref} title={text} aria-label={text}>{value}{hint}</span>;
}
