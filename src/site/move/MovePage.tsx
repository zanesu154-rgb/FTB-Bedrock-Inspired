import { zipSync, strToU8 } from "fflate";
import { useState, type ReactNode } from "react";
import { uiText } from "../../i18n/messages";
import { useEditor } from "../../store/editorStore";
import { downloadFile } from "../../ui/download";
import { packProject, readSettings } from "./data";
import { MOVE_TO, samePage, siteName } from "./config";
import { sendProjects, type Listed, type Result } from "./transfer";

const DONE = "btb.move.done";
const moved = () => { try { return localStorage.getItem(DONE) !== null; } catch { return false; } };

export function MoveCard({ title, children }: { title: string; children: ReactNode }) {
  return <main className="move-page"><section className="move-card"><h1>{title}</h1>{children}</section></main>;
}

/** Shown on the old address before the editor opens, so nothing changes while the projects are copied. */
export function MovePage({ projects, stay }: { projects: Listed[]; stay: () => void }) {
  const [before, setBefore] = useState(moved);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<Result>();
  const site = siteName(MOVE_TO);

  async function move() {
    setError(undefined);
    setResult(undefined);
    setBusy(uiText("move.opening"));
    try {
      const next = await sendProjects(MOVE_TO, projects, readSettings(), packProject,
        (done, total) => setBusy(uiText("move.progress", { done, total })));
      setResult(next);
      if (!next.failed.length) {
        try { localStorage.setItem(DONE, new Date().toISOString()); } catch { /* Asked again next time. */ }
        setBefore(true);
      }
    } catch { setError(uiText("move.blocked", { site })); } finally { setBusy(undefined); }
  }

  async function download() {
    setError(undefined);
    setBusy(uiText("move.packing"));
    const files: Record<string, Uint8Array> = {}, failed: string[] = [];
    for (const [index, { id, name }] of projects.entries()) {
      const label = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").trim().slice(0, 60);
      try { files[`${index + 1} ${label}.json`] = strToU8(await useEditor.getState().backupProject(id)); } catch { failed.push(name); }
    }
    if (Object.keys(files).length) downloadFile(new Blob([zipSync(files)], { type: "application/zip" }), "btb-projects.zip");
    if (failed.length) setError(uiText("move.failed", { names: failed.join(", ") }));
    setBusy(undefined);
  }

  const count = result ? result.added + result.copied : 0;
  return <MoveCard title={uiText("move.title")}>
    {result ? <p role="status">{count ? uiText("move.done", { n: count }) : result.failed.length ? "" : uiText("move.nothing")}</p>
      : <p>{uiText(before ? "move.before" : "move.intro", { site, n: projects.length })}</p>}
    {!!result?.failed.length && <p role="alert">{uiText("move.failed", { names: result.failed.join(", ") })}</p>}
    {error && <p role="alert">{error}</p>}
    {busy ? <p role="status">{busy}</p> : <div className="move-actions">
      {before && <a className="primary" href={samePage(MOVE_TO)}>{uiText("move.go", { site })}</a>}
      <button type="button" className={before ? "ghost" : "primary"} onClick={() => void move()}>{uiText(before ? "move.again" : "move.start")}</button>
      <button type="button" className="ghost" onClick={() => void download()}>{uiText("move.download")}</button>
      <button type="button" className="ghost" onClick={stay}>{uiText("move.later")}</button>
    </div>}
  </MoveCard>;
}
