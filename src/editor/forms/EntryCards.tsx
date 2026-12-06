import { BTB_CHECK } from "../../skin/btb";
import { EntryTypeIcon, type EntryTypeIconSource } from "./EntryTypeIcon";
import { useReleaseArt } from "../releaseArt";
import { useState, type ReactNode } from "react";
import type { Condition, Quest, Reward } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { ResourceArt, ResourceField } from "../ResourcePicker";
import { describeResource, entryTarget, withResource } from "../resourceCatalog";
import { Caption, Field } from "./Field";
import { useFieldIssues } from "./FieldIssues";
import { conditionSummary, rewardSummary } from "./summaries";

export const conditionChoices = {
  collect: ["minecraft:oak_planks", "收集", "检查玩家背包中的指定物品。"],
  kill: ["minecraft:iron_sword", "击杀", "记录玩家击败指定实体的次数。"],
  reach_dimension: ["minecraft:netherrack", "到达维度", "检测玩家是否进入目标维度。"],
  reach_biome: ["minecraft:grass_block", "到达群系", "检测玩家是否进入目标群系。"],
  checkmark: [BTB_CHECK, "手动勾选", "由玩家在任务书中手动完成。"],
} as const;
export const rewardChoices = {
  item: ["minecraft:oak_planks", "物品", "发放指定物品。"],
  xp: ["minecraft:experience_bottle", "经验", "发放经验点数或等级。"],
} as const;
type Choice = readonly [EntryTypeIconSource, string, string];
type EntryProps = { onlyId?: string; quest: Quest; advanced: boolean; onChange: (patch: Partial<Quest>) => void };

function EntryCard<T extends string>({ entryKey, art, index, count, kind, options, summary, onType, onMove, onRemove, children }: {
  entryKey: string; art?: ReactNode; index: number; count: number; kind: T; options: Record<T, Choice>; summary: string; onType: (value: T) => void;
  onMove: (index: number) => void; onRemove: () => void; children: ReactNode;
}) {
  const [picking, setPicking] = useState(false);
  const [icon, title] = options[kind];
  return <article className="entry-card" data-entry-key={entryKey} tabIndex={-1}>
    <header><span className="entry-ordinal">{index + 1}</span>{art ?? <EntryTypeIcon source={icon} />}
      <strong>{uiText(title)}</strong><button type="button" className="ghost" onClick={() => setPicking(true)}>{uiText("更换")}</button></header>
    <p className="entry-summary">{summary}</p>
    {children}
    <footer>
      <button type="button" className="ghost" disabled={index === 0} onClick={() => onMove(index - 1)}>{uiText("上移")}</button>
      <button type="button" className="ghost" disabled={index + 1 === count} onClick={() => onMove(index + 1)}>{uiText("下移")}</button>
      <button type="button" className="ghost" onClick={onRemove}>{uiText("删除")}</button>
    </footer>
    {picking && <Modal title={uiText("选择类型")} onClose={() => setPicking(false)} onSubmit={() => setPicking(false)} footer={null}>
      <div className="entry-type-options">{(Object.keys(options) as T[]).map(value => {
        const [source, label, help] = options[value];
        return <button type="button" key={value} aria-pressed={value === kind} onClick={() => {
          if (value !== kind) onType(value);
          setPicking(false);
        }}><EntryTypeIcon source={source} /><strong>{uiText(label)}</strong><small>{uiText(help)}</small></button>;
      })}</div>
    </Modal>}
  </article>;
}

function changeAt<T>(entries: T[], index: number, entry: T) {
  return entries.map((value, i) => i === index ? entry : value);
}

function move<T>(entries: T[], index: number, next: number) {
  const copy = entries.slice();
  [copy[index], copy[next]] = [copy[next], copy[index]];
  return copy;
}

export function nextEntryId(entries: { id: string }[], prefix: string) {
  let suffix = entries.length + 1;
  while (entries.some(entry => entry.id === `${prefix}_${suffix}`)) suffix++;
  return `${prefix}_${suffix}`;
}

function useContextForSummary() {
  const locale = useEditor(state => state.siteLocale);
  const lang = useEditor(state => state.lang);
  const itemNames = useEditor(state => state.itemNames);
  return { locale, lang, itemNames };
}

