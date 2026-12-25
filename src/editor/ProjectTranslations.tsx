import { MiddleSelect } from "../ui/MiddleSelect";
import { translationReport } from "../export/gameLanguages";
import { useEffect, useRef, useState } from "react";
import { uiText as t } from "../i18n/messages";
import { registered, projectLabels, baseLocales, type SiteLocale } from "../i18n/registry";
import { mainLocale, projectKeys } from "../schema/projectText";
import { useEditor } from "../store/editorStore";
import { downloadFile } from "../ui/download";
import { Modal } from "../ui/Modal";
import { applyProjectCsv, CsvError, type CsvRow, exportProjectCsv, previewProjectCsv } from "./projectCsv";

export function ProjectTranslations() {
  const projectId = useEditor(state => state.projectId);
  const picker = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [file, setFile] = useState<File>();
  const [imported, setImported] = useState(0);
  if (!projectId) return null;
  return <section className="mb-3 flex flex-wrap gap-2">
    <button type="button" className="ghost" onClick={() => setExporting(true)}>{t("csv.export")}</button>
    <button type="button" className="ghost" onClick={() => picker.current?.click()}>{t("csv.import")}</button>
    <input type="file" hidden ref={picker} accept=".csv,text/csv" aria-label={t("csv.import")} onChange={event => {
      setImported(0);
      setFile(event.currentTarget.files?.[0]);
      event.currentTarget.value = "";
    }} />
    <Coverage />
    <CheckedLanguages />
    {exporting && <ExportDialog close={() => setExporting(false)} />}
    {file && <ImportDialog file={file} projectId={projectId} close={count => {
      setFile(undefined);
      setImported(count);
    }} />}
    {imported > 0 && <p role="status">{t("csv.success", { count: imported })}</p>}
  </section>;
}

function options(rows: typeof registered) {
  return rows.map(({ id, label, notice }) => <option key={id} value={id}>
    {notice ? label + " · " + t(notice) : label}
  </option>);
}

function ExportDialog({ close }: { close: () => void }) {
  const lang = useEditor(state => state.lang);
  const config = useEditor(state => state.config);
  const locale = useEditor(state => state.locale);
  const sources = registered.filter(row => Object.hasOwn(lang, row.id));
  const [source, setSource] = useState<string>(() => Object.hasOwn(lang, locale) ? locale : sources[0].id);
  const targets = registered.filter(row => row.published && row.id !== source);
  const [target, setTarget] = useState<string>(targets[0].id);
  const [exclude, setExclude] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const missing = projectKeys(config, lang).filter(key => !lang[source]?.[key]?.trim());

  async function save() {
    if (missing.length && !exclude) return;
    setBusy(true);
    try {
      const { csv } = await exportProjectCsv(config, lang, source, target);
      downloadFile(new Blob([csv], { type: "text/csv;charset=utf-8" }), source + "-" + target + ".csv");
      close();
    } catch {
      setError("csv.failure");
      setBusy(false);
    }
  }

  return <Modal title={t("csv.export")} busy={busy} onClose={close} onSubmit={save}
    footer={<button className="modal-action" disabled={busy || (!!missing.length && !exclude)}>{t("ui.download")}</button>}>
    <label className="field">{t("csv.sourceLocale")}
      <MiddleSelect value={source} disabled={busy} onChange={({ target: input }) => {
        if (input.value === target) setTarget(source);
        setSource(input.value);
        setExclude(false);
      }}>{options(sources)}</MiddleSelect>
    </label>
    <label className="field">{t("csv.targetLocale")}
      <MiddleSelect value={target} disabled={busy} onChange={event => setTarget(event.target.value)}>{options(targets)}</MiddleSelect>
    </label>
    <p className="field-hint">{t("csv.tip")}</p>
    {missing.length > 0 && <>
      <details className="mt-3"><summary>{t("csv.noSource", { count: missing.length })}</summary>
        <ul>{missing.map(key => <li key={key}>{key}</li>)}</ul>
      </details>
      <label className="modal-check"><input type="checkbox" checked={exclude} disabled={busy}
        onChange={event => setExclude(event.target.checked)} />{t("csv.excludeMissing")}</label>
    </>}
    {error && <p role="alert">{t(error)}</p>}
  </Modal>;
}

