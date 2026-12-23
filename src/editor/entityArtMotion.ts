import { useSyncExternalStore } from "react";
import { entityArtVariants, getReleaseArt, itemArtVariants, releaseEntityIcons, releaseItemIcons } from "./releaseArt";
import { useEditor } from "../store/editorStore";

export const ICON_SEQUENCE_INTERVAL_MS = 1000;

const listeners = new Set<() => void>();
let frame = 0;
let timer: ReturnType<typeof setInterval> | undefined;
let preferences: MediaQueryList | undefined;

function publish() {
  for (const listener of listeners) listener();
}

function updateClock() {
  if (timer !== undefined) clearInterval(timer);
  timer = undefined;
  if (preferences?.matches) {
    frame = 0;
    publish();
  } else if (listeners.size && !document.hidden) {
    timer = setInterval(() => {
      frame++;
      publish();
    }, ICON_SEQUENCE_INTERVAL_MS);
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    preferences = window.matchMedia("(prefers-reduced-motion: reduce)");
    preferences.addEventListener("change", updateClock);
    document.addEventListener("visibilitychange", updateClock);
    updateClock();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size) return;
    preferences?.removeEventListener("change", updateClock);
    document.removeEventListener("visibilitychange", updateClock);
    preferences = undefined;
    updateClock();
    frame = 0;
  };
}

const idle = () => () => {};
const zero = () => 0;
const readFrame = () => frame;

/** Counts up with every icon change on the page; stays 0 while nothing moves. */
export function useIconFrame(enabled = true) {
  return useSyncExternalStore(enabled ? subscribe : idle, enabled ? readFrame : zero, zero);
}

export function useAnimatedIconSequence(frames: readonly string[], enabled = true): string | undefined {
  const animated = enabled && frames.length > 1;
  const index = useSyncExternalStore(animated ? subscribe : idle, animated ? readFrame : zero, zero);
  return frames.length ? frames[animated ? index % frames.length : 0] : undefined;
}

/** One picture for a node or slot: the any-of carousel when there is one, else the (possibly animated) icon. */
export function useCarouselIcon(icon?: string | null, id?: string, sequence?: readonly string[]) {
  const animate = useEditor(state => state.animateIconSequences);
  const single = useAnimatedEntityIcon(icon, id);
  const carousel = useAnimatedIconSequence(sequence ?? [], animate);
  return sequence && sequence.length > 1 ? carousel : single;
}

export function useAnimatedEntityIcon(icon?: string | null, id?: string, fromPackage = false) {
  const animateIconSequences = useEditor(state => state.animateIconSequences);
  const name = id?.slice("minecraft:".length);
  const frames = !name || !id?.startsWith("minecraft:") ? []
    : Object.hasOwn(entityArtVariants, name) ? releaseEntityIcons(getReleaseArt(), id)
    : Object.hasOwn(itemArtVariants, name) ? releaseItemIcons(getReleaseArt(), id) : [];
  const matches = Boolean(icon && frames.length > 1 && (fromPackage || icon === frames[0]));
  const current = useAnimatedIconSequence(matches ? frames : [], animateIconSequences);
  return matches ? (current ?? frames[0]) : icon;
}
