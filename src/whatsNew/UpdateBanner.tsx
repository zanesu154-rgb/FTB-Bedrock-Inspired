import { useEffect, useState } from "react";
import { message } from "../i18n/messages";
import { publicUrl } from "../publicUrl";
import { useEditor } from "../store/editorStore";
import { currentVersion } from "./releases";
import { transferring } from "./transfers";

const dismissed = new Set<string>();
function key(version: string) {
  return "btb.update.dismissed." + version;
}
function hidden(version: string) {
  if (dismissed.has(version)) return true;
  try { return sessionStorage.getItem(key(version)) === "1"; }
  catch { return false; }
}

export function UpdateBanner() {
  const [available, setAvailable] = useState("");
  const [notice, setNotice] = useState("");
  const site = useEditor(state => state.siteLocale);
  useEffect(() => {
    let request: AbortController | undefined;
    const check = async () => {
      if (!navigator.onLine) return;
      request?.abort();
      const { signal } = request = new AbortController();
      try {
        const res = await fetch(publicUrl("version.json") + "?t=" + Date.now(), { cache: "no-store", signal });
        if (!res.ok) return;
        const { version } = await res.json();
        if (signal.aborted || typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) return;
        setAvailable(version !== currentVersion && !hidden(version) ? version : "");
        setNotice("");
      } catch { /* Offline, aborted or temporarily unavailable. */ }
    };
    const foreground = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", foreground);
    const timer = window.setInterval(check, 30 * 60 * 1000);
    return () => {
      request?.abort();
      document.removeEventListener("visibilitychange", foreground);
      clearInterval(timer);
    };
  }, []);
  if (!available) return null;
  function refresh() {
    // Read after blur so the last field commit and its debounced save are visible.
    const saves = Object.values(useEditor.getState().saveStates);
    if (transferring() || saves.includes("saving")) return setNotice("ui.update.busy");
    if (saves.includes("failed")) return setNotice("ui.saveFailed");
    location.reload();
  }
  return <div className="update-banner" role="status">
    <button type="button" onClick={refresh}>{message(site, "ui.update.available", { version: available })}</button>
    {notice && <span>{message(site, notice)}</span>}
    <button type="button" aria-label={message(site, "ui.close")} onClick={() => {
      dismissed.add(available);
      try { sessionStorage.setItem(key(available), "1"); } catch { /* In-memory dismissal still works. */ }
      setAvailable("");
    }}>×</button>
  </div>;
}
