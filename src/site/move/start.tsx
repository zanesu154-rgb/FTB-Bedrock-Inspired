import type { Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { uiText } from "../../i18n/messages";
import { MOVE_FROM, MOVE_TO, reachable, samePage } from "./config";
import { ownProjects, storeProject, storeSettings } from "./data";
import { MoveCard, MovePage } from "./MovePage";
import { receiveProjects } from "./transfer";

const STAY = "btb.move.stay";
const RECEIVED = "btb.move.received";
const received = (): Record<string, number> => { try { return JSON.parse(localStorage.getItem(RECEIVED) ?? "{}"); } catch { return {}; } };
export const movedHere = () => { try { return localStorage.getItem(RECEIVED) !== null; } catch { return true; } };

// The editor applies the theme itself; these pages come before it.
function applyTheme() {
  let theme: unknown;
  try { theme = JSON.parse(localStorage.getItem("btb.editorTheme") ?? "{}").theme; } catch { /* Follows the system. */ }
  document.documentElement.dataset.theme = theme === "light" || theme === "dark" ? theme
    : matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Resolves to true once the editor may open on this address. */
export async function beforeEditor(root: Root): Promise<boolean> {
  const move = new URLSearchParams(location.search).get("move");
  applyTheme();
  if (MOVE_TO) return leaveOld(root, move === "start");
  if (MOVE_FROM && move) await arrive(root, move);
  return true;
}

async function leaveOld(root: Root, asked: boolean) {
  if (!await reachable(MOVE_TO)) return true;
  const projects = await ownProjects().catch(() => undefined);
  // An unreadable database is for the editor to report.
  if (!projects) return true;
  if (!projects.length) {
    const target = new URL(samePage(MOVE_TO));
    if (asked) target.searchParams.set("moved", "none");
    location.replace(target);
    return false;
  }
  // Asked once per visit; the line above the editor stays.
  try { if (!asked && sessionStorage.getItem(STAY)) return true; } catch { /* Asks again. */ }
  return new Promise<boolean>(resolve => root.render(<MovePage projects={projects} stay={() => {
    try { sessionStorage.setItem(STAY, "1"); } catch { /* Asks again. */ }
    history.replaceState(null, "", location.pathname + location.hash);
    resolve(true);
  }} />));
}

async function arrive(root: Root, code: string) {
  const show = (text: string) => flushSync(() => root.render(<MoveCard title={uiText("move.title")}><p role="status">{text}</p></MoveCard>));
  const url = new URL(location.href);
  url.searchParams.delete("move");
  if (window.opener) {
    show(uiText("move.receiving"));
    try {
      const next = await receiveProjects(MOVE_FROM, code, {
        known: received(),
        store: packed => storeProject(packed, name => uiText("move.copyName", { name })),
        settings: storeSettings,
        progress: (done, total) => show(uiText("move.progress", { done, total })),
      });
      localStorage.setItem(RECEIVED, JSON.stringify({ ...received(), ...next }));
      url.searchParams.set("moved", String(Object.keys(next).length));
      // The settings that came along apply from the start.
      location.replace(url);
      await new Promise(() => {});
    } catch { /* The old page explains it. The editor opens with what has arrived. */ }
  }
  history.replaceState(null, "", url);
}