export function Conditions({ quest, advanced, onChange, onlyId }: EntryProps) {
  const context = useContextForSummary();
  const release = useReleaseArt();
  const uploadedIconIds = useEditor(state => state.uploadedIconIds);
  const icons = useEditor(state => state.iconUrls);
  const issue = useFieldIssues("conditions");
  const editLocale = useEditor(state => state.editLocale);
  const setConditionText = useEditor(state => state.setConditionText);
  const entries = quest.conditions;
  const change = (conditions: Condition[]) => onChange({ conditions });
  return <div>
    {entries.map((entry, index) => {
      if (onlyId && entry.id !== onlyId) return null;
      const replace = (value: Condition) => change(changeAt(entries, index, value));
      const summary = conditionSummary(entry, context);
      const placeholder = conditionSummary(entry, { ...context, locale: editLocale });
      const entity = entry.type === "kill" ? describeResource("entity", entry.entityId, context, icons, release, uploadedIconIds) : undefined;
      return <EntryCard art={entity && <ResourceArt icon={entity.icon} entityId={entity.id} label={entity[context.locale]} />}
        key={entry.id} entryKey={`conditions/${entry.id}`} index={index} count={entries.length} kind={entry.type} options={conditionChoices}
        summary={summary} onType={kind => replace({ ...blankCondition(entry.id, kind), ...(entry.textKey ? { textKey: entry.textKey } : {}) })}
        onMove={next => change(move(entries, index, next))} onRemove={() => change(entries.filter((_, i) => i !== index))}>
        {entry.type !== "checkmark" && <ResourceField advanced={advanced} target={entryTarget(entry)!}
          field={`conditions.${index}.${entry.type === "collect" ? "itemId" : entry.type === "kill" ? "entityId" : entry.type === "reach_biome" ? "biomeId" : "dimensionId"}`}
          onCommit={(id, count) => replace(withResource(entry, id, count))} />}
        {"count" in entry && <Field field={`conditions.${index}.count`} label={uiText("数量")} value={String(entry.count)} onCommit={value => replace({ ...entry, count: Number(value) })} />}
        {entry.type === "collect" && <label className="entry-checkbox"><input type="checkbox" checked={entry.consume === true}
          onChange={event => replace({ ...entry, consume: event.target.checked })} />{uiText("消耗")}</label>}
        <Field field={`conditions.${index}.textKey`} label={uiText("显示文字")}
          value={entry.textKey ? context.lang[editLocale][entry.textKey] ?? "" : ""} placeholder={placeholder} hint={uiText("留空时使用上面的默认文案。")}
          onCommit={value => setConditionText(quest.id, entry.id, value)} />
      </EntryCard>;
    })}
    {issue.feedback}
    {!onlyId && <button type="button" {...issue.attributes} className="ghost" onClick={() => change([...entries, blankCondition(nextEntryId(entries, "cond"), "checkmark")])}>+ {uiText("添加条件")}</button>}
  </div>;
}

export function Rewards({ quest, advanced, onChange, onlyId }: EntryProps) {
  const context = useContextForSummary();
  const entries = quest.rewards;
  const change = (rewards: Reward[]) => onChange({ rewards });
  return <div>
    {entries.map((entry, index) => {
      if (onlyId && entry.id !== onlyId) return null;
      const replace = (value: Reward) => change(changeAt(entries, index, value));
      return <EntryCard key={entry.id} entryKey={`rewards/${entry.id}`} index={index} count={entries.length} kind={entry.type} options={rewardChoices}
        summary={rewardSummary(entry, context)} onType={kind => replace({ ...blankReward(entry.id, kind), ...(entry.textKey ? { textKey: entry.textKey } : {}) })}
        onMove={next => change(move(entries, index, next))} onRemove={() => change(entries.filter((_, i) => i !== index))}>
        {entry.type === "item" && <ResourceField advanced={advanced} target={entryTarget(entry)!} field={`rewards.${index}.itemId`} onCommit={(id, count) => replace(withResource(entry, id, count))} />}
        <Field field={`rewards.${index}.${entry.type === "item" ? "count" : "amount"}`} label={uiText("数量")} value={String(entry.type === "item" ? entry.count : entry.amount)}
          onCommit={value => replace(entry.type === "item" ? { ...entry, count: Number(value) } : { ...entry, amount: Number(value) })} />
        {entry.type === "xp" && <label className="field">{uiText("经验单位")}
          <RewardUnit field={`rewards.${index}.unit`} value={entry.unit} onChange={unit => replace({ ...entry, unit })} /><Caption text="经验点数与玩家等级按不同单位计算。" />
        </label>}
      </EntryCard>;
    })}
    {!onlyId && <button type="button" className="ghost" onClick={() => change([...entries, blankReward(nextEntryId(entries, "reward"), "item")])}>+ {uiText("添加奖励")}</button>}
  </div>;
}

function RewardUnit({ field, value, onChange }: { field: string; value: "points" | "levels"; onChange: (unit: "points" | "levels") => void }) {
  const { attributes, feedback } = useFieldIssues(field);
  return <><select {...attributes} value={value} onChange={event => onChange(event.target.value as "points" | "levels")}>
    <option value="points">{uiText("点数")}</option><option value="levels">{uiText("等级")}</option>
  </select>{feedback}</>;
}

export function blankCondition(id: string, type: Condition["type"]): Condition {
  if (type === "collect") return { id, type, itemId: "minecraft:oak_planks", count: 1 };
  if (type === "kill") return { id, type, entityId: "minecraft:zombie", count: 1 };
  if (type === "reach_dimension") return { id, type, dimensionId: "minecraft:nether" };
  if (type === "reach_biome") return { id, type, biomeId: "minecraft:hell" };
  return { id, type: "checkmark" };
}


export function blankReward(id: string, type: Reward["type"]): Reward {
  return type === "item" ? { id, type, itemId: "minecraft:torch", count: 1 } : { id, type, amount: 1, unit: "points" };
}
