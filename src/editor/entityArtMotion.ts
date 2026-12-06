import { useSyncExternalStore } from "react";
import { entityArtVariants, getReleaseArt, releaseEntityIcons } from "./releaseArt";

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
    }, 1500);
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

export function useAnimatedEntityIcon(icon?: string | null, id?: string, fromPackage = false) {
  const name = id?.slice("minecraft:".length);
  const frames = name && id?.startsWith("minecraft:") && Object.hasOwn(entityArtVariants, name)
    ? releaseEntityIcons(getReleaseArt(), id) : [];
  const animated = Boolean(icon && frames.length > 1 && (fromPackage || icon === frames[0]));
  const index = useSyncExternalStore(animated ? subscribe : idle, animated ? readFrame : zero, zero);
  return animated ? frames[index % frames.length] : icon;
}
