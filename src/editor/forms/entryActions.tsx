import { DETAIL_LIMIT } from "../../export/detailUi";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { useSiteNotice } from "../../ui/useSiteNotice";
import { BuildDialog } from "./BuildFields";
import { StructureDialog, structureMenu } from "./StructureFields";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { anyOfKind, conditionTargets } from "../../schema/anyOf";
import { parseItemRewardCount, type Condition, type Quest, type Reward } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { openContextMenu, useMenuLongPress } from "../ContextMenu";
import { ResourcePicker } from "../ResourcePicker";
import { entryTarget, withResource } from "../resourceCatalog";
import { type AnyOfCondition } from "../../schema/anyOf";
import { blankCondition, blankReward, conditionChoices, EntryTypeDialog, nextEntryId, offered, rewardChoices } from "./EntryCards";
import { EntryTypeIcon } from "./EntryTypeIcon";
import { demoFrame, phoneDemo } from "../tour/demo";
import { FamilyDialog } from "./FamilyDialog";
import { FieldIssues } from "./FieldIssues";
import { Caption } from "./Field";
import { conditionSummary, rewardSummary } from "./summaries";

export type Group = "conditions" | "rewards";
type Pending = { group: "conditions"; entry: Condition } | { group: "rewards"; entry: Reward };

function needsPickerOrModal(entry: Condition | Reward): boolean {
  return entry.type === "enter_structure" || entry.type === "build_structure" || Boolean(entryTarget(entry)) || entry.type === "xp" || (entry.type === "scoreboard" && "amount" in entry);
}

/**
 * Everything one can do to a quest's conditions and rewards, shared by the property-panel toolbar
 * and the in-detail editing overlay: the "+" type menu (with resource picker / XP form), the entry
 * context menu, the count and item-family dialogs, and entry tooltips.
 */
