import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { whenClause, whenIsActive } from "../../export/whenText";
import { anyOfKind, conditionTargets } from "../../schema/anyOf";
import { parseItemRewardCount, type Condition, type Quest, type Reward } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { openContextMenu, useMenuLongPress } from "../ContextMenu";
import { ResourcePicker } from "../ResourcePicker";
import { entryTarget, withResource } from "../resourceCatalog";
import { type AnyOfCondition } from "../../schema/anyOf";
import { blankCondition, blankReward, conditionChoices, nextEntryId, rewardChoices } from "./EntryCards";
import { EntryTypeIcon } from "./EntryTypeIcon";
import { FamilyDialog } from "./FamilyDialog";
import { FieldIssues } from "./FieldIssues";
import { Caption } from "./Field";
import { conditionSummary, resourceName, rewardSummary } from "./summaries";

export type Group = "conditions" | "rewards";
type Pending = { group: "conditions"; entry: Condition } | { group: "rewards"; entry: Reward };

function needsPickerOrModal(entry: Condition | Reward): boolean {
  return Boolean(entryTarget(entry)) || entry.type === "xp";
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
  const { itemNames, lang, siteLocale: locale } = useEditor();
  const [pending, setPending] = useState<Pending>();
  const [counting, setCounting] = useState<{ group: Group; id: string }>();
  const [family, setFamily] = useState<string>();
  const [tip, setTip] = useState<{ x: number; y: number; lines: string[]; error?: string }>();
  const [status, setStatus] = useState("");
  const tipTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(tipTimer.current), []);
  const press = useMenuLongPress();
  const issues = useContext(FieldIssues);
  const context = { itemNames, lang, locale };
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
    setStatus("");
    hideTip();
    onMenu?.();
    const choices = group === "conditions" ? conditionChoices : rewardChoices;
    openContextMenu(x, y, Object.entries(choices).map(([type, [source, title]]) => ({
      label: uiText(title), icon: <EntryTypeIcon source={source} />, run: () => pickType(group, type),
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
      { label: uiText("编辑"), run: () => openEntry(group, item.id) },
      ...(count !== undefined ? [{ label: uiText("数量…"), run: () => setCounting({ group, id: item.id }) }] : []),
      ...(canFamily ? [{ label: uiText(isAnyOf ? "编辑备选…" : "转为同源家族…"), run: () => setFamily(item.id) }] : []),
      { label: uiText("用作任务图标"), disabled: !iconTarget, run: () => { if (iconTarget) onChange({ icon: iconTarget }); } },
      { label: uiText("上移"), disabled: index === 0, run: () => moveTo(index - 1) },
      { label: uiText("下移"), disabled: index === list.length - 1, run: () => moveTo(index + 1) },
      { label: uiText("复制"), run: () => {
        const id = nextId(group);
        if (condition) append({ group: "conditions", entry: { ...condition, id } });
        else if (reward) append({ group: "rewards", entry: { ...reward, id } });
      } },
      { label: uiText("删除"), run: () => {
        if (group === "conditions") onChange({ conditions: quest.conditions.filter(row => row.id !== item.id) });
        else onChange({ rewards: quest.rewards.filter(row => row.id !== item.id) });
      } },
      { label: uiText("复制 ID"), run: async () => {
        try {
          await navigator.clipboard.writeText(item.id);
          setStatus(uiText("已复制条目 ID"));
        } catch { setStatus(uiText("无法访问系统剪贴板")); }
      } },
    ]); };
    const firstError = issues.find(issue => issue.severity === "error" &&
      (issue.loc?.field === `${group}.${index}` || issue.loc?.field?.startsWith(`${group}.${index}.`)));
    const when = condition && "when" in condition && whenIsActive(condition.when)
      ? whenClause(condition.when, locale, (id, kind) => resourceName(id, kind === "dimension" ? "reach_dimension" : "reach_biome", context)) : undefined;
    const showTip = (element: Element) => {
      clearTimeout(tipTimer.current);
      if (quiet) return;
      tipTimer.current = setTimeout(() => {
        const rect = element.getBoundingClientRect();
        setTip({ x: rect.left, y: rect.bottom + 4, lines: [summary, ...(when ? [when] : [])], error: firstError?.message });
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
    {pending && pendingTarget && <ResourcePicker target={pendingTarget} onClose={() => setPending(undefined)} onCommit={(id, count, alternatives) => {
      if (pending.group === "conditions") append({ ...pending, entry: withResource(pending.entry, id, count, alternatives) });
      else append({ ...pending, entry: withResource(pending.entry, id, count, alternatives) });
    }} />}
    {pending?.entry.type === "xp" && <Modal title={uiText("经验")} onClose={() => setPending(undefined)} onSubmit={event => {
      if (pending.group !== "rewards" || pending.entry.type !== "xp") return;
      const form = new FormData(event.currentTarget);
      append({ group: "rewards", entry: { ...pending.entry, amount: Number(form.get("amount")), unit: form.get("unit") === "levels" ? "levels" : "points" } });
      setPending(undefined);
    }} footer={<button className="primary">{uiText("确认")}</button>}>
      <label className="field">{uiText("数量")}<input name="amount" type="number" min={1} defaultValue={1} required /></label>
      <label className="field">{uiText("经验单位")}<select name="unit"><option value="points">{uiText("点数")}</option><option value="levels">{uiText("等级")}</option></select></label>
    </Modal>}
    {counting && (() => {
      const item = (quest[counting.group] as (Condition | Reward)[]).find(row => row.id === counting.id);
      if (!item) return null;
      const key = "count" in item ? "count" : "amount" in item ? "amount" : undefined;
      if (!key) return null;
      const value = (item as Record<string, unknown>)[key] as number | string;
      const allowRange = item.type === "item";
      return <Modal title={uiText("数量")} onClose={() => setCounting(undefined)} onSubmit={event => {
        const input = event.currentTarget.elements.namedItem("count") as HTMLInputElement;
        const next = allowRange ? parseItemRewardCount(input.value) : Number(input.value);
        if (typeof next !== "string" && (next === undefined || !Number.isSafeInteger(next) || next < 1)) {
          input.setCustomValidity(uiText(allowRange ? "输入固定数量或区间，例如 3 或 2-6。" : "数量必须为正整数。"));
          input.reportValidity();
          return;
        }
        const patched = { ...item, [key]: next };
        onChange(counting.group === "conditions"
          ? { conditions: quest.conditions.map(row => row.id === item.id ? patched as Condition : row) }
          : { rewards: quest.rewards.map(row => row.id === item.id ? patched as Reward : row) });
        setCounting(undefined);
      }} footer={<button className="primary">{uiText("确认")}</button>}>
        <label className="field">{uiText("数量")}
          <input name="count" aria-label={uiText("数量")} type={allowRange ? "text" : "number"} min={1} step={1} defaultValue={value} required autoFocus
            onInput={event => event.currentTarget.setCustomValidity("")} />
          {allowRange && <Caption text="输入固定数量或区间，例如 3 或 2-6。" />}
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
