import { MiddleSelect } from "../ui/MiddleSelect";
import { useEffect, useRef, useState } from "react";
import { useEditor } from "../store/editorStore";
import { tourPromptPending } from "../editor/tour/Tour";
import { demoFrame } from "../editor/tour/demo";
import { REPOSITORY } from "../site/siteLinks";
import { Modal } from "../ui/Modal";
import { message } from "../i18n/messages";
import { hasLegacySettings, currentVersion, history, markSeen, startupNotes, type Release } from "./releases";

const hadSettings = hasLegacySettings();

export function StartupNotes({ ready, corrupt }: { ready: boolean; corrupt: boolean }) {
  const checked = useRef(false);
  const [pending, setPending] = useState<ReturnType<typeof startupNotes>>();
  useEffect(() => {
    if (!ready || checked.current || demoFrame) return;
    checked.current = true;
    const blocked = corrupt || tourPromptPending() || !!document.querySelector("dialog[open]");
    setPending(startupNotes(blocked, hadSettings || useEditor.getState().hadStoredProjects));
  }, [ready, corrupt]);
  return !corrupt && pending?.entries.length
    ? <WhatsNew pending={pending} close={() => setPending(undefined)} /> : null;
}

export function WhatsNew({ pending, close }: {
  pending?: { entries: Release[]; earlier: boolean }; close: () => void;
}) {
  const locale = useEditor(s => s.siteLocale);
  const [version, select] = useState(currentVersion);
  const entries = pending?.entries ?? history.filter(entry => entry.version === version);
  const dismiss = () => { markSeen(); close(); };
  return <Modal title={message(locale, "news.title", { version })} onClose={dismiss} onSubmit={dismiss} hideCancel
    footer={<button className="modal-action">{message(locale, "news.close")}</button>}>
    <div className="whats-new">
      {!pending && <label className="field">{message(locale, "ui.version")}
        <MiddleSelect value={version} onChange={e => select(e.target.value)}>
          {history.map(entry => <option key={entry.version} value={entry.version}>v{entry.version}</option>)}
        </MiddleSelect>
      </label>}
      {entries.map(entry => {
        const local = entry.items[locale];
        return <section key={entry.version}>
          <h3>v{entry.version} · <time>{entry.date}</time></h3>
          <ul lang={local?.length ? undefined : "en"}>
            {(local?.length ? local : entry.items.en_US)?.map(item => <li key={item}>{item}</li>)}
          </ul>
        </section>;
      })}
      {pending?.earlier && <p>{message(locale, "news.earlier")}</p>}
      <a href={REPOSITORY + "/blob/main/CHANGELOG.md"} target="_blank" rel="noopener noreferrer">{message(locale, "news.full")}</a>
    </div>
  </Modal>;
}
