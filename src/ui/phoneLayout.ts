import { useLayoutEffect, useState } from "react";

export type Phone = "portrait" | "landscape" | undefined;

function orientation(width: number, height: number, touch: boolean): Phone {
  if (width <= height) return width <= 600 ? "portrait" : undefined;
  return touch && height <= 500 ? "landscape" : undefined;
}

export function usePhoneLayout(touch: boolean) {
  const [layout, setLayout] = useState(() => ({
    phone: orientation(innerWidth, innerHeight, touch), keyboard: false, visible: innerHeight,
  }));
  useLayoutEffect(() => {
    let timer: number;
    let width = innerWidth;
    let height = innerHeight;
    const update = () => {
      const field = document.activeElement;
      const editing = field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement;
      const visible = Math.min(innerHeight, window.visualViewport?.height ?? innerHeight);
      // resizes-content can change the orientation media query without a rotation.
      if (width !== innerWidth || !editing) height = innerHeight;
      width = innerWidth;
      height = Math.max(height, innerHeight);
      const phone = orientation(width, height, touch);
      const keyboard = editing && phone === "portrait" && height - visible > 100;
      setLayout(last => last.phone === phone && last.keyboard === keyboard && last.visible === visible
        ? last : { phone, keyboard, visible });
      clearTimeout(timer);
      if (editing && phone) {
        timer = window.setTimeout(() => {
          if (document.activeElement === field) field.scrollIntoView({ block: "nearest", inline: "nearest" });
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
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", blur);
    };
  }, [touch]);
  return layout;
}