function counts(rows: CsvRow[]) {
  return rows.reduce((n, row) => { n[row.status]++; return n; },
    { added: 0, modified: 0, unchanged: 0, problem: 0, total: rows.length });
}

function Summary({ rows }: { rows: CsvRow[] }) {
  const groups = new Map<string, CsvRow[]>();
  for (const row of rows) {
    if (!groups.has(row.targetLocale)) groups.set(row.targetLocale, []);
    groups.get(row.targetLocale)!.push(row);
  }
  const total = counts(rows);
  return <table className="mb-3 w-full text-center text-sm">
    <thead><tr><th>{t("ui.language")}</th>
      {Object.keys(total).map(key => <th key={key}>{t("csv." + key)}</th>)}
    </tr></thead>
    <tbody>{Array.from(groups, ([id, group]) => <tr key={id}><th scope="row">{id || "—"}</th>
      {Object.entries(counts(group)).map(([key, n]) => <td key={key}>{n}</td>)}
    </tr>)}</tbody>
    <tfoot><tr><th scope="row">{t("csv.total")}</th>
      {Object.entries(total).map(([key, n]) => <td key={key}>{n}</td>)}
    </tr></tfoot>
  </table>;
}

function Comparison({ row }: { row: CsvRow }) {
  return <dl className="my-2 grid grid-cols-2 gap-2 whitespace-pre-wrap">
    {([["csv.oldSource", row.source], ["csv.currentSource", row.current],
      ["csv.previous", row.previous], ["csv.proposed", row.translation]] as const).map(([label, value]) =>
      <div key={label} className="min-w-0 rounded bg-[var(--panel-2)] p-2">
        <dt className="text-[var(--muted)]">{t(label)}</dt>
        <dd>{value || "—"}</dd>
      </div>)}
  </dl>;
}

function location({ record, line }: { record: number; line: number }) {
  return t("csv.location", { record, line });
}

function ImportDialog({ file, projectId, close }: { file: File; projectId: string; close: (count: number) => void }) {
  const [snapshot] = useState(() => {
    const { lang, config } = useEditor.getState();
    return { projectId, lang, config };
  });
  const [data, setData] = useState<Uint8Array>();
  const [rows, setRows] = useState<CsvRow[]>([]);
  const [approved, setApproved] = useState(new Set<number>());
  const [exclude, setExclude] = useState(false);
  const [error, setError] = useState<string | CsvError>();
  const [busy, setBusy] = useState(true);
  const { added, modified, problem } = counts(rows);
  const changes = added + modified;
  const blocked = !changes || (!!problem && !exclude) || !!error;

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const result = await previewProjectCsv(snapshot.config, snapshot.lang, bytes);
        if (!active) return;
        setData(bytes);
        setRows(result);
      } catch (e) {
        if (active) setError(e instanceof CsvError ? e : "csv.failure");
      } finally {
        if (active) setBusy(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [file, snapshot]);

  async function review(next: Set<number>, commit = false) {
    if (busy || !data || (commit && blocked)) return;
    setBusy(true);
    try {
      const current = useEditor.getState();
      if (current.projectId !== projectId || current.config !== snapshot.config || current.lang !== snapshot.lang) {
        setError("csv.conflict");
        return;
      }
      const verified = await previewProjectCsv(snapshot.config, snapshot.lang, data, next);
      if (commit) {
        await current.applyTranslations(snapshot, applyProjectCsv(snapshot.lang, verified));
        close(changes);
      } else {
        setRows(verified);
        setApproved(next);
        setExclude(false);
      }
    } catch {
      setError(commit ? "ui.saveFailed" : "csv.failure");
    } finally {
      setBusy(false);
    }
  }

  return <Modal title={t("csv.preview")} onClose={() => close(0)} busy={busy} onSubmit={() => review(approved, true)}
    footer={<button className="modal-action" disabled={busy || blocked}>{t("csv.confirm", { count: changes })}</button>}>
    <p className="mb-2">{file.name}</p>
    {error && <p role="alert" className="text-[var(--error)]">{error instanceof CsvError ? location(error) + " · " + t(error.issue) : t(error)}</p>}
    {busy && !data && <p role="status">{t("ui.preparing")}…</p>}
    {data && <>
      <Summary rows={rows} />
      {problem > 0 && <label className="modal-check"><input type="checkbox" disabled={busy} checked={exclude}
        onChange={event => setExclude(event.target.checked)} />{t("csv.excludeProblems")}</label>}
      {rows.map(row => <details className="border-t border-[var(--line)] py-2 text-sm" key={row.record}
        open={row.status === "problem" || approved.has(row.record)}>
        <summary className="cursor-pointer">
          {location(row)} · {row.sourceLocale} → {row.targetLocale} · {row.key}
          <span className={row.status === "problem" ? "text-[var(--warning)]" : "text-[var(--accent)]"}>
            {" · "}{t("csv." + row.status)}
          </span>
          {row.issue && " · " + t(row.issue)}
        </summary>
        <Comparison row={row} />
        {(row.issue === "csv.stale" || approved.has(row.record)) &&
          <label className="modal-check"><input type="checkbox" disabled={busy} checked={approved.has(row.record)}
            onChange={event => {
              const next = new Set(approved);
              if (event.target.checked) next.add(row.record);
              else next.delete(row.record);
              void review(next);
            }} />{t("csv.approve")}</label>}
      </details>)}
    </>}
  </Modal>;
}

