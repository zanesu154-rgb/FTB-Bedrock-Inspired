import { useLayoutEffect, useState } from "react";

export type Phone = "portrait" | "landscape" | undefined;

function orientation(width: number, height: number, touch: boolean): Phone {
  if (width <= height) return width <= 600 ? "portrait" : undefined;
  return touch && height <= 500 ? "landscape" : undefined;
}

export function usePhoneLayout(touch: boolean) {
  const [layout, setLayout] = useState(() => ({
    phone: orientation(innerWidth, innerHeight, touch), keyboard: false, visible: innerHeight, full: innerHeight,
  }));
  useLayoutEffect(() => {
    let timer: number;
    let settle: number;
    let width = innerWidth;
    let height = innerHeight;
    const update = () => {
      const field = document.activeElement;
      const editing = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
      // Zooming in makes the visual viewport smaller, but it does not cover any of the page.
      const view = window.visualViewport;
      const visible = Math.min(innerHeight, view ? Math.round(view.height * view.scale) : innerHeight);
      // resizes-content can change the orientation media query without a rotation.
      clearTimeout(settle);
      if (width !== innerWidth || innerHeight >= height || !editing && !touch) height = innerHeight;
      // A field loses focus before its keyboard has closed. Accept a shorter window only once it stays that way.
      else if (!editing) settle = window.setTimeout(() => { height = innerHeight; update(); }, 500);
      width = innerWidth;
      const phone = orientation(width, height, touch);
      // Inline detail fields are portalled to body, but still belong to the canvas.
      const canvasField = editing && field.closest(".canvas-content, .detail-editor");
      const keyboard = editing && !canvasField && !!field.closest(".bottom-panel, .modal-root") &&
        phone === "portrait" && height - visible > 100;
      setLayout(last => last.phone === phone && last.keyboard === keyboard && last.visible === visible && last.full === height
        ? last : { phone, keyboard, visible, full: height });
      clearTimeout(timer);
      if (editing && phone) {
        timer = window.setTimeout(() => {
          if (document.activeElement !== field) return;
          field.scrollIntoView({ block: "nearest", inline: "nearest" });
          if (field.closest(".detail-editor")) {
            const port = document.querySelector<HTMLElement>(".package-viewport[data-fit-detail]");
            if (!port) return;
            const rect = field.getBoundingClientRect();
            const area = port.getBoundingClientRect();
            const bottom = Math.min(area.bottom, visible);
            if (rect.top < area.top) port.scrollTop += rect.top - area.top;
            else if (rect.bottom > bottom) port.scrollTop += Math.min(rect.top - area.top, rect.bottom - bottom);
          }
        }, 150);
      }
    };
    // Focus can pass directly between fields while the keyboard stays open.
    const blur = () => {
      clearTimeout(timer);
      timer = window.setTimeout(update, 150);
    };
    update();
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", blur);
    return () => {
      clearTimeout(timer);
      clearTimeout(settle);
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", blur);
    };
  }, [touch]);
  return layout;
}