export function useEntryActions({ quest, onChange, openEntry, onAdded, onMenu, quiet }: {
  quest: Quest;
  onChange: (patch: Partial<Quest>) => void;
  openEntry: (group: Group, id: string) => void;
  onAdded?: (group: Group, id: string) => void;
  /** Called before a menu opens, so the caller can close its other floating panels. */
  onMenu?: () => void;
  /** No hover tooltips (another floating panel is open). */
  quiet?: boolean;
}) {
  const { itemNames, lang, locale, siteLocale } = useEditor();
  const [pending, setPending] = useState<Pending>();
  const [counting, setCounting] = useState<{ group: Group; id: string }>();
  const [family, setFamily] = useState<string>();
  const [adding, setAdding] = useState<Group>();
  const [tip, setTip] = useState<{ x: number; y: number; lines: string[]; error?: string }>();
  const [status, setStatus] = useSiteNotice();
  const tipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    setTip(undefined);
    return () => clearTimeout(tipTimer.current);
  }, [siteLocale]);
  const press = useMenuLongPress();
  const issues = useContext(FieldIssues);
  const context = { itemNames, lang, locale: siteLocale, projectLocale: locale };
  const nextId = (group: Group) => nextEntryId(quest[group], group === "conditions" ? "cond" : "reward");
  const append = (value: Pending) => {
    if (value.group === "conditions") onChange({ conditions: [...quest.conditions, value.entry] });
    else onChange({ rewards: [...quest.rewards, value.entry] });
    onAdded?.(value.group, value.entry.id);
  };
  const pickType = (group: Group, type: string) => {
    const value: Pending = group === "conditions"
      ? { group: "conditions", entry: blankCondition(nextId(group), type as Condition["type"]) }
      : { group: "rewards", entry: blankReward(nextId(group), type as Reward["type"]) };
    if (!needsPickerOrModal(value.entry)) append(value);
    else setPending(value);
  };
  const openAddMenu = (group: Group, x: number, y: number) => {
    setStatus(undefined);
    hideTip();
    onMenu?.();
    // The tour points at menu items, so its demo keeps the menu.
    if ((!demoFrame || phoneDemo) && matchMedia("(pointer: coarse)").matches) return setAdding(group);
    const choices = group === "conditions" ? conditionChoices : rewardChoices;
    openContextMenu(x, y, Object.entries(choices).filter(([type]) => offered(type)).map(([type, [source, title]]) => ({
      tour: "detail-" + type, ...structureMenu(type, title), icon: <EntryTypeIcon source={source} />, run: () => pickType(group, type),
    })));
  };
  const hideTip = () => { clearTimeout(tipTimer.current); setTip(undefined); };

  /** Description and pointer / keyboard handlers for one entry button. */
  const entry = (group: Group, index: number) => {
    const list = quest[group] as (Condition | Reward)[];
    const item = list[index];
    const condition = group === "conditions" ? item as Condition : undefined;
    const reward = group === "rewards" ? item as Reward : undefined;
    const target = entryTarget(item);
    const summary = condition ? conditionSummary(condition, context) : rewardSummary(reward!, context);
    const count = "count" in item ? item.count : "amount" in item ? item.amount : undefined;
    const familyKind = condition && anyOfKind(condition);
    const canFamily = Boolean(condition && (familyKind === "item" || familyKind === "block"));
    const isAnyOf = Boolean(condition && conditionTargets(condition).length > 1);
    const iconTarget = target && (target.kind === "item" || target.kind === "entity") ? target.id : undefined;
    const moveTo = (next: number) => {
      const copy = [...list];
      const [moved] = copy.splice(index, 1);
      copy.splice(next, 0, moved);
      onChange(group === "conditions" ? { conditions: copy as Condition[] } : { rewards: copy as Reward[] });
    };
    const menu = (x: number, y: number) => { onMenu?.(); openContextMenu(x, y, [
      { label: uiText("ui.edit"), run: () => openEntry(group, item.id) },
      ...(count !== undefined && item.type !== "scoreboard" ? [{ tour: "detail-quantity", label: uiText("ui.count2"), run: () => setCounting({ group, id: item.id }) }] : []),
      ...(canFamily ? [{ label: uiText(isAnyOf ? "ui.editAlternatives" : "ui.convertToItemFamily"), run: () => setFamily(item.id) }] : []),
      { label: uiText("ui.useAsQuestIcon"), disabled: !iconTarget, run: () => { if (iconTarget) onChange({ icon: iconTarget }); } },
      { label: uiText("ui.moveUp"), disabled: index === 0, run: () => moveTo(index - 1) },
      { label: uiText("ui.moveDown"), disabled: index === list.length - 1, run: () => moveTo(index + 1) },
      { label: uiText("ui.copy"), disabled: list.length >= DETAIL_LIMIT, run: () => {
        const id = nextId(group);
        if (condition) append({ group: "conditions", entry: { ...condition, id } });
        else if (reward) append({ group: "rewards", entry: { ...reward, id } });
      } },
      { label: uiText("ui.delete"), run: () => {
        if (group === "conditions") onChange({ conditions: quest.conditions.filter(row => row.id !== item.id) });
        else onChange({ rewards: quest.rewards.filter(row => row.id !== item.id) });
      } },
      { label: uiText("ui.copyID"), run: async () => {
        try {
          await navigator.clipboard.writeText(item.id);
          setStatus({ key: "ui.entryIDCopied" });
        } catch { setStatus({ key: "ui.couldNotAccessTheSystemClipboard" }); }
      } },
    ]); };
    const firstError = issues.find(issue => issue.severity === "error" &&
      (issue.loc?.field === `${group}.${index}` || issue.loc?.field?.startsWith(`${group}.${index}.`)));

    const showTip = (element: Element) => {
      clearTimeout(tipTimer.current);
      if (quiet) return;
      tipTimer.current = setTimeout(() => {
        const rect = element.getBoundingClientRect();
        setTip({ x: rect.left, y: rect.bottom + 4, lines: [summary], error: firstError?.message });
      }, 300);
    };
    return {
      item, target, summary, count, hasError: Boolean(firstError),
      handlers: {
        onPointerEnter: (event: React.PointerEvent) => { if (event.pointerType !== "touch") showTip(event.currentTarget); },
        onPointerLeave: hideTip,
        onFocus: (event: React.FocusEvent) => showTip(event.currentTarget),
        onBlur: hideTip,
        onClick: () => { hideTip(); if (!press.suppressClick()) openEntry(group, item.id); },
        onPointerDown: (event: React.PointerEvent) => press.begin(event, menu),
        onPointerMove: press.move,
        onPointerUp: press.clear,
        onPointerCancel: press.clear,
        onContextMenu: (event: React.MouseEvent) => { event.preventDefault(); hideTip(); menu(event.clientX, event.clientY); },
      },
    };
  };

  const pendingTarget = pending && entryTarget(pending.entry);
  const dialogs: ReactNode = <>
    {status && <small role="status">{status}</small>}
    {adding && <EntryTypeDialog<string> options={adding === "conditions" ? conditionChoices : rewardChoices}
      onClose={() => setAdding(undefined)} onPick={type => { setAdding(undefined); pickType(adding, type); }} />}
    {pending?.entry.type === "enter_structure" && <StructureDialog initial={pending.entry}
      onClose={() => setPending(undefined)} onCommit={entry => append({ group: "conditions", entry })} />}
    {pending?.entry.type === "build_structure" && <BuildDialog quest={quest} initial={pending.entry}
      onClose={() => setPending(undefined)} onCommit={entry => append({ group: "conditions", entry })} />}
    {pending && pendingTarget && <ResourcePicker target={pendingTarget} onClose={() => setPending(undefined)} onCommit={(id, count, alternatives) => {
      if (pending.group === "conditions") append({ ...pending, entry: withResource(pending.entry, id, count, alternatives) });
      else append({ ...pending, entry: withResource(pending.entry, id, count, alternatives) });
    }} />}
    {pending?.entry.type === "xp" && <Modal title={uiText("ui.experience")} onClose={() => setPending(undefined)} onSubmit={event => {
      if (pending.group !== "rewards" || pending.entry.type !== "xp") return;
      const form = new FormData(event.currentTarget);
      append({ group: "rewards", entry: { ...pending.entry, amount: Number(form.get("amount")), unit: form.get("unit") === "levels" ? "levels" : "points" } });
      setPending(undefined);
    }} footer={<button className="primary">{uiText("ui.confirm")}</button>}>
      <label className="field">{uiText("ui.count")}<input name="amount" type="number" min={1} defaultValue={1} required /></label>
      <label className="field">{uiText("ui.experienceUnit")}<MiddleSelect name="unit"><option value="points">{uiText("ui.points")}</option><option value="levels">{uiText("ui.levels")}</option></MiddleSelect></label>
    </Modal>}
    {pending?.group === "rewards" && pending.entry.type === "scoreboard" && <Modal title={uiText("ui.scoreboard")} onClose={() => setPending(undefined)} onSubmit={event => {
      if (pending.group !== "rewards" || pending.entry.type !== "scoreboard") return;
      const form = new FormData(event.currentTarget);
      append({ group: "rewards", entry: { ...pending.entry, objective: String(form.get("objective")).trim(), amount: Number(form.get("amount")) } });
      setPending(undefined);
    }} footer={<button className="primary">{uiText("ui.confirm")}</button>}>
      <label className="field">{uiText("ui.objective")}<input name="objective" defaultValue={pending.entry.objective} maxLength={32} pattern=".*\S.*" required /></label>
      <label className="field">{uiText("ui.scoreAmount")}<input name="amount" type="number" step={1} min={-2147483647} max={2147483647} defaultValue={1} required
        onInput={event => event.currentTarget.setCustomValidity(Number(event.currentTarget.value) ? "" : uiText("ui.scoreAmountHint"))} />
        <Caption text="ui.scoreAmountHint" /></label>
    </Modal>}
    {counting && (() => {
      const item = (quest[counting.group] as (Condition | Reward)[]).find(row => row.id === counting.id);
      if (!item) return null;
      const key = "count" in item ? "count" : "amount" in item ? "amount" : undefined;
      if (!key) return null;
      const value = (item as Record<string, unknown>)[key] as number | string;
      const allowRange = item.type === "item";
      return <Modal title={uiText("ui.count")} onClose={() => setCounting(undefined)} onSubmit={event => {
        const input = event.currentTarget.elements.namedItem("count") as HTMLInputElement;
        const next = allowRange ? parseItemRewardCount(input.value) : Number(input.value);
        if (typeof next !== "string" && (next === undefined || !Number.isSafeInteger(next) || next < 1)) {
          input.setCustomValidity(uiText(allowRange ? "ui.enterAFixedQuantityOrARangeFor" : "ui.enterAPositiveWholeNumber"));
          input.reportValidity();
          return;
        }
        const patched = { ...item, [key]: next };
        onChange(counting.group === "conditions"
          ? { conditions: quest.conditions.map(row => row.id === item.id ? patched as Condition : row) }
          : { rewards: quest.rewards.map(row => row.id === item.id ? patched as Reward : row) });
        setCounting(undefined);
      }} footer={<button data-tour="detail-count-confirm" className="primary">{uiText("ui.confirm")}</button>}>
        <label className="field">{uiText("ui.count")}
          <input data-tour="detail-count" name="count" aria-label={uiText("ui.count")} type={allowRange ? "text" : "number"} min={1} step={1} defaultValue={value} required autoFocus
            onInput={event => event.currentTarget.setCustomValidity("")} />
          {allowRange && <Caption text="ui.enterAFixedQuantityOrARangeFor" />}
        </label>
      </Modal>;
    })()}
    {family && (() => {
      const item = quest.conditions.find(row => row.id === family);
      if (!item) return null;
      return <FamilyDialog entry={item as AnyOfCondition} onClose={() => setFamily(undefined)}
        onCommit={next => onChange({ conditions: quest.conditions.map(row => row.id === item.id ? next : row) })} />;
    })()}
    {tip && createPortal(<div className="entry-tooltip" role="tooltip" style={{ left: tip.x, top: tip.y }}>
      {tip.lines.map((line, i) => <div key={i} className={i ? "entry-tooltip-sub" : undefined}>{line}</div>)}
      {tip.error && <div className="entry-tooltip-error">{tip.error}</div>}
    </div>, document.body)}
  </>;
  return { entry, openAddMenu, dialogs, hideTip };
}
