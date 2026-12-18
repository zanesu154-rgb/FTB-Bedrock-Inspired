import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import { fitMiddle, observeLabel, useTextHint } from "./MiddleText";

// Keep the native control, option labels, keyboard navigation and popup intact.
// Only replace the closed face when its selected text would clip.
export function MiddleSelect(props: ComponentPropsWithoutRef<"select">) {
  const ref = useRef<HTMLSelectElement>(null);
  const hint = useTextHint(ref);
  const last = useRef("");
  useLayoutEffect(() => {
    const el = ref.current!;
    function paint() {
      const text = el.selectedOptions[0]?.label ?? "";
      const css = getComputedStyle(el);
      const font = [css.fontStyle, css.fontWeight, css.fontSize, css.fontFamily].join(" ");
      const width = el.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 16;
      const key = JSON.stringify([text, width, el.clientHeight, font, css.color, props.title]);
      if (last.current === key) return;
      last.current = key;
      const short = width > 0 ? fitMiddle(text, width, font) : text;
      if (!props.title && el.title !== text) el.title = text;
      if (short === text) {
        el.removeAttribute("data-middle");
        el.style.removeProperty("--selected-label");
        return;
      }
      const image = document.createElement("canvas");
      const scale = window.devicePixelRatio || 1;
      image.width = Math.ceil(width * scale);
      image.height = Math.ceil(el.clientHeight * scale);
      const ctx = image.getContext("2d");
      if (!ctx) return;
      ctx.scale(scale, scale);
      ctx.font = font;
      ctx.fillStyle = css.color;
      ctx.textBaseline = "middle";
      ctx.fillText(short, 0, el.clientHeight / 2);
      el.style.setProperty("--selected-label", `url(${image.toDataURL()}) left center / ${width}px 100% no-repeat content-box`);
      el.dataset.middle = "";
    }
    const disconnect = observeLabel(el, paint);
    el.addEventListener("change", paint);
    return () => {
      disconnect();
      el.removeEventListener("change", paint);
    };
  }, [props.value, props.children, props.title]);
  return <><select {...props} ref={ref} />{hint}</>;
}
