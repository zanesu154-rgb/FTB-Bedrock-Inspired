import { EntryTypeIcon } from "./EntryTypeIcon";
import { useReleaseArt } from "../releaseArt";
import { useContext, useEffect, useState } from "react";
import type { Condition, Quest, Reward } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { openContextMenu, useMenuLongPress } from "../ContextMenu";
import { ResourceArt, ResourcePicker } from "../ResourcePicker";
import { describeResource, entryTarget, withResource } from "../resourceCatalog";
import { blankCondition, blankReward, conditionChoices, nextEntryId, rewardChoices } from "./EntryCards";
import { conditionSummary, rewardSummary } from "./summaries";

import { FieldIssues } from "./FieldIssues";

export type Group = "conditions" | "rewards";
type Pending = { group: "conditions"; entry: Condition } | { group: "rewards"; entry: Reward };

function needsPickerOrModal(entry: Condition | Reward): boolean {
  return Boolean(entryTarget(entry)) || entry.type === "xp";
}

export function EntryToolbar({ quest, onChange, onOpen }: {
  quest: Quest; onChange: (patch: Partial<Quest>) => void; onOpen?: (group: Group, id: string) => void;
}) {
  const { itemNames, iconUrls, uploadedIconIds, lang, siteLocale: locale } = useEditor();
  const [choosing, setChoosing] = useState<Group>();
  const [pending, setPending] = useState<Pending>();
  const [focusEntry, setFocusEntry] = useState<{ group: Group; id: string }>();
  const [clipboardStatus, setClipboardStatus] = useState("");
  const release = useReleaseArt();
  const press = useMenuLongPress();
  const context = { itemNames, lang, locale };
  const issues = useContext(FieldIssues);
  const append = (value: Pending, focusFirstInput = false) => {
    if (value.group === "conditions") onChange({ conditions: [...quest.conditions, value.entry] });
    else onChange({ rewards: [...quest.rewards, value.entry] });
    onOpen?.(value.group, value.entry.id);
    if (focusFirstInput) setFocusEntry({ group: value.group, id: value.entry.id });
  };
  useEffect(() => {
    if (!focusEntry) return;
    const list = focusEntry.group === "conditions" ? quest.conditions : quest.rewards;
    if (!list.some(entry => entry.id === focusEntry.id)) return;
    const card = document.querySelector<HTMLElement>(`[data-entry-key="${CSS.escape(focusEntry.group + "/" + focusEntry.id)}"]`);
    if (!card) return;
    const details = card.closest("details");
    if (details) details.open = true;
    const firstInput = card.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)');
    (firstInput ?? card).focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setFocusEntry(undefined);
  }, [focusEntry, quest.conditions, quest.rewards]);
  useEffect(() => {
    if (!pending) return;
    if (!needsPickerOrModal(pending.entry)) {
      append(pending, true);
      setPending(undefined);
    }
  }, [pending]);
  const nextId = (group: Group) => nextEntryId(quest[group], group === "conditions" ? "cond" : "reward");
  const openCard = (group: Group, id: string) => {
    if (onOpen) { onOpen(group, id); return; }
    const card = document.querySelector<HTMLElement>(`[data-entry-key="${CSS.escape(group + "/" + id)}"]`);
    const details = card?.closest("details");
    if (details) details.open = true;
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const row = (group: Group, label: string) => <div className="entry-toolbar-row">
    <span>{uiText(label)}</span>
    <div className="entry-toolbar-icons">{quest[group].map((entry, index) => {
      const target = entryTarget(entry);
      const art = target && describeResource(target.kind, target.id, context, iconUrls, release, uploadedIconIds);
      const condition = group === "conditions" ? entry as Condition : undefined;
      const reward = group === "rewards" ? entry as Reward : undefined;
      const summary = condition ? conditionSummary(condition, context) : rewardSummary(reward!, context);
      const source = condition ? conditionChoices[condition.type][0] : rewardChoices[reward!.type][0];
      const count = "count" in entry ? entry.count : "amount" in entry ? entry.amount : undefined;
      const contextMenu = (x: number, y: number) => openContextMenu(x, y, [
        { label: uiText("编辑"), run: () => openCard(group, entry.id) },
        { label: uiText("用作任务图标"), disabled: condition?.type !== "collect", run: () => {
          if (condition?.type === "collect") onChange({ icon: condition.itemId });
        } },
        { label: uiText("复制"), run: () => {
          const id = nextId(group);
          if (condition) append({ group: "conditions", entry: { ...condition, id } });
          else if (reward) append({ group: "rewards", entry: { ...reward, id } });
        } },
        { label: uiText("删除"), run: () => {
          if (group === "conditions") onChange({ conditions: quest.conditions.filter(row => row.id !== entry.id) });
          else onChange({ rewards: quest.rewards.filter(row => row.id !== entry.id) });
        } },
        { label: uiText("复制 ID"), run: async () => {
          try {
            await navigator.clipboard.writeText(entry.id);
            setClipboardStatus(uiText("已复制条目 ID"));
          } catch { setClipboardStatus(uiText("无法访问系统剪贴板")); }
        } },
      ]);
      const hasError = issues.some(issue => issue.severity === "error" &&
        (issue.loc?.field === `${group}.${index}` || issue.loc?.field?.startsWith(`${group}.${index}.`)));
      return <button data-entry-error={hasError || undefined} key={entry.id} type="button" title={summary} aria-label={summary}
        onClick={() => { if (!press.suppressClick()) openCard(group, entry.id); }}
        onPointerDown={event => press.begin(event, contextMenu)} onPointerMove={press.move} onPointerUp={press.clear} onPointerCancel={press.clear}
        onContextMenu={event => { event.preventDefault(); contextMenu(event.clientX, event.clientY); }}>
        {art?.icon ? <ResourceArt icon={art.icon} entityId={art.id} label={art[locale]} fallback={<EntryTypeIcon source={source} />} />
          : <EntryTypeIcon source={source} />}
        {count !== undefined && <small>{count}</small>}
        {hasError && <span className="entry-error-dot" aria-label={uiText("校验错误")} />}
      </button>;
    })}
    <button type="button" className="entry-toolbar-add" aria-label={uiText(group === "conditions" ? "添加条件" : "添加奖励")}
      onClick={() => { setClipboardStatus(""); setChoosing(group); }}>+</button></div>
  </div>;
  const pickType = (type: string) => {
    if (!choosing) return;
    const value: Pending = choosing === "conditions"
      ? { group: "conditions", entry: blankCondition(nextId(choosing), type as Condition["type"]) }
      : { group: "rewards", entry: blankReward(nextId(choosing), type as Reward["type"]) };
    setChoosing(undefined);
    if (!needsPickerOrModal(value.entry)) append(value, true);
    else setPending(value);
  };
  const target = pending && entryTarget(pending.entry);
  return <div className="entry-toolbar">
    {row("conditions", "条件")}{row("rewards", "奖励")}
    {clipboardStatus && <small role="status">{clipboardStatus}</small>}
    {choosing && <Modal title={uiText("选择类型")} onClose={() => setChoosing(undefined)} onSubmit={() => {}} footer={null}>
      <div className="entry-type-options">{Object.entries(choosing === "conditions" ? conditionChoices : rewardChoices).map(([type, [source, title, help]]) =>
        <button key={type} type="button" onClick={() => pickType(type)}><EntryTypeIcon source={source} /><strong>{uiText(title)}</strong><small>{uiText(help)}</small></button>)}</div>
    </Modal>}
    {pending && target && <ResourcePicker target={target} onClose={() => setPending(undefined)} onCommit={(id, count) => {
      if (pending.group === "conditions") append({ ...pending, entry: withResource(pending.entry, id, count) });
      else append({ ...pending, entry: withResource(pending.entry, id, count) });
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
  </div>;
}
