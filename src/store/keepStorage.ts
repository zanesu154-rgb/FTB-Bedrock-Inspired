import { demoFrame } from "../editor/tour/demo";

let asked = false;

/** Without this, a browser that runs low on space may delete the projects. Asked once, after the first saved edit. */
export async function keepStorage() {
  if (asked || demoFrame) return;
  asked = true;
  try {
    if (!await navigator.storage?.persisted?.()) await navigator.storage?.persist?.();
  } catch { /* Projects are saved either way. */ }
}
