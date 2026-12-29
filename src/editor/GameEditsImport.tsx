import { useMemo, useRef, useState } from "react";
import { uiText as dictionaryText } from "../i18n/messages";
import { isProjectLocale, projectLabels } from "../i18n/registry";
import type { Quest } from "../schema/quest";
import { resolveProjectText } from "../schema/projectText";
import { compareEdits, EDIT_PREFIX, findQuest, mergeProblems, parseEdits, textLocale, type CheckProject, type Comparison } from "../store/gameEdits";
import { linkQuests, useEditor } from "../store/editorStore";
import { readWorld, type WorldPack } from "../store/worldFile";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { conditionSummary, rewardSummary, type SummaryContext } from "./forms/summaries";
import { formatCooldown } from "./preview";

type Row = Comparison["rows"][number];
type Line = { label: string; from?: string; to?: string };

function listLines<T extends { id: string }>(label: string, before: readonly T[], after: readonly T[], text: (entry: T) => string): Line[] {
  return [
    ...before.flatMap((entry): Line[] => {
      const now = after.find(other => other.id === entry.id);
      return !now ? [{ label, from: text(entry) }] : text(entry) === text(now) ? [] : [{ label, from: text(entry), to: text(now) }];
    }),
    ...after.filter(entry => !before.some(other => other.id === entry.id)).map(entry => ({ label, to: text(entry) })),
  ];
}

function useLines() {
  const { config, lang, locale, siteLocale, itemNames } = useEditor();
  return ({ patch, before, after, campaignId }: Row): Line[] => {
    const context: SummaryContext = { locale: siteLocale, projectLocale: locale, lang, itemNames };
    const text = (key: string, code?: string) => resolveProjectText(lang, textLocale(code), key).value;
    const name = (id: string) => { const quest = findQuest(config, campaignId, id); return quest && resolveProjectText(lang, locale, quest.titleKey).value || id; };
    const onOff = (value: unknown) => dictionaryText(value ? "ui.game.on" : "ui.game.off");
    const wait = (quest: Quest) => quest.repeatable ? formatCooldown(quest.repeatable.cooldownSec * 1000) : onOff(false);
    const needs = (quest: Quest) => !quest.deps.length ? uiText("ui.none") : quest.deps.map(name).join(", ") + (quest.deps.length < 2 || (quest.depMode ?? "all") === "all" ? "" :
      ` (${dictionaryText("ui.game.needed", { n: quest.depMode === "count" ? quest.depCount ?? 1 : 1 })})`);
    const pair = (label: string, from: string, to: string): Line[] => from === to ? [] : [{ label, from, to }];
    return [
      ...patch.title === undefined ? [] : pair(uiText("ui.name"), text(before.titleKey, patch.titleIn), patch.title),
      ...patch.about === undefined ? [] : pair(uiText("ui.description"), text(before.descriptionKey, patch.aboutIn), patch.about),
      ...listLines(uiText("ui.conditions"), before.conditions, after.conditions, entry => conditionSummary(entry, context)),
      ...listLines(uiText("ui.rewards"), before.rewards, after.rewards, entry => rewardSummary(entry, context)),
      ...pair(uiText("ui.prerequisiteQuests"), needs(before), needs(after)),
      ...pair(uiText("ui.optionalQuest"), onOff(before.optional), onOff(after.optional)),
      ...pair(uiText("ui.repeatable"), wait(before), wait(after)),
      ...pair(uiText("ui.autoClaim"), onOff(before.autoClaim), onOff(after.autoClaim)),
    ];
  };
}

/** Other languages of a text that was rewritten in the game. */
function staleLanguages(row: Row, lang: ReturnType<typeof useEditor.getState>["lang"]) {
  const found = new Set<string>();
  for (const [text, key, code] of [[row.patch.title, row.before.titleKey, row.patch.titleIn], [row.patch.about, row.before.descriptionKey, row.patch.aboutIn]] as const) {
    if (text !== undefined) for (const [locale, table] of Object.entries(lang)) if (locale !== textLocale(code) && table?.[key]?.trim() && table[key] !== text) found.add(locale);
  }
  return [...found];
}

