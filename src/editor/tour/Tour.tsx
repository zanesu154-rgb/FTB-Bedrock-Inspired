import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { demoFrame, stepEvent } from "./demo";
import { steps } from "./steps";
import "./tour.css";

const seenKey = "btb.tour.v1.seen";
const replay = "btb:tour";
let seen = false;
function hasSeen() {
  try { return seen || !!localStorage.getItem(seenKey); } catch { return seen; }
}
const media = "(min-width: 1101px) and (pointer: fine)";
function subscribe(change: () => void) {
  const query = matchMedia(media);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}
const useDesktop = () => useSyncExternalStore(subscribe, () => !demoFrame && matchMedia(media).matches);

export function TourEntry() {
  if (!useDesktop()) return null;
  return <button onClick={event => {
    const menu = event.currentTarget.closest("details");
    if (menu) { menu.open = false; menu.querySelector("summary")?.focus(); }
    window.dispatchEvent(new Event(replay));
  }}>{uiText("新手引导")}</button>;
}

export function Tour() {
  const desktop = useDesktop();
  const corrupt = useEditor(state => state.corrupt);
  return desktop && !corrupt ? <Guide /> : null;
}

function Guide() {
  const [phase, setPhase] = useState<"prompt" | "running" | "closed" | "error">("closed");
  const [index, setIndex] = useState(0);
  const direction = useRef(1);
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const hole = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState("");
  const siteLocale = useEditor(state => state.siteLocale);
  const step = steps[index];
  const running = phase === "running";
  const start = () => {
    direction.current = 1;
    setIndex(0);
    setVisible("");
    setPhase("running");
  };
  const close = () => {
    if (phase !== "error") {
      seen = true;
      try { localStorage.setItem(seenKey, "1"); } catch { /* session only */ }
    }
    setPhase("closed");
  };
  function move(delta: number) {
    direction.current = delta;
    if (!steps[index + delta]) return close();
    setIndex(index + delta);
  }

  useEffect(() => {
    let timer: number;
    function prompt() {
      if (hasSeen()) return;
      if (document.querySelector("dialog[open]")) timer = window.setTimeout(prompt, 300);
      else setPhase("prompt");
    }
    prompt();
    window.addEventListener(replay, start);
    return () => { clearTimeout(timer); window.removeEventListener(replay, start); };
  }, []);
  const open = phase !== "closed";
  useEffect(() => {
    const el = dialog.current;
    if (!open || !el) return;
    el.showModal();
    return () => el.close();
  }, [open]);

  useEffect(() => {
    if (!running) return;
    const iframe = frame.current!;
    const panel = bubble.current!;
    const outline = hole.current!;
    let animation = 0;
    let prepared = false;
    let mounted = false;
    let previous = "";
    let observing = false;
    let settled = false;
    // Keep the last aperture intact until the new target is stable.
    const first = outline.hidden;
    const resize = new ResizeObserver(schedule);
    const child = iframe.contentWindow!;
    function schedule() {
      if (!animation) animation = requestAnimationFrame(update);
    }
    let deadline = performance.now() + 15000;
    // The iframe has its own viewport, native dialogs and focus. The outer
    // modal owns all input and uses the same CSS pixels as the frame.
    function update() {
      animation = 0;
      const doc = iframe.contentDocument;
      if (doc?.body?.dataset.tourError) { setPhase("error"); return; }
      const shell = doc?.querySelector<HTMLElement>("[data-demo-step]");
      if (!mounted && shell) {
        mounted = true;
        deadline = performance.now() + 3000;
        iframe.contentWindow?.dispatchEvent(new CustomEvent(stepEvent, { detail: step.id }));
      }
      if (!mounted && performance.now() > deadline) { setPhase("error"); return; }
      if (shell?.dataset.demoStep === step.id && doc) {
        const find = (id: string) => doc.querySelector<HTMLElement>('[data-tour="' + id + '"]');
        if (!prepared) {
          if (step.id === "file") find("file")?.closest("details")?.setAttribute("open", "");
          if (step.id === "export") find("open-export")?.click();
          if (step.id === "conditions" || step.id === "rewards") find(step.id)?.setAttribute("open", "");
          if (step.id === "link") {
            const source = find("link-source");
            if (source) {
              const pos = source.getBoundingClientRect();
              source.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, clientX: pos.right, clientY: pos.top }));
              prepared = true;
            }
          } else prepared = true;
        }
        const target = find(step.id);
        if (target && target.getClientRects().length) {
          if (!previous) target.scrollIntoView({
            block: target.offsetHeight > innerHeight * 0.7 ? "start" : "center", inline: "nearest",
          });
          if (!observing) {
            observing = true;
            resize.observe(target);
            resize.observe(panel);
            child.addEventListener("scroll", schedule, true);
          }
          const box = target.getBoundingClientRect();
          const left = Math.max(0, box.left), top = Math.max(0, box.top);
          const right = Math.min(innerWidth, box.right), bottom = Math.min(innerHeight, box.bottom);
          const key = [left, top, right, bottom, innerWidth, innerHeight, panel.offsetHeight].join();
          if (right > left && bottom > top) {
            const stable = previous === key;
            previous = key;
            if (settled && stable) return;
            // During the handoff both the aperture and the dimming shadow
            // follow one CSS box. Live resize/scroll corrections are immediate.
            if (settled || (stable && (first || !panel.getAnimations().length))) {
              outline.dataset.moving = String(!settled && !first);
              Object.assign(outline.style, { left: left + "px", top: top + "px",
                width: right - left + "px", height: bottom - top + "px" });
              outline.hidden = false;
              if (outline.getAnimations().length) {
                schedule();
                return;
              }
              outline.dataset.moving = "false";
              const w = panel.offsetWidth, h = panel.offsetHeight;
              const x = right + w + 24 < innerWidth ? right + 12 : left > w + 24 ? left - w - 12 : (innerWidth - w) / 2;
              const y = bottom + h + 24 < innerHeight ? bottom + 12 : top > h + 24 ? top - h - 12 : top;
              panel.style.left = x + "px";
              panel.style.top = Math.max(12, Math.min(innerHeight - h - 12, y)) + "px";
              // Commit the new bubble and aperture in one frame, even without motion.
              if (!settled) flushSync(() => setVisible(step.id));
              settled = true;
              return;
            }
          }
        }
      }
      if (!settled && performance.now() > deadline) { move(direction.current); return; }
      schedule();
    }

    window.addEventListener("resize", schedule);
    window.addEventListener("scroll", schedule, true);
    schedule();
    return () => {
      resize.disconnect();
      window.removeEventListener("resize", schedule);
      window.removeEventListener("scroll", schedule, true);
      child.removeEventListener("scroll", schedule, true);
      cancelAnimationFrame(animation);
    };
  }, [running, step]);

  useEffect(() => {
    if (visible && running) bubble.current?.querySelector<HTMLButtonElement>(".primary")?.focus();
  }, [visible, running]);

  if (!open) return null;
  const loading = running && visible !== step.id;
  const displayed = loading && visible ? steps.findIndex(item => item.id === visible) : index;
  return <dialog ref={dialog} className="tour-dialog" data-running={running} aria-label={uiText("新手引导")}
    onCancel={event => { event.preventDefault(); close(); }}
    onKeyDown={event => event.stopPropagation()}>
    {running && <>
      <iframe ref={frame} name="btb-tour-demo" src={location.pathname} inert tabIndex={-1} title={uiText("新手引导")} />
      {!visible && <div className="tour-loading" />}
      <div ref={hole} className="tour-hole" hidden />
    </>}
    <div className="tour-bubble" lang={siteLocale.replace("_", "-")} data-waiting={loading && !!visible} ref={bubble} data-step={loading ? undefined : visible || undefined}>
      <div aria-live="polite">
        {phase === "prompt" ? <><strong>{uiText("要不要看引导？")}</strong><p>{uiText("我们会用示例项目演示，你的项目会保持原样。")}</p></>
          : phase === "error" ? uiText("示例加载失败，请稍后重试。")
          : !visible ? uiText("正在载入示例…") : <><strong>{displayed + 1}/{steps.length}</strong><p>{uiText(steps[displayed].text)}</p></>}
      </div>
      <div className="tour-controls">
        <button onClick={close}>{uiText("跳过")}</button>
        {running && <button disabled={!index || loading} onClick={() => move(-1)}>{uiText("上一步")}</button>}
        <button className="primary" disabled={loading} onClick={() => running ? move(1) : start()}>
          {uiText(!running ? "开始" : displayed + 1 === steps.length ? "完成" : "下一步")}
        </button>
      </div>
    </div>
  </dialog>;
}
