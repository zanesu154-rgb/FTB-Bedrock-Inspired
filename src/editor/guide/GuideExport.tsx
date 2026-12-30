import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { withPackFile } from "../../export/mcaddon";
import { loadGuideTemplate } from "../../export/loadTemplate";
import { exportContentHash, nextPackVersion } from "../../export/packIdentity";
import { buildGuidePack } from "../../guide/pack";
import type { Guide } from "../../guide/schema";
import { uiText as dictionaryText } from "../../i18n/messages";
import { resolveProjectText } from "../../schema/projectText";
import type { Issue } from "../../schema/validate";
import { useEditor } from "../../store/editorStore";
import { GUIDE_BACKUP } from "../../store/packBackup";
import { newIdentity } from "../../store/progressMode";
import { downloadFile } from "../../ui/download";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { exportVersion } from "../exportJob";
import { useDebouncedPreview, useDownloadLinks } from "../exportPreview";
import { stripFormatting } from "../mcText";

/** Like the export of quests, without anything about devices, skins and required add-ons. */
export function GuideExportDialog({ guide, issues, backup, explain, onClose }: {
  guide: Guide; issues: Issue[]; backup: ReactNode; explain: (error: unknown) => string; onClose: () => void;
}) {
  const state = useEditor(), { lang, locale, grantStarterBook, config, backgroundFiles } = state, { stations } = config;
  const name = stripFormatting(resolveProjectText(lang, locale, guide.titleKey).value).trim() || state.name;
  const identity = useMemo(() => ({ ...(state.identity ?? newIdentity(name)), name }), [state.identity, name]);
  const published = state.progressModeLocked ? state.identity ?? undefined : undefined;
  const [manual, setManual] = useState<string>(), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(""), [done, setDone] = useState(false);
  const [downloads, setDownloads] = useDownloadLinks();
  const template = useRef<ReturnType<typeof loadGuideTemplate>>(undefined);
  const build = async (version = identity.version) => {
    template.current ??= loadGuideTemplate();
    try { return await buildGuidePack({ guide, lang, identity: { ...identity, version }, template: await template.current, starterBook: grantStarterBook, stations, backgrounds: new Map(Object.entries(backgroundFiles)) }); }
    catch (error) { template.current = undefined; throw error; }
  };
  // The content decides whether the same version may be exported again.
  const key = useMemo(() => ({}), [guide, lang, identity, grantStarterBook, stations, backgroundFiles]);
  const { calculating, value: hash } = useDebouncedPreview(key, true, async () => exportContentHash((await build()).files));
  const version = manual ?? nextPackVersion(identity.version, !!published, !!published?.contentHash && published.contentHash === hash).join(".");
  const versionError = exportVersion(version, published, hash).error;
  const errors = issues.filter(issue => issue.severity === "error"), warnings = issues.filter(issue => issue.severity === "warning");
  const disabled = busy || calculating || !!versionError || errors.length > 0 || warnings.length > 0 && !confirmed;
  useEffect(() => { setDone(false); setFailed(""); }, [guide, lang, grantStarterBook]);
  const run = async () => {
    setBusy(true);
    setFailed("");
    try {
      const { version: parts, error } = exportVersion(version, published, hash);
      if (!parts) throw Error(uiText(error));
      let pack = await build(parts);
      const stored = { ...identity, version: parts, contentHash: exportContentHash(pack.files) };
      if (config.embedBackup !== false) pack = await withPackFile(pack, GUIDE_BACKUP, await state.packBackup(stored, false));
      if (useEditor.getState().projectId !== state.projectId) return;
      state.noteIdentity(stored);
      state.noteExported();
      const blob = new Blob([pack.bytes as BlobPart], { type: "application/octet-stream" }), file = `${name}.mcaddon`;
      downloadFile(blob, file);
      setDownloads([{ name: file, url: URL.createObjectURL(blob) }]);
      setDone(true);
    } catch (error) { setFailed(explain(error)); }
    finally { setBusy(false); }
  };
  return <Modal title={uiText("ui.guide.export")} onClose={onClose} busy={busy} onSubmit={() => { if (!disabled) void run(); }}
    footer={<button className="modal-action" disabled={disabled}>{uiText(busy ? "ui.building" : calculating ? "ui.calculating" : "ui.download")}</button>}>
    <label className="mb-2 block">{uiText("ui.version")}
      <input className="mt-1 w-full px-2 py-1" value={version} aria-invalid={!!versionError} onChange={event => setManual(event.target.value)} /></label>
    {versionError && <p role="alert" className="text-[var(--error)]">{uiText(versionError)}</p>}
    <label className="modal-check"><input type="checkbox" checked={grantStarterBook} onChange={event => state.setGrantStarterBook(event.target.checked)} />{uiText("ui.guide.starter")}</label>
    {backup}
    {warnings.length > 0 && <><ul className="mb-2 list-disc pl-4">{warnings.slice(0, 8).map((issue, index) => <li key={index}>{issue.message}</li>)}{warnings.length > 8 && <li>…</li>}</ul>
      <label className="modal-check"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />{uiText("ui.confirmExportWithWarnings")} ({warnings.length})</label></>}
    {errors.length > 0 && <ul className="mb-3 text-[var(--error)]">{errors.map((issue, index) => <li key={index}>{issue.message}</li>)}</ul>}
    {done && downloads.map(file => <p key={file.name} role="status">{dictionaryText("ui.guide.exported")} <a href={file.url} download={file.name}>{file.name}</a></p>)}
    {failed && <p role="alert" className="text-[var(--error)]">{failed}</p>}
  </Modal>;
}