function GameEditsDialog({ check, onClose }: { check: CheckProject; onClose: () => void }) {
  const { config, lang, locale, identity } = useEditor();
  const describe = useLines();
  const [file, setFile] = useState<File>();
  const [pack, setPack] = useState<WorldPack>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  /** The author's own choices; everything else follows the comparison. */
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [done, setDone] = useState<number>();
  const chosen = useRef<File | undefined>(undefined);
  const parsed = useMemo(() => pack && parseEdits(pack.values), [pack]);
  const comparison = useMemo(() => parsed && done === undefined ? compareEdits(config, lang, parsed.edits, linkQuests, check) : undefined, [parsed, config, lang, check, done]);
  const own = !!pack && pack.uuid.toLowerCase() === identity?.bpHeader.toLowerCase();
  const isPicked = (row: Row) => !row.problems.length && (picked[row.key] ?? !row.changed);
  const rows = comparison?.rows.filter(isPicked) ?? [];

  const choose = async (next: File | undefined) => {
    chosen.current = next;
    setFile(next); setPack(undefined); setPicked({}); setMessage("");
    if (!next) return;
    setBusy(true);
    try {
      const packs = readWorld(new Uint8Array(await next.arrayBuffer()), EDIT_PREFIX);
      if (chosen.current !== next) return;
      const uuid = useEditor.getState().identity?.bpHeader.toLowerCase();
      const found = packs.find(entry => entry.uuid.toLowerCase() === uuid) ?? packs[0];
      if (found) setPack(found);
      else setMessage(dictionaryText("ui.game.nothing"));
    } catch (error) {
      if (chosen.current === next) setMessage(dictionaryText(error instanceof Error && error.message === "world.kind" ? "ui.game.kind" : "ui.game.damaged"));
    } finally {
      if (chosen.current === next) setBusy(false);
    }
  };
  const openProject = async () => {
    setBusy(true); setMessage("");
    try { await useEditor.getState().restoreProject(pack!.backup!); setPicked({}); }
    catch (error) { setMessage(uiText("ui.importFailedTheOriginalBackupWasPreserved") + " · " + uiText(error instanceof Error ? error.message : String(error))); }
    finally { setBusy(false); }
  };
  const merge = () => {
    const problems = mergeProblems(config, lang, rows, linkQuests, check);
    if (problems.length) return setMessage(dictionaryText("ui.game.together") + " " + problems.join(" "));
    useEditor.getState().mergeGameEdits(rows);
    setMessage("");
    setDone(rows.length);
  };
  const nameOf = (row: Row) => resolveProjectText(lang, locale, row.before.titleKey).value || row.questId;

  return <Modal title={dictionaryText("ui.game.title")} busy={busy} onClose={onClose} hideCancel={done !== undefined}
    onSubmit={() => { if (done !== undefined) onClose(); else if (rows.length) merge(); }}
    footer={done !== undefined ? <button className="modal-action">{uiText("ui.confirm")}</button> :
      <button className="modal-action" disabled={busy || !rows.length}>{dictionaryText("ui.game.merge", { n: rows.length })}</button>}>
    {done !== undefined ? <p role="status">{dictionaryText("ui.game.done", { n: done })}</p> : <>
      <label className="field">{dictionaryText("ui.game.file")}
        <span className="ghost">{uiText("ui.chooseFile")} · {file?.name || uiText("ui.noFileSelected")}</span>
        <input className="sr-only" type="file" accept=".mcworld,.zip,application/zip,application/octet-stream" disabled={busy} onChange={event => void choose(event.target.files?.[0])} />
      </label>
      {!file && <small className="field-hint">{dictionaryText("ui.game.help")}</small>}
      {busy && <p role="status">{uiText("ui.importing")}</p>}
      {pack && !own && <div className="game-edit-notice" data-game-edits-other>
        <p>{dictionaryText("ui.game.other", { name: pack.name || pack.uuid })}</p>
        {pack.backup !== undefined && <><small className="field-hint">{dictionaryText("ui.game.openHelp")}</small>
          <button type="button" className="ghost" disabled={busy} onClick={() => void openProject()}>{dictionaryText("ui.game.open")}</button></>}
      </div>}
      {comparison && <>
        <ul className="game-edits">{comparison.rows.map(row => {
          const stale = staleLanguages(row, lang);
          return <li key={row.key} data-game-edit={row.key}>
            <label className="modal-check"><input type="checkbox" checked={isPicked(row)} disabled={row.problems.length > 0}
              onChange={event => { setMessage(""); setPicked({ ...picked, [row.key]: event.target.checked }); }} /><b>{nameOf(row)}</b></label>
            {row.problems.length > 0 && <small role="alert">{dictionaryText("ui.game.blocked")} {row.problems.map(text => text || dictionaryText("ui.game.circle")).join(" ")}</small>}
            {row.changed && <small className="game-edit-changed">{dictionaryText("ui.game.changed")}</small>}
            <dl>{describe(row).map(({ label, from, to }, index) => <div key={index}><dt>{label}</dt><dd>
              {from !== undefined && <del>{from || uiText("ui.none")}</del>}{from !== undefined && to !== undefined && <span aria-hidden="true"> → </span>}
              {to !== undefined && <ins>{to || uiText("ui.none")}</ins>}</dd></div>)}</dl>
            {stale.length > 0 && <small className="field-hint">{dictionaryText("ui.game.stale", { languages: stale.map(code => isProjectLocale(code) ? projectLabels[code] : code).join(", ") })}</small>}
          </li>;
        })}</ul>
        {!comparison.rows.length && <p>{dictionaryText("ui.game.nothingNew")}</p>}
        {comparison.same > 0 && comparison.rows.length > 0 && <small className="field-hint">{dictionaryText("ui.game.same", { n: comparison.same })}</small>}
        {comparison.missing.length > 0 && <small className="field-hint">{dictionaryText("ui.game.missing", { n: comparison.missing.length })}</small>}
        {parsed!.unreadable > 0 && <small className="field-hint">{dictionaryText("ui.game.unreadable", { n: parsed!.unreadable })}</small>}
      </>}
      {message && <p role="alert">{message}</p>}
    </>}
  </Modal>;
}

/** Takes the changes made in the game back into the open project. */
export function GameEditsButton({ check }: { check: CheckProject }) {
  const [shown, show] = useState(false);
  return <>
    <button type="button" className="ghost" data-game-edits-open onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); show(true); }}>{dictionaryText("ui.game.title")}</button>
    {shown && <GameEditsDialog check={check} onClose={() => show(false)} />}
  </>;
}
