import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { UiTexture, type Texture } from "./UiTexture";

type Props = {
  children: (port: RefObject<HTMLDivElement | null>) => ReactNode;
  style: CSSProperties;
  horizontal: boolean;
  thickness: number;
  texture?: Texture;
  alpha?: CSSProperties["opacity"];
};

// Vanilla ui_common.json, scroll_view_control.scroll_speed (GUI units).
const step = 15;

export function PreviewScroll({ children, style, horizontal, thickness, texture, alpha }: Props) {
  const portRef = useRef<HTMLDivElement>(null);
  // Scrolling should only move the thumbs, not redraw the quest tree.
  const content = useMemo(() => children(portRef), [children]);
  const [size, setSize] = useState({ w: 0, h: 0, width: 0, height: 0, x: 0, y: 0 });
  useLayoutEffect(() => {
    const port = portRef.current!;
    const measure = () => setSize({
      w: port.clientWidth, h: port.clientHeight, width: port.scrollWidth, height: port.scrollHeight,
      x: port.scrollLeft, y: port.scrollTop,
    });
    const observer = new ResizeObserver(measure);
    observer.observe(port);
    for (const child of port.children) observer.observe(child);
    // Touch gestures stay native. Pan blank canvas space with the primary mouse button.
    const pan = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0 || event.target !== port) return;
      const rect = port.getBoundingClientRect();
      const x = port.scrollLeft, y = port.scrollTop;
      port.setPointerCapture(event.pointerId);
      const move = (next: PointerEvent) => {
        if (horizontal) port.scrollLeft = x - (next.clientX - event.clientX) * port.clientWidth / rect.width;
        port.scrollTop = y - (next.clientY - event.clientY) * port.clientHeight / rect.height;
      };
      port.addEventListener("pointermove", move);
      port.addEventListener("lostpointercapture", () => port.removeEventListener("pointermove", move), { once: true });
    };
    port.addEventListener("pointerdown", pan);
    port.addEventListener("scroll", measure);
    measure();
    return () => {
      observer.disconnect();
      port.removeEventListener("pointerdown", pan);
      port.removeEventListener("scroll", measure);
    };
  }, [horizontal]);
  const vertical = size.height > size.h;
  const across = horizontal && size.width > size.w;
  function bar(y: boolean) {
    const viewport = y ? size.h : size.w;
    const content = y ? size.height : size.width;
    const range = content - viewport;
    const length = viewport - (vertical && across ? thickness : 0);
    const track = length - 2 * thickness;
    if (track <= 0) return null;
    const thumb = Math.min(track, Math.max(thickness, track * viewport / content));
    const travel = track - thumb;
    const position = thickness + travel * (y ? size.y : size.x) / range;
    const dimensions = (length: number) => y ? { width: thickness, height: length } : { width: length, height: thickness };
    const axis = y ? "scrollTop" : "scrollLeft";
    const property = y ? "top" : "left";
    return <div className="game-scrollbar" data-axis={y ? "y" : "x"}
      style={{ ...dimensions(length), ...(y ? { top: 0 } : { left: 0 }) }}
      onWheel={event => {
        const port = portRef.current!;
        port[axis] += (y ? event.deltaY : event.deltaX || event.deltaY);
      }}>
      {[-1, 1].map(direction => <button key={direction} type="button"
        aria-label={y ? direction < 0 ? "↑" : "↓" : direction < 0 ? "←" : "→"}
        style={{ ...dimensions(thickness), [property]: direction < 0 ? 0 : length - thickness }}
        onClick={() => { portRef.current![axis] += direction * step; }}>
        <svg viewBox="0 0 10 10" style={{ transform: `rotate(${(y ? 0 : -90) + (direction < 0 ? 180 : 0)}deg)` }}>
          <path d="M1 3H9L5 8Z" fill="currentColor" />
        </svg>
      </button>)}
      <div className="game-thumb" style={{ ...dimensions(thumb), [property]: position }}
        onPointerDown={event => {
          if (event.button !== 0 || !travel) return;
          const handle = event.currentTarget;
          const port = portRef.current!;
          const coordinate = y ? "clientY" : "clientX";
          const start = event[coordinate], offset = port[axis];
          const scale = handle.getBoundingClientRect()[y ? "height" : "width"] / thumb;
          handle.setPointerCapture(event.pointerId);
          handle.onpointermove = move => {
            if (move.pointerId === event.pointerId) port[axis] = offset + (move[coordinate] - start) * range / (travel * scale);
          };
          handle.onlostpointercapture = () => { handle.onpointermove = null; };
        }}>
        {texture && <div style={{ opacity: alpha }}><UiTexture texture={texture} {...dimensions(thumb)} /></div>}
      </div>
    </div>;
  }
  return <>
    {content}
    <div className="preview-scroll-frame" style={style}>
      {vertical && bar(true)}
      {across && bar(false)}
    </div>
  </>;
}
