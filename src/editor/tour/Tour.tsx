import { MiddleSelect } from "../../ui/MiddleSelect";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { demoFrame } from "./demo";
import { chapters, needsTourPreview, phoneChapters } from "./steps";
import "./tour.css";
import { hasLegacySettings } from "../../whatsNew/releases";
import { results, dock, frameTransform, visibleRect, place, placeBubble, reveal } from "./spotlight";

type Device = "desktop" | "phone";
const seenKey = { desktop: "btb.tour.v1.seen", phone: "btb.tour.phone.v1.seen" };
const replay = "btb:tour";
const seen = { desktop: false, phone: false };
// The phone tour came later, so people who already use the editor are not asked.
const returning = hasLegacySettings();
function hasSeen(device: Device) {
  try {
    return seen[device] || !!localStorage.getItem(seenKey[device]) || (device === "phone" && returning);
  } catch {
    return seen[device];
  }
}
function markSeen(device: Device) {
  seen[device] = true;
  try {
    localStorage.setItem(seenKey[device], "1");
  } catch {
    /* session only */
  }
}
const media = "(min-width: 1101px) and (pointer: fine)";
/** Phones keep the tour while they lie on their side, where it waits. Tablets have none yet (docs/spec/phone-tour.md). */
function currentDevice(): Device | undefined {
  if (demoFrame) return;
  if (matchMedia(media).matches) return "desktop";
  return matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) <= 600 ? "phone" : undefined;
}
// A soft keyboard shortens the window but never widens it.
const lying = () => innerWidth > innerHeight && innerWidth > 600;
export function tourPromptPending() {
  const device = currentDevice();
  return !!device && !hasSeen(device);
}
function subscribe(change: () => void) {
  const query = matchMedia(media);
  query.addEventListener("change", change);
  window.addEventListener("resize", change);
  return () => {
    query.removeEventListener("change", change);
    window.removeEventListener("resize", change);
  };
}
const useDevice = () => useSyncExternalStore(subscribe, currentDevice);

export function TourEntry() {
  if (!useDevice()) return null;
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
  const device = useDevice();
  const corrupt = useEditor((state) => state.corrupt);
  return device && !corrupt ? <Guide key={device} device={device} /> : null;
}

