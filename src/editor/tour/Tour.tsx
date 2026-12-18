import { MiddleSelect } from "../../ui/MiddleSelect";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { demoFrame } from "./demo";
import { chapters, needsTourPreview } from "./steps";
import "./tour.css";
import { results, frameTransform, visibleRect, place, placeBubble, reveal } from "./spotlight";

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
export function tourPromptPending() {
  return !demoFrame && matchMedia(media).matches && !hasSeen();
}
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
      {uiText("ui.takeATour")}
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
  const speed = useRef(1);
  const shade = useRef<HTMLDivElement>(null);
  const secondary = useRef<HTMLDivElement>(null);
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
  const text = (key: string) => uiText(key, site);

  // Immediately invalidate the current runner, before React commits a visit.
  const generation = useRef(0);
  const missing = useRef(false);
  function leave() {
    generation.current++;
    if (frame.current) frame.current.inert = true;
    frame.current?.contentWindow?.tourWorkshop?.cancelStep();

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
      if (new URLSearchParams(location.search).has("template")) return;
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
    const turn = generation.current;
    const controller = new AbortController();
    const { signal } = controller;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const tick = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const delay = async (ms: number) => {
      let elapsed = 0;
      let last = performance.now();
      do {
        await tick();
        signal.throwIfAborted();
        if (turn !== generation.current) throw new DOMException("Obsolete visit", "AbortError");
        const now = performance.now();
        if (!pause.current) elapsed += now - last;
        last = now;
      } while (pause.current || elapsed < ms);
      return elapsed;
    };
    async function wait<T>(get: () => T, timeout = 3000) {
      let left = timeout;
      while (true) {
        signal.throwIfAborted();
        if (turn !== generation.current) throw new DOMException("Obsolete visit", "AbortError");
        const value = get();
        if (value) return value;
        left -= await delay(0);
        if (left <= 0) throw Error("Target timeout: " + step.id);
      }
    }
    let allowed: HTMLElement | null = null;
    let focused: HTMLElement | null = null;
    let tracking = 0;
    let showingResults = false;
    let geometry = "",
      lastMask = "";
    let fading: Animation | undefined;
    const extra = secondary.current!,
      dim = shade.current!;
    const resultTargets = () => results[step.id].map((id) => iframe.contentWindow?.tourWorkshop?.find(id) ?? null);
    let modalPanel: Element | null = null;
    function position() {
      if (!focused && !showingResults) return;
      const targets = showingResults ? resultTargets() : [focused];
      const regions = targets.flatMap((el) => {
        const rect = visibleRect(iframe, el);
        return rect && el ? [{ rect, el }] : [];
      });
      const rects = regions.map((r) => r.rect);
      const opening = visibleRect(iframe, modalPanel);
      const key = [
        opening?.left,
        opening?.top,
        opening?.width,
        opening?.height,
        ...rects.flatMap((r) => [r.left, r.top, r.width, r.height]),
        bubble.offsetWidth,
        bubble.offsetHeight,
        innerWidth,
        innerHeight,
      ].join();
      if (key !== geometry) {
        geometry = key;
        if (rects.length) {
          const sidebar =
            regions.find(({ el }) => el.closest(".prop"))?.el.closest(".prop-col") ??
            regions[0].el.closest(".modal-panel");
          placeBubble(
            bubble,
            opening && modalPanel?.matches(".detail-popover") ? [...rects, opening] : rects,
            visibleRect(iframe, sidebar ?? null),
          );
        }
        [outline, extra].forEach((node, i) => {
          if (!i) {
            if (rects[i]) {
              fading?.cancel();
              fading = undefined;
            } else if (!node.hidden) {
              if (!fading) {
                fading = node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" });
                fading.onfinish = () => {
                  node.hidden = true;
                  fading?.cancel();
                  fading = undefined;
                };
              }
              return;
            }
          }
          node.hidden = !rects[i];
          if (rects[i]) {
            place(node, rects[i]);
            node.dataset.region = regions[i].el.dataset.tour;
          }
        });
      }
      // The dialog spans the viewport. Only its panel stays bright, independently
      // of the moving outline and the much narrower input allowlist.
      const holes =
        opening && !modalPanel?.matches(".detail-popover")
          ? [opening]
          : [outline, extra].filter((node) => !node.hidden).map((node) => node.getBoundingClientRect());
      // Floating entry editors are dismissed via the adjacent entry icon.
      if (opening && modalPanel?.matches(".detail-popover")) holes.push(opening);
      const mask = holes.map(
        (r) =>
          r.x + "px " + r.y + "px / " + r.width + "px " + r.height + "px no-repeat linear-gradient(black,black)",
      );
      const css = ["linear-gradient(black,black) subtract", ...mask].join(",");
      if (lastMask !== css) {
        lastMask = css;
        dim.style.mask = css;
      }
    }
    async function settled() {
      let previous = "";
      await wait(() => {
        position();
        const current = outline.getBoundingClientRect();
        const opening = visibleRect(iframe, modalPanel);
        const key = [
          opening?.left,
          opening?.top,
          opening?.width,
          opening?.height,
          current.x,
          current.y,
          current.width,
          current.height,
        ].join();
        const stable =
          key === previous &&
          !outline.getAnimations().length &&
          !bubble.getAnimations().length &&
          +getComputedStyle(bubble).opacity === 1;
        previous = key;
        return stable && (showingResults || !outline.hidden);
      });
    }
    function track() {
      position();
      tracking = requestAnimationFrame(track);
    }
    let previewReady = false;
    async function play() {
      const api = await wait(() => iframe.contentWindow?.tourWorkshop, 60000);
      const doc = iframe.contentDocument!;
      const child = iframe.contentWindow!;
      if (step.mode === "ring") {
        const syncPanel = () => {
          const next =
            [...doc.querySelectorAll("dialog[open] .modal-panel")].at(-1) ?? doc.querySelector(".detail-popover");
          if (modalPanel === next) return;
          modalPanel = next;
          position();
        };
        const dialogs = new MutationObserver(syncPanel);
        dialogs.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["open"] });
        signal.addEventListener("abort", () => dialogs.disconnect(), { once: true });
        syncPanel();
      }
      let suggestion: { field: HTMLInputElement; value: string; commit: boolean } | undefined;
      let dragging: number | undefined;
      let interacted = false;
      let activatedAt = Infinity;
      // Include file and select changes, which need not start with a click.
      const edited = (event: Event) => {
        if (event.timeStamp >= activatedAt && allowed?.contains(event.target as Node)) interacted = true;
      };
      child.addEventListener("change", edited, { capture: true, signal });
      child.addEventListener("input", edited, { capture: true, signal });
      function guard(event: Event) {
        const key = (event as KeyboardEvent).key;
        if (event.type === "keydown" && key === "Escape") {
          event.preventDefault();
          event.stopImmediatePropagation();
          close();
          return;
        }
        const target = event.target as Element;
        if (event.isTrusted && allowed && event.timeStamp < activatedAt) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        if (
          event.isTrusted &&
          allowed?.contains(target) &&
          ["click", "dblclick", "contextmenu", "keydown", "pointerdown"].includes(event.type)
        )
          interacted = true;
        // Enter in a picker search would submit the form before the guided
        // selection and confirmation actions, leaving no target for either.
        if (
          step.id.startsWith("d-") &&
          event.type === "keydown" &&
          key === "Enter" &&
          suggestion &&
          !(event as KeyboardEvent).isComposing
        ) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        if (event.type === "keydown" && key === "Enter" && suggestion?.field.dataset.tour === "create-name") {
          event.preventDefault();
          suggestion.field.blur();
          return;
        }
        if (event.type === "keydown" && key === "Tab") {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (
            suggestion &&
            target === suggestion.field &&
            !(event as KeyboardEvent).shiftKey &&
            suggestion.value.includes(suggestion.field.value)
          ) {
            api.perform({ target: "suggestion" }, suggestion.field, suggestion.value);
            if (suggestion.commit) suggestion.field.blur();
            return;
          }
          const buttons = bubble.querySelectorAll<HTMLButtonElement>("button:enabled");
          const backwards = (event as KeyboardEvent).shiftKey;
          const controls = [
            ...(allowed?.querySelectorAll<HTMLElement>("input:not(:disabled),button:enabled,select:enabled") ?? []),
          ].filter((el) => el.getClientRects().length);
          const next = controls[controls.indexOf(target as HTMLElement) + (backwards ? -1 : 1)];
          (next ?? buttons[backwards ? buttons.length - 1 : 0])?.focus();
          return;
        }
        if (!event.isTrusted) return;
        const pointerEvent = event as PointerEvent;
        if (step.id === "drag" && event.type === "pointerdown" && allowed?.contains(target))
          dragging = pointerEvent.pointerId;
        if (dragging !== undefined) {
          if (event.type === "focusin") return;
          if (pointerEvent.pointerId === dragging) {
            if (["pointerup", "pointercancel", "lostpointercapture"].includes(event.type)) dragging = undefined;
            return;
          }
        }
        if (event.type === "focusin" && allowed?.isConnected && !allowed.contains(target)) {
          bubble.querySelector("button")?.focus({ preventScroll: true });
        }
        const shortcut = event as KeyboardEvent;
        const forbidden =
          key && (shortcut.ctrlKey || shortcut.metaKey) && !["a", "c", "v", "x"].includes(key.toLowerCase());
        if (
          !allowed?.contains(target) ||
          forbidden ||
          (event.type === "contextmenu" && step.id !== "link" && step.id !== "d-count") ||
          (step.id === "add" && target.closest?.("[data-quest]"))
        ) {
          event.stopImmediatePropagation();
          event.preventDefault();
        }
      }
      for (const type of [
        "pointerdown",
        "pointerup",
        "pointercancel",
        "lostpointercapture",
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
      // Demo and practice share a step id. Wait for the reset render before
      // reading form defaults, especially the theme select and numeric inputs.
      const root = () => doc.querySelector<HTMLElement>("[data-demo-step]")?.dataset;
      const epoch = root()?.tourEpoch;
      await api.prepare(step.id, session.previous, session.commit, session.back, demo);
      await wait(() => root()?.demoStep === step.id && root()?.tourEpoch !== epoch);
      const fresh = () => !!doc.querySelector('[data-tour-fresh="true"]');
      // The graph shell renders before the detail controls exist. A slow
      // download must not spend the missing-control timeout on each step.
      // A newly created blank book has no renderable pages. Its name and
      // backup controls (and other non-preview tools) work independently.
      const pageReady = () => !doc.querySelector('[data-tour-ready="false"]');
      if (needsTourPreview(step.id))
        await wait(fresh, 60000);
      else if (!session.previous || step.id === "page" || step.id === "select")
        await wait(() => doc.querySelector('[data-tour-ready="true"]'), 60000);
      else await wait(pageReady, 60000);
      previewReady = true;
      track();
      const actions = api.script(step.id);
      let pendingResponse = false;
      for (let i = 0; i < actions.length; i++) {
        const action = actions[i];
        const target = await wait(
          () => {
            const el = api.resolve(action);
            if (!el || el.matches(":disabled") || (step.id.startsWith("d-") && !fresh())) {
              setStage("loading");
              return null;
            }
            if (el.checkVisibility({ visibilityProperty: true }) && el.getClientRects().length) return el;
            setStage("loading");
            return null;
          },
          step.id.startsWith("d-") ? 60000 : 3000,
        );
        outline.dataset.action = action.target;
        setInstruction(
          !demo && action.kind === "type"
            ? text("ui.pressTabToFillIn") + " · " + action.value
            : action.target === "weight"
              ? text("ui.enter2AndPressEnterToConfirm")
              : action.target === "animation"
                ? text((target as HTMLInputElement).checked ? "ui.turnOffTheAnimationBeforeAdjustingTheWeight" : "ui.turnTheAnimationBackOn")
                : action.target === "icon-search"
                  ? text("ui.searchIcons") + " · " + action.value
                  : action.kind === "drag"
                    ? text("ui.drag16UnitsRightTheQuestSnapsInto")
                    : action.kind === "context"
                      ? text(step.id === "d-count" ? "ui.rightClickTheDiamondReward" : "ui.rightClickTheHighlightedQuest")
                      : action.target === "link-target" && step.id === "link"
                        ? text("ui.clickTheFollowingQuest")
                        : action.target === "bounty-pool" ||
                            action.target === "bounty-settings" ||
                            ["amount", "resource-search", "weight"].includes(action.target)
                          ? text("ui.example") + " · " + action.value
                          : "",
        );
        const scope = action.scope ? api.find(action.scope)! : target;
        await delay(0);
        focused = scope;
        outline.dataset.moving = "true";
        // Disable geometric transitions while scrolling so the ring never trails the control.
        await reveal(
          scope,
          reduced,
          () => delay(0),
          () => {
            outline.dataset.scrolling = "true";
            position();
          },
        );
        delete outline.dataset.scrolling;
        position();
        setStage(demo ? "demo" : "practice");
        await settled();
        outline.dataset.moving = "false";
        const point = api.point(action, target);
        const transform = frameTransform(iframe);
        const x = transform.x + point.x * transform.sx,
          y = transform.y + point.y * transform.sy;
        const moveMs = Math.max(600, 600 * speed.current);
        if (demo) {
          if (pendingResponse && !reduced.matches) await delay(500 * speed.current);
          pointer.classList.remove("tap");
          pointer.hidden = reduced.matches;
          pointer.style.transitionDuration = moveMs + "ms";
          pointer.getBoundingClientRect();
          pointer.style.left = x + "px";
          pointer.style.top = y + "px";
        }
        if (demo && !reduced.matches) {
          await delay(moveMs);
          await delay(300 * speed.current);
          await settled();
        }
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
                await delay(70 * speed.current);
              }
            api.perform(action, target, value);
            if (action.target === "name-input" || action.target === "weight") {
              if (doc.activeElement === target) target.blur();
              else target.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
            }
          } else {
            if (action.kind === "drag") {
              pointer.style.left = x + point.dx * transform.sx + "px";
              if (!reduced.matches) await delay(moveMs);
            }
            api.perform(action, target);
          }
        } else {
          activatedAt = child.performance.now();
          interacted = false;
          missing.current = false;
          allowed = scope;
          active.current = target;
          outline.dataset.active = action.target;
          iframe.inert = false;
          if (target.matches("input,select")) target.focus({ preventScroll: true });
          if (action.kind === "type" && action.value) {
            const field = target as HTMLInputElement;
            suggestion = {
              field,
              value: action.value,
              commit: ["weight", "name-input", "create-name"].includes(action.target),
            };
            field.placeholder = action.value;
            field.classList.add("tour-suggestion");
            field.value = "";
          }
        }
        const satisfied = action.until ?? (() => api.completed(step.id));
        await wait(
          () => {
            // Let the user finish typing before moving the ring to Submit.
            if (suggestion && action.target === "create-name" && doc.activeElement === suggestion.field)
              return false;
            // Numeric inputs commit each keystroke. Don't lock a partial hint
            // (e.g. "1" while entering "15") before Tab or the next digit.
            if (
              suggestion &&
              action.target.startsWith("bounty-") &&
              doc.activeElement === suggestion.field &&
              suggestion.field.value !== suggestion.value &&
              suggestion.value.includes(suggestion.field.value)
            )
              return false;
            // A result left by a previous visit cannot complete this exercise.
            if (!demo && !interacted && (step.id.startsWith("d-") || i === actions.length - 1)) return false;
            return satisfied();
          },
          demo ? (step.id.startsWith("d-") ? 60000 : 5000) : Infinity,
        );
        suggestion = undefined;
        allowed = null;
        active.current = null;
        delete outline.dataset.active;
        if (action.target === "add-condition" || action.target === "add-reward") {
          const card = await wait(() =>
            api.find(action.target === "add-condition" ? "last-condition" : "last-reward"),
          );
          focused = card;
          await reveal(card, reduced, () => delay(0), position);
          await settled();
        }
        if (demo && !reduced.matches && i + 1 < actions.length) {
          pendingResponse = !visibleRect(iframe, scope);
          if (!pendingResponse) await delay(500 * speed.current);
        }
      }
      await wait(() => api.completed(step.id));
      await wait(pageReady, 60000);
      pointer.hidden = true;
      showingResults = true;
      for (const result of resultTargets()) {
        if (result) await reveal(result, reduced, () => delay(0), position);
      }
      outline.dataset.moving = String(!outline.hidden);
      geometry = "";
      position();
      await settled();
      outline.dataset.moving = "false";

      if (demo) {
        if (!reduced.matches) {
          await delay(500 * speed.current);
          await delay(800 * speed.current);
        }
        visit(index, false);
      } else {
        setInstruction("");
        setStage("done");
        bubble.querySelector<HTMLButtonElement>(".primary")?.focus();
      }
    }
    void play().catch((error) => {
      if (signal.aborted || generation.current !== turn) return;
      console.warn("Tour", step.id, outline.dataset.action, String(error));
      if (missing.current || !previewReady || step.id.startsWith("d-") || !iframe.contentWindow?.tourWorkshop) {
        setScreen("error");
        return;
      }
      missing.current = true;
      setSkipped(true);
      visit(index + (session.back ? -1 : 1));
    });
    return () => {
      controller.abort();
      delete outline.dataset.scrolling;
      active.current = null;
      cancelAnimationFrame(tracking);
      fading?.cancel();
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
      aria-label={text("ui.takeATour")}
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
            title={text("ui.takeATour")}
          />
          <div className="tour-shade" ref={shade} />
          <div ref={secondary} className="tour-result" hidden />
          <div ref={hole} className="tour-hole" hidden />
          <div ref={cursor} className="tour-cursor" aria-hidden hidden />
        </>
      )}
      <div
        ref={panel}
        className="tour-bubble"
        lang={site.replace("_", "-")}
        data-step={running ? step.id : undefined}
        data-stage={stage}
        inert={running && stage === "loading"}
        data-waiting={running && stage === "loading"}
      >
        {screen === "chapters" ? (
          <>
            <strong>{text("ui.chooseAChapter")}</strong>
            {chapters.map((c, n) => (
              <button
                key={c.title}
                className="tour-chapter"
                disabled={saving}
                onClick={() => {
                  choose(n);
                  missing.current = false;
                  setSkipped(false);

                  setScreen("running");
                  run({ index: 0, demo: true, previous: "", back: false, commit: false });
                }}
              >
                {text(c.title)} {c.title === "tour.editingInDetails" && <small>{text("ui.recommendedFirst")}</small>}{" "}
                <span>{c.steps.length} ›</span>
              </button>
            ))}
          </>
        ) : running ? (
          <div aria-live="polite">
            <strong>
              {text(title)} · {index + 1}/{steps.length}
            </strong>
            <progress value={index + 1} max={steps.length} />
            <div>
              {stage === "loading"
                ? text("ui.preparing") + "…"
                : text(done ? "ui.done" : demo ? "ui.demonstrating" : "ui.yourTurn")}
            </div>
            <p>{text(step.text)}</p>
            <label>
              {text("ui.speed")}{" "}
              <MiddleSelect
                defaultValue={speed.current}
                onChange={(e) => {
                  speed.current = Number(e.target.value);
                }}
              >
                <option value="1.5">{text("ui.slow")}</option>
                <option value="1">{text("ui.normal")}</option>
                <option value="0.6">{text("ui.fast")}</option>
              </MiddleSelect>
            </label>
            {instruction && <div className="tour-instruction">{instruction}</div>}
          </div>
        ) : screen === "error" ? (
          text("ui.couldNotLoadTheSampleTryAgainLater")
        ) : (
          <>
            <strong>{text("ui.takeAQuickTour")}</strong>
            <p>{text("ui.weLlUseASampleProjectAndLeave")}</p>
          </>
        )}
        {skipped && <small>{text("ui.targetUnavailableStepSkipped")}</small>}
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
                  {text(paused ? "ui.resume" : "ui.pause")}
                </button>
                <button onClick={() => visit(index, false)}>{text("ui.skipDemo")}</button>
              </>
            ) : (
              <>
                <button onClick={() => visit(index)}>{text(done ? "ui.replay" : "ui.hint")}</button>
                {!done && <button onClick={() => visit(index + 1)}>{text("ui.skipPractice")}</button>}
              </>
            )}
            <button disabled={!index} onClick={() => visit(index - 1)}>
              {text("ui.previous")}
            </button>
            <button className="primary" disabled={!done} onClick={() => visit(index + 1, true, true)}>
              {text(index === steps.length - 1 ? "ui.complete" : "ui.next")}
            </button>
          </div>
        )}
        <div className="tour-controls">
          <button onClick={close}>{text(running ? "ui.skipTour" : "ui.skip")}</button>
          {running && <button onClick={chaptersMenu}>{text("ui.chapters")}</button>}
          {screen === "prompt" && (
            <button className="primary" onClick={chaptersMenu}>
              {text("ui.start")}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