// Defer the cross-language scan until the report is opened.
/** Only the main language is checked for missing texts until the author asks for more. */
function CheckedLanguages() {
  const { config, lang, setCheckedLocale } = useEditor();
  const main = mainLocale(config, lang);
  return <details className="w-full" data-checked-languages="">
    <summary>{t("project.checkMissing")}</summary>
    <p className="field-hint">{t("project.checkMissingHint", { language: projectLabels[main] })}</p>
    {registered.filter(({ id }) => id !== main).map(({ id, label }) => <label key={id} className="field-check">
      <input type="checkbox" checked={config.checkedLocales?.includes(id) ?? false}
        onChange={event => setCheckedLocale(id, event.target.checked)} /><span>{label}</span></label>)}
  </details>;
}

function Coverage() {
  const [open, setOpen] = useState(false);
  return <details className="w-full" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{t("project.coverage")}</summary>
    {open && <CoverageRows />}
  </details>;
}

function CoverageRows() {
  const { config, lang, locale, setLang } = useEditor();
  const [selected, select] = useState<SiteLocale>(locale);
  const rows = translationReport(config, lang).filter(row => row.locale === selected);
  const label = (row: typeof rows[number]) => {
    if (row.status === "blocked") return t("project.missingBase");
    if (row.status === "fallback" && row.source) return t("project.fallback", { language: projectLabels[row.source] });
    return t("project.direct");
  };
  return <>
    <MiddleSelect className="w-full" aria-label={t("project.coverage")} value={selected}
      onChange={event => select(event.target.value as SiteLocale)}>{options(registered)}</MiddleSelect>
    <ul className="max-h-72 overflow-auto text-sm">
      {rows.map(row => <li className="border-b border-[var(--line)] py-2 break-all" key={row.key}>
        <div>{row.key}</div>
        <small>{label(row)}</small>
        {row.status === "blocked" && lang[selected]?.[row.key]?.trim() && <div>
          <p>{lang[selected][row.key]}</p>
          {baseLocales.map(id => <button className="ghost" type="button" key={id} onClick={() => {
            const text = lang[selected][row.key];
            if (window.confirm(t("project.confirm", { language: projectLabels[id] }) + "\n\n" + text)) {
              setLang(id, row.key, text);
            }
          }}>{t("project.copy", { language: projectLabels[id] })}</button>)}
        </div>}
      </li>)}
    </ul>
  </>;
}