function Guide({ device }: { device: Device }) {
  const phone = device === "phone";
  const sideways = useSyncExternalStore(subscribe, lying) && phone;
  // The question before leaving, and the button that fills in the example (phones have no Tab key).
  const [asking, setAsking] = useState(false);
  const [fill, setFill] = useState<{ put: () => void; done?: () => void }>();
  const second = useRef<HTMLDivElement>(null);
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
  const list = phone ? phoneChapters : chapters;
  const { steps, title } = list[chapter];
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
    setFill(undefined);
    setAsking(false);
    pause.current = false;
    setPaused(false);
  }
  function close() {
    leave();
    if (screen !== "error") markSeen(device);
    setScreen("closed");
  }
  function chaptersMenu() {
    leave();
    setScreen("chapters");
  }
  function visit(next: number, show = true, commit = false) {
    leave();
    if (!steps[next]) {
      markSeen(device);
      return setScreen("chapters");
    }
    run({ index: next, demo: show, previous: step.id, commit, back: next < index });
  }

  useEffect(() => {
    let timer: number;
    function prompt() {
      if (new URLSearchParams(location.search).has("template")) return;
      if (hasSeen(device)) return;
      if (document.querySelector("dialog[open]") || (phone && lying())) timer = window.setTimeout(prompt, 300);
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

  // The phone's back button leaves the tour, never the page.
  const guarded = phone && open && screen !== "prompt";
  const back = useRef(() => {});
  back.current = () => {
    if (!running) return close();
    history.pushState({ ...history.state, btbTour: true }, "");
    ask(true);
  };
  useEffect(() => {
    if (!guarded) return;
    history.pushState({ ...history.state, btbTour: true }, "");
    const pop = () => back.current();
    window.addEventListener("popstate", pop);
    return () => {
      window.removeEventListener("popstate", pop);
      if (history.state?.btbTour) history.back();
    };
  }, [guarded]);
  function ask(next: boolean) {
    pause.current = next || paused;
    setAsking(next);
  }
  // Follow the part of the screen the keyboard leaves free. iOS never resizes the page itself:
  // it lays the keyboard over it and slides the page about, so put the page back each time.
  const [typing, setTyping] = useState(false);
  const uncover = useRef(() => {});
  useEffect(() => {
    const el = dialog.current, view = window.visualViewport;
    if (!phone || !running || !el || !view) return;
    let full = view.height, width = view.width;
    const fit = () => {
      if (width !== view.width) full = view.height;
      width = view.width;
      full = Math.max(full, view.height);
      const keyboard = full - view.height > 120;
      if (view.offsetTop || view.offsetLeft || window.scrollY) window.scrollTo(0, 0);
      // Without a keyboard nothing is slid away, whatever a slow report says.
      el.style.setProperty("--tour-top", (keyboard ? view.offsetTop : 0) + "px");
      el.style.setProperty("--tour-height", view.height + "px");
      setTyping(keyboard);
    };
    fit();
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, [phone, running]);
  useEffect(() => {
    if (!typing) return;
    // After the editor has rearranged itself for the keyboard.
    const timer = window.setTimeout(() => uncover.current(), 300);
    return () => clearTimeout(timer);
  }, [typing]);
  // A finger outside the dimmed page's one target must not drag the page along.
  useEffect(() => {
    if (!phone || !open) return;
    const hold = (event: Event) => {
      const note = panel.current;
      if (note?.contains(event.target as Node) && note.scrollHeight > note.clientHeight + 1) return;
      if (event.cancelable) event.preventDefault();
    };
    document.addEventListener("touchmove", hold, { passive: false });
    return () => document.removeEventListener("touchmove", hold);
  }, [phone, open]);
  // Turning the phone rebuilds the editor below, so the step starts over when it is upright again.
  useEffect(() => {
    if (!sideways || !running) return;
    leave();
    run((now) => ({ ...now, previous: step.id, commit: false }));
  }, [sideways]);

  useEffect(() => {
    if (!running || sideways) return;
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
        dialog.current?.clientHeight,
      ].join();
      if (key !== geometry) {
        geometry = key;
        if (rects.length && phone) dock(bubble, rects);
        else if (rects.length) {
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
          : [outline, extra].filter((node) => !node.hidden).map((node) => {
              const r = node.getBoundingClientRect(), host = dim.getBoundingClientRect();
              return new DOMRect(r.x - host.x, r.y - host.y, r.width, r.height);
            });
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
      const api = await wait(() => {
        if (iframe.contentDocument?.body?.dataset.tourError) throw Error("Sample unavailable");
        return iframe.contentWindow?.tourWorkshop;
      }, phone ? 15000 : 60000);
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
      // Gestures may outlast the moment they succeed: their fingers still have to lift.
      const fingers = new Set<number>();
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
        const finger = (event as PointerEvent).pointerId;
        if (fingers.has(finger) && ["pointerup", "pointercancel", "lostpointercapture"].includes(event.type)) {
          if (event.type !== "lostpointercapture") fingers.delete(finger);
          return;
        }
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
        if (event.isTrusted && event.type === "pointerdown" && allowed?.contains(target) && (phone || step.id === "m-box"))
          fingers.add(finger);
        // Both ways to search count, with the button or with Ctrl+F.
        if (step.id === "m-search" && event.type === "keydown" && (event as KeyboardEvent).ctrlKey && key.toLowerCase() === "f"
          && allowed?.dataset.tour === "quest-search") {
          event.preventDefault();
          event.stopImmediatePropagation();
          allowed.click();
          return;
        }
        if (phone && event.type === "keydown" && key === "Enter" && suggestion && !(event as KeyboardEvent).isComposing) {
          event.preventDefault();
          event.stopImmediatePropagation();
          suggestion.field.blur();
          return;
        }
        // Enter in a picker search would submit the form before the guided
        // selection and confirmation actions, leaving no target for either.
        if (
          (step.id.startsWith("d-") || step.id.startsWith("m-")) &&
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
          (["add", "p-add"].includes(step.id) && target.closest?.("[data-quest]"))
        ) {
          event.stopImmediatePropagation();
          event.preventDefault();
        }
      }
      // The canvas works with pointer events, so holding the page still does not stop its gestures.
      if (phone) child.addEventListener("touchmove", (event) => { if (event.cancelable) event.preventDefault(); }, { capture: true, passive: false, signal });
      const slow = step.id.startsWith("d-") || phone;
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
      else if (!session.previous || ["page", "select", "p-page"].includes(step.id))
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
          slow ? 60000 : 3000,
        );
        // Lets the action note where it starts from.
        action.until?.();
        outline.dataset.action = action.target;
        setInstruction(
          !demo && action.kind === "type"
            ? text(phone ? "ui.example" : "ui.pressTabToFillIn") + " · " + action.value
            : action.target === "weight"
              ? text("ui.enter2AndPressEnterToConfirm")
              : phone && step.id === "p-canvas"
                ? text(action.kind === "pinch" ? "tour.phone.pinch" : "tour.phone.pan")
              : step.id === "m-box"
                ? text(action.kind === "drag" ? "tour.more.boxMove" : "tour.more.boxSelect")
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
        uncover.current = () => {
          if (!signal.aborted && scope.isConnected) void reveal(scope, reduced, () => delay(0), position).catch(() => {});
        };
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
        if (demo && (action.kind === "pinch" || action.kind === "pan")) {
          const dots = action.kind === "pinch" ? [pointer, second.current!] : [pointer];
          const at = (t: number) => {
            const points = api.fingers(action, target, t);
            dots.forEach((dot, n) => {
              dot.hidden = reduced.matches;
              dot.style.transitionDuration = "0ms";
              dot.style.left = transform.x + points[n].x * transform.sx + "px";
              dot.style.top = transform.y + points[n].y * transform.sy + "px";
            });
            return points;
          };
          api.touch(target, "pointerdown", at(0));
          if (!reduced.matches) await delay(300 * speed.current);
          for (let t = 0; t < 1; ) {
            const spent = await delay(0);
            t = reduced.matches ? 1 : Math.min(1, t + spent / (900 * speed.current));
            api.touch(target, "pointermove", at(t));
          }
          await delay(0);
          api.touch(target, "pointerup", at(1));
          second.current!.hidden = true;
        } else if (demo) {
          pointer.classList.remove("tap", "twice");
          pointer.getBoundingClientRect();
          pointer.classList.add("tap");
          pointer.classList.toggle("twice", action.kind === "double");
          if (action.kind === "type" || action.kind === "select") {
            if (!phone) target.focus({ preventScroll: true });
            const value = action.value!;
            if (action.kind === "type" && !reduced.matches)
              for (let n = 1; n < value.length; n++) {
                api.perform(action, target, value.slice(0, n));
                await delay(70 * speed.current);
              }
            api.perform(action, target, value);
            if (["name-input", "weight", "quest-title"].includes(action.target)) {
              if (doc.activeElement === target) target.blur();
              else target.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
            }
          } else {
            if (action.kind === "marquee" && !reduced.matches) {
              // Draw the box as the pointer goes, so that people see what to do.
              pointer.style.transitionDuration = "0ms";
              api.box(target, "pointerdown", point, 0);
              for (let t = 0; t < 1; ) {
                t = Math.min(1, t + (await delay(0)) / (1100 * speed.current));
                pointer.style.left = x + point.dx * t * transform.sx + "px";
                pointer.style.top = y + point.dy * t * transform.sy + "px";
                api.box(target, "pointermove", point, t);
              }
              await delay(400 * speed.current);
              api.box(target, "pointerup", point, 1);
            } else if (action.kind === "drag" || action.kind === "marquee") {
              pointer.style.left = x + point.dx * transform.sx + "px";
              pointer.style.top = y + point.dy * transform.sy + "px";
              if (!reduced.matches) await delay(moveMs);
            }
            if (action.kind !== "marquee" || reduced.matches) api.perform(action, target);
          }
        } else {
          activatedAt = child.performance.now();
          interacted = false;
          missing.current = false;
          allowed = scope;
          active.current = target;
          outline.dataset.active = action.target;
          iframe.inert = false;
          if (!phone && target.matches("input,select")) target.focus({ preventScroll: true });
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
            const { value } = action;
            if (phone) setFill({
              put: () => {
                interacted = true;
                api.perform({ target: "suggestion" }, field, value);
                field.blur();
                if (action.target === "quest-title") field.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
              },
              done: action.target === "quest-title" ? () => field.blur() : undefined,
            });
          }
        }
        const satisfied = action.until ?? (() => api.completed(step.id));
        await wait(
          () => {
            if (fingers.size) return false;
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
            if (!demo && !interacted && (step.id.startsWith("d-") || phone || i === actions.length - 1)) return false;
            return satisfied();
          },
          demo ? (slow ? 60000 : 5000) : Infinity,
        );
        if (phone && suggestion) suggestion.field.blur();
        setFill(undefined);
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
        if (phone && doc.activeElement instanceof HTMLElement) doc.activeElement.blur();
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
  }, [session, running, sideways]);

  if (!open) return null;
  const done = stage === "done";
  return (
    <dialog
      ref={dialog}
      className="tour-dialog"
      data-running={running}
      data-phone={phone || undefined}
      data-typing={(phone && typing) || undefined}
      aria-label={text("ui.takeATour")}
      onCancel={(e) => {
        e.preventDefault();
        if (phone && running && !asking && !sideways) ask(true);
        else close();
      }}
      // Pressing back twice closes the window whatever we answer; follow it.
      onClose={() => {
        if (!dialog.current?.open) close();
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
            name={phone ? "btb-tour-phone" : "btb-tour-demo"}
            src={location.pathname}
            inert
            tabIndex={-1}
            title={text("ui.takeATour")}
          />
          <div className="tour-shade" ref={shade} />
          <div ref={secondary} className="tour-result" hidden />
          <div ref={hole} className="tour-hole" hidden />
          <div ref={cursor} className="tour-cursor" aria-hidden hidden />
          {phone && <div ref={second} className="tour-cursor" aria-hidden hidden />}
          {sideways && <div className="tour-turn" />}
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
        {sideways ? (
          <>
            <strong>{text("ui.takeATour")}</strong>
            <p>{text("tour.phone.turn")}</p>
            <div className="tour-controls"><button onClick={close}>{text("ui.skipTour")}</button></div>
          </>
        ) : asking ? (
          <>
            <strong>{text("tour.phone.leave")}</strong>
            <div className="tour-controls">
              <button onClick={close}>{text("tour.phone.leaveYes")}</button>
              <button onClick={chaptersMenu}>{text("ui.chapters")}</button>
              <button className="primary" onClick={() => ask(false)}>{text("ui.resume")}</button>
            </div>
          </>
        ) : screen === "chapters" ? (
          <>
            <strong>{text("ui.chooseAChapter")}</strong>
            {list.map((c, n) => (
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
            {phone && <button className="tour-leave" aria-label={text("ui.skipTour")} onClick={() => ask(true)}>×</button>}
            <strong>
              {text(title)} · {index + 1}/{steps.length}
            </strong>
            <progress value={index + 1} max={steps.length} />
            <div className="tour-state">
              {stage === "loading"
                ? text("ui.preparing") + "…"
                : text(done ? "ui.done" : demo ? "ui.demonstrating" : "ui.yourTurn")}
            </div>
            <p className="tour-text">{text(step.text)}</p>
            {!phone && <label>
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
            </label>}
            {instruction && <div className="tour-instruction">{instruction}
              {fill && <span>
                <button onClick={fill.put}>{text("tour.phone.fill")}</button>
                {fill.done && <button onClick={fill.done}>{text("ui.confirm")}</button>}
              </span>}
            </div>}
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
        {running && !sideways && !asking && (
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
            {!phone && <button disabled={!index} onClick={() => visit(index - 1)}>
              {text("ui.previous")}
            </button>}
            <button className="primary" disabled={!done} onClick={() => visit(index + 1, true, true)}>
              {text(index === steps.length - 1 ? "ui.complete" : "ui.next")}
            </button>
          </div>
        )}
        {!(phone && running) && !sideways && <div className="tour-controls">
          <button onClick={close}>{text(running ? "ui.skipTour" : "ui.skip")}</button>
          {running && <button onClick={chaptersMenu}>{text("ui.chapters")}</button>}
          {screen === "prompt" && (
            <button className="primary" onClick={chaptersMenu}>
              {text("ui.start")}
            </button>
          )}
          {phone && screen === "error" && (
            <button className="primary" onClick={() => setScreen("running")}>
              {text("ui.retry")}
            </button>
          )}
        </div>}
      </div>
    </dialog>
  );
}
