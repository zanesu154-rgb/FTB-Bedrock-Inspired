import { useEffect, useRef, useState } from "react";
import { SITE_KEY } from "./config";
import { c } from "./Catalog";

type Widget = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
let loading: Promise<Widget> | undefined;
function load() {
  return (loading ??= new Promise<Widget>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://js.hcaptcha.com/1/api.js?render=explicit";
    script.onload = () => resolve((window as unknown as { hcaptcha: Widget }).hcaptcha);
    script.onerror = () => {
      loading = undefined;
      reject(Error());
    };
    document.head.append(script);
  }));
}
export function Captcha({ set }: { set: (token: string) => void }) {
  const el = useRef<HTMLDivElement>(null),
    [failed, fail] = useState(false);
  useEffect(() => {
    let active = true,
      remove: (() => void) | undefined;
    load()
      .then((widget) => {
        if (!active) return;
        const id = widget.render(el.current!, {
          sitekey: SITE_KEY,
          size: el.current!.clientWidth < 310 ? "compact" : "normal",
          callback: set,
          "expired-callback": () => set(""),
          "error-callback": () => {
            set("");
            fail(true);
          },
        });
        remove = () => widget.remove(id);
      })
      .catch(() => {
        if (active) fail(true);
      });
    return () => {
      active = false;
      remove?.();
    };
  }, [set]);
  return (
    <>
      <div ref={el} />
      {failed && <p role="alert">{c("failed")}</p>}
    </>
  );
}
