import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { demoFrame } from "./demo";
import { chapters } from "./steps";
import "./tour.css";

const seenKey = "btb.tour.v1.seen";
const replay = "btb:tour";
let seen = false;
function hasSeen() {
  try {
    return seen || !!localStorage.getItem(seenKey);
  } catch {
    return seen;
  }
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
  return (
    <button
      onClick={(event) => {
        const menu = event.currentTarget.closest("details");
        if (menu) {
          menu.open = false;
          menu.querySelector("summary")?.focus();
        }
        window.dispatchEvent(new Event(replay));
      }}
    >
      {uiText("新手引导")}
    </button>
  );
}

export function Tour() {
  const desktop = useDesktop();
  const corrupt = useEditor((state) => state.corrupt);
  return desktop && !corrupt ? <Guide /> : null;
}

function Guide() {
  const site = useEditor((s) => s.siteLocale);
  const [locale, setLocale] = useState(site);
  const saving = useEditor((s) => Object.values(s.saveStates).includes("saving"));
  const [screen, setScreen] = useState<"closed" | "prompt" | "chapters" | "running" | "error">("closed");
  const [chapter, choose] = useState(0);
  const [session, run] = useState({ index: 0, demo: true, previous: "", commit: false, back: false });
  const [stage, setStage] = useState<"loading" | "demo" | "practice" | "done">("loading");
  const [instruction, setInstruction] = useState("");
  const [paused, setPaused] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const hole = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const pause = useRef(false);
  const active = useRef<HTMLElement | null>(null);
  const running = screen === "running";
  const open = screen !== "closed";
  const { steps, title } = chapters[chapter];
  const { index, demo } = session;
  const step = steps[index];
  const text = (key: string) => uiText(key, running ? locale : site);

  function leave() {
    frame.current?.contentWindow?.tourWorkshop?.cancelStep();
    setLocale(site);
    setStage("loading");
    setInstruction("");
    pause.current = false;
    setPaused(false);
  }
  function close() {
    leave();
    if (screen !== "error") {
      seen = true;
      try {
        localStorage.setItem(seenKey, "1");
      } catch {
        /* session only */
      }
    }
    setScreen("closed");
  }
  function chaptersMenu() {
    leave();
    setScreen("chapters");
  }
  function visit(next: number, show = true, commit = false) {
    leave();
    if (!steps[next]) {
      seen = true;
      try {
        localStorage.setItem(seenKey, "1");
      } catch {
        /* session only */
      }
      return setScreen("chapters");
    }
    run({ index: next, demo: show, previous: step.id, commit, back: next < index });
  }

  useEffect(() => {
    let timer: number;
    function prompt() {
      if (hasSeen()) return;
      if (document.querySelector("dialog[open]")) timer = window.setTimeout(prompt, 300);
      else setScreen("prompt");
    }
    function start() {
      setScreen("chapters");
    }
    prompt();
    window.addEventListener(replay, start);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(replay, start);
    };
  }, []);
  useEffect(() => {
    const el = dialog.current;
    if (!el || !open) return;
    el.showModal();
    return () => el.close();
  }, [open]);

  useEffect(() => {
    if (!running) return;
    const iframe = frame.current!,
      outline = hole.current!,
      bubble = panel.current!,
      pointer = cursor.current!;
    const controller = new AbortController();
    const { signal } = controller;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const tick = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const delay = async (ms: number) => {
      let last = performance.now();
      do {
        await tick();
        signal.throwIfAborted();
        const now = performance.now();
        if (!pause.current) ms -= now - last;
        last = now;
      } while (pause.current || ms > 0);
    };
    async function wait<T>(get: () => T, timeout = 3000) {
      let left = timeout;
      while (true) {
        signal.throwIfAborted();
        const value = get();
        if (value) return value;
        const start = performance.now();
        await delay(0);
        left -= performance.now() - start;
        if (left <= 0) throw Error("Target timeout: " + step.id);
      }
    }
    let allowed: HTMLElement | null = null;
    let focused: HTMLElement | null = null;
    let tracking = 0;
    let geometry = "";
    function position() {
      if (!focused?.isConnected) return;
      const rect = focused.getBoundingClientRect();
      const left = Math.max(3, rect.left),
        top = Math.max(3, rect.top);
      const right = Math.min(innerWidth - 3, rect.right),
        bottom = Math.min(innerHeight - 3, rect.bottom);
      if (right <= left || bottom <= top) return;
      const w = bubble.offsetWidth,
        h = bubble.offsetHeight;
      const key = [left, top, right, bottom, w, h, innerHeight, innerWidth].join();
      if (key === geometry) return;
      geometry = key;
      const x = right + w + 22 < innerWidth ? right + 14 : left > w + 22 ? left - w - 14 : (innerWidth - w) / 2;
      const y = top > h + 22 ? top - h - 12 : bottom + h + 22 < innerHeight ? bottom + 12 : top;
      Object.assign(bubble.style, { left: x + "px", top: Math.max(8, Math.min(innerHeight - h - 8, y)) + "px" });
      Object.assign(outline.style, {
        left: left + "px",
        top: top + "px",
        width: right - left + "px",
        height: bottom - top + "px",
      });
      outline.hidden = false;
    }
    function track() {
      position();
      tracking = requestAnimationFrame(track);
    }
    async function play() {
      const api = await wait(() => iframe.contentWindow?.tourWorkshop, 15000);
      const doc = iframe.contentDocument!;
      const child = iframe.contentWindow!;
      function guard(event: Event) {
        const key = (event as KeyboardEvent).key;
        if (event.type === "keydown" && key === "Escape") {
          event.preventDefault();
          event.stopImmediatePropagation();
          close();
          return;
        }
        const target = event.target as Element;
        if (event.type === "keydown" && key === "Tab") {
          event.preventDefault();
          event.stopImmediatePropagation();
          bubble.querySelector<HTMLButtonElement>("button:enabled")?.focus();
          return;
        }
        if (!event.isTrusted) return;
        if (event.type === "focusin" && allowed?.isConnected && !allowed.contains(target)) {
          bubble.querySelector("button")?.focus({ preventScroll: true });
        }
        const shortcut = event as KeyboardEvent;
        const forbidden =
          key && (shortcut.ctrlKey || shortcut.metaKey) && !["a", "c", "v", "x"].includes(key.toLowerCase());
        if (
          !allowed?.contains(target) ||
          forbidden ||
          (event.type === "contextmenu" && step.id !== "link") ||
          (step.id === "add" && target.closest?.("[data-quest]"))
        ) {
          event.stopImmediatePropagation();
          event.preventDefault();
        }
      }
      for (const type of [
        "pointerdown",
        "pointerup",
        "mousedown",
        "touchstart",
        "click",
        "dblclick",
        "contextmenu",
        "keydown",
        "keyup",
        "wheel",
        "drop",
        "dragstart",
        "beforeinput",
        "focusin",
      ])
        child.addEventListener(type, guard, { capture: true, passive: false, signal });
      await api.prepare(step.id, session.previous, session.commit, session.back, demo);
      await delay(0);
      await wait(() => doc.querySelector("[data-demo-step]")?.getAttribute("data-demo-step") === step.id);
      track();
      let actions = api.script(step.id);
      // Keep the text input active while the user types, up to form submission.
      if (!demo && step.id === "create") {
        actions = [actions[0], { target: "create-name", scope: "project-form" }];
      }
      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        const target = await wait(() => {
          const el = api.resolve(action);
          return el?.checkVisibility({ visibilityProperty: true }) && el.getClientRects().length ? el : null;
        });
        outline.dataset.action = action.target;
        setInstruction(
          action.target === "weight"
            ? text("输入 2 后按回车确认。")
            : action.target === "animation"
              ? text((target as HTMLInputElement).checked ? "先关闭动画，调整权重。" : "重新开启动画。")
              : action.target === "icon-search"
                ? text("搜索图标") + " · " + action.value
                : action.kind === "drag"
                  ? text("向右拖动 16 格，靠近目标会自动吸附。")
                  : action.kind === "context"
                    ? text("右键点击高亮的任务。")
                    : action.target === "link-target" && step.id === "link"
                      ? text("点击后一个任务。")
                      : action.target === "bounty-pool" ||
                          action.target === "bounty-settings" ||
                          ["amount", "resource-search", "weight"].includes(action.target)
                        ? text("示例值") + " · " + action.value
                        : "",
        );
        const scope = action.scope ? api.find(action.scope)! : target;
        scope.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "instant" });
        await delay(0);
        signal.throwIfAborted();
        outline.dataset.moving = String(!outline.hidden);
        focused = scope;
        position();
        setStage(demo ? "demo" : "practice");
        const point = api.point(action, target);
        if (demo) {
          pointer.classList.remove("tap");
          pointer.hidden = false;
          pointer.getBoundingClientRect();
          pointer.style.left = point.x + "px";
          pointer.style.top = point.y + "px";
        }
        await delay(reduced.matches ? 30 : 360);
        outline.dataset.moving = "false";
        if (demo) {
          pointer.classList.remove("tap");
          pointer.getBoundingClientRect();
          pointer.classList.add("tap");
          if (action.kind === "type" || action.kind === "select") {
            target.focus({ preventScroll: true });
            const value = action.value!;
            if (action.kind === "type" && !reduced.matches)
              for (let n = 1; n < value.length; n++) {
                api.perform(action, target, value.slice(0, n));
                await delay(55);
              }
            api.perform(action, target, value);
            if (action.target === "name-input" || action.target === "weight") {
              if (doc.activeElement === target) target.blur();
              else target.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
            }
          } else {
            if (action.kind === "drag") {
              pointer.style.left = point.x + point.dx + "px";
              await delay(reduced.matches ? 10 : 320);
            }
            api.perform(action, target);
          }
          await delay(reduced.matches ? 50 : 370);
        } else {
          allowed = scope;
          active.current = target;
          outline.dataset.active = action.target;
          iframe.inert = false;
          if (target.matches("input,select")) target.focus({ preventScroll: true });
          if (target.matches('input[type="number"]')) (target as HTMLInputElement).select();
        }
        const satisfied = action.until ?? (() => api.completed(step.id));
        await wait(
          () => {
            setLocale(api.locale());
            return satisfied();
          },
          demo ? 5000 : Infinity,
        );
        allowed = null;
        active.current = null;
        delete outline.dataset.active;
      }
      await wait(() => api.completed(step.id));
      setLocale(api.locale());
      if (demo) {
        await delay(reduced.matches ? 100 : 700);
        visit(index, false);
      } else {
        setInstruction("");
        setStage("done");
        bubble.querySelector<HTMLButtonElement>(".primary")?.focus();
      }
    }
    void play().catch((error) => {
      if (signal.aborted) return;
      console.warn("Tour", step.id, outline.dataset.action, String(error));
      if (!iframe.contentWindow?.tourWorkshop) {
        setScreen("error");
        return;
      }
      setSkipped(true);
      visit(index + (session.back ? -1 : 1));
    });
    return () => {
      controller.abort();
      active.current = null;
      cancelAnimationFrame(tracking);
      for (const motion of outline.getAnimations()) motion.finish();
      iframe.inert = true;
      pointer.hidden = true;
      delete outline.dataset.active;
    };
  }, [session, running]);

  if (!open) return null;
  const done = stage === "done";
  return (
    <dialog
      ref={dialog}
      className="tour-dialog"
      data-running={running}
      aria-label={text("新手引导")}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        const buttons = panel.current?.querySelectorAll("button:enabled");
        if (
          e.key === "Tab" &&
          active.current &&
          buttons &&
          e.target === buttons[buttons.length - 1] &&
          !e.shiftKey
        ) {
          e.preventDefault();
          active.current.focus({ preventScroll: true });
        }
      }}
    >
      {running && (
        <>
          <iframe
            ref={frame}
            name="btb-tour-demo"
            src={location.pathname}
            inert
            tabIndex={-1}
            title={text("新手引导")}
          />
          {stage === "loading" && !hole.current?.style.width && (
            <span className="tour-preparing">{text("正在准备")}…</span>
          )}
          <div ref={hole} className="tour-hole" hidden />
          <div ref={cursor} className="tour-cursor" aria-hidden hidden />
        </>
      )}
      <div
        ref={panel}
        className="tour-bubble"
        lang={(running ? locale : site).replace("_", "-")}
        data-step={running ? step.id : undefined}
        data-stage={stage}
        data-waiting={running && stage === "loading"}
      >
        {screen === "chapters" ? (
          <>
            <strong>{text("选择章节")}</strong>
            {chapters.map((c, n) => (
              <button
                key={c.title}
                className="tour-chapter"
                disabled={saving}
                onClick={() => {
                  choose(n);
                  setSkipped(false);
                  setLocale(site);
                  setScreen("running");
                  run({ index: 0, demo: true, previous: "", back: false, commit: false });
                }}
              >
                {text(c.title)} <span>{c.steps.length} ›</span>
              </button>
            ))}
          </>
        ) : running ? (
          <div aria-live="polite">
            <strong>
              {text(title)} · {index + 1}/{steps.length}
            </strong>
            <progress value={index + 1} max={steps.length} />
            <div>{text(done ? "完成了！" : demo ? "正在示范" : "换你试试")}</div>
            <p>{text(step.text)}</p>
            {instruction && <div className="tour-instruction">{instruction}</div>}
          </div>
        ) : screen === "error" ? (
          text("示例加载失败，请稍后重试。")
        ) : (
          <>
            <strong>{text("要不要看引导？")}</strong>
            <p>{text("我们会用示例项目演示，你的项目会保持原样。")}</p>
          </>
        )}
        {skipped && <small>{text("暂时找不到目标，已跳过")}</small>}
        {running && (
          <div className="tour-controls">
            {demo ? (
              <>
                <button
                  onClick={() => {
                    pause.current = !paused;
                    for (const node of [cursor.current, hole.current]) {
                      for (const motion of node?.getAnimations() ?? []) {
                        if (pause.current) motion.pause();
                        else motion.play();
                      }
                    }
                    setPaused(!paused);
                  }}
                >
                  {text(paused ? "继续" : "暂停")}
                </button>
                <button onClick={() => visit(index, false)}>{text("跳过示范")}</button>
              </>
            ) : (
              <>
                <button onClick={() => visit(index)}>{text(done ? "再看一遍" : "提示")}</button>
                {!done && <button onClick={() => visit(index + 1)}>{text("跳过练习")}</button>}
              </>
            )}
            <button disabled={!index} onClick={() => visit(index - 1)}>
              {text("上一步")}
            </button>
            <button className="primary" disabled={!done} onClick={() => visit(index + 1, true, true)}>
              {text(index === steps.length - 1 ? "完成" : "下一步")}
            </button>
          </div>
        )}
        <div className="tour-controls">
          <button onClick={close}>{text(running ? "跳过引导" : "跳过")}</button>
          {running && <button onClick={chaptersMenu}>{text("返回章节")}</button>}
          {screen === "prompt" && (
            <button className="primary" onClick={chaptersMenu}>
              {text("开始")}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
