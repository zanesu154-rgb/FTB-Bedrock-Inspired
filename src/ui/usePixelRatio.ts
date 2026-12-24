import { useSyncExternalStore } from "react";

const subscribe = (update: () => void) => {
  window.addEventListener("resize", update);
  return () => window.removeEventListener("resize", update);
};

/** Screen pixels per CSS pixel. Browser zoom and moving to another monitor change it. */
export function usePixelRatio() {
  return useSyncExternalStore(subscribe, () => window.devicePixelRatio || 1);
}
