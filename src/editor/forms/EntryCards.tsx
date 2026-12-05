import { useState, type ReactNode } from "react";
import type { Condition, Quest, Reward } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { ItemPicker } from "../ItemPicker";
import { Caption, Field } from "./Field";
import { useFieldIssues } from "./FieldIssues";
import { conditionSummary, rewardSummary } from "./summaries";

export const conditionChoices = {
  collect: ["▣", "收集", "检查玩家背包中的指定物品。"],
  kill: ["⚔", "击杀", "记录玩家击败指定实体的次数。"],
  reach_dimension: ["◈", "到达维度", "检测玩家是否进入目标维度。"],
  reach_biome: ["♧", "到达群系", "检测玩家是否进入目标群系。"],
  checkmark: ["✓", "手动勾选", "由玩家在任务书中手动完成。"],
} as const;
const rewards = {
  item: ["▣", "物品", "发放指定物品。"],
  xp: ["✦", "经验", "发放经验点数或等级。"],
} as const;
type Choice = readonly [string, string, string];
type EntryProps = { quest: Quest; onChange: (patch: Partial<Quest>) => void };

function EntryCard<T extends string>({ index, count, kind, options, summary, onType, onMove, onRemove, children }: {
  index: number; count: number; kind: T; options: Record<T, Choice>; summary: string; onType: (value: T) => void;
  onMove: (index: number) => void; onRemove: () => void; children: ReactNode;
}) {
  const [picking, setPicking] = useState(false);
  const [icon, title] = options[kind];
  return <article className="entry-card">
    <header><span className="entry-ordinal">{index + 1}</span><span className="entry-type-icon" aria-hidden="true">{icon}</span>
      <strong>{uiText(title)}</strong><button className="ghost" onClick={() => setPicking(true)}>{uiText("更换")}</button></header>
    <p className="entry-summary">{summary}</p>
    {children}
    <footer>
      <button className="ghost" disabled={index === 0} onClick={() => onMove(index - 1)}>{uiText("上移")}</button>
      <button className="ghost" disabled={index + 1 === count} onClick={() => onMove(index + 1)}>{uiText("下移")}</button>
      <button className="ghost" onClick={onRemove}>{uiText("删除")}</button>
    </footer>
    {picking && <Modal title={uiText("选择类型")} onClose={() => setPicking(false)} onSubmit={() => setPicking(false)} footer={null}>
      <div className="entry-type-options">{(Object.keys(options) as T[]).map(value => {
        const [symbol, label, help] = options[value];
        return <button type="button" key={value} aria-pressed={value === kind} onClick={() => {
          if (value !== kind) onType(value);
          setPicking(false);
        }}><span aria-hidden="true">{symbol}</span><strong>{uiText(label)}</strong><small>{uiText(help)}</small></button>;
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

function nextId(entries: { id: string }[], prefix: string) {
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

export function Conditions({ quest, onChange }: EntryProps) {
  const context = useContextForSummary();
  const issue = useFieldIssues("conditions");
  const editLocale = useEditor(state => state.editLocale);
  const setConditionText = useEditor(state => state.setConditionText);
  const entries = quest.conditions;
  const change = (conditions: Condition[]) => onChange({ conditions });
  return <div>
    {entries.map((entry, index) => {
      const replace = (value: Condition) => change(changeAt(entries, index, value));
      const summary = conditionSummary(entry, context);
      const placeholder = conditionSummary(entry, { ...context, locale: editLocale });
      return <EntryCard key={entry.id} index={index} count={entries.length} kind={entry.type} options={conditionChoices}
        summary={summary} onType={kind => replace({ ...blankCondition(entry.id, kind), ...(entry.textKey ? { textKey: entry.textKey } : {}) })}
        onMove={next => change(move(entries, index, next))} onRemove={() => change(entries.filter((_, i) => i !== index))}>
        {entry.type === "collect" && <ItemPicker field={`conditions.${index}.itemId`} value={entry.itemId} onCommit={itemId => replace({ ...entry, itemId })} />}
        {entry.type === "kill" && <Field field={`conditions.${index}.entityId`} label={uiText("实体")} value={entry.entityId} onCommit={entityId => replace({ ...entry, entityId })} />}
        {entry.type === "reach_dimension" && <Field field={`conditions.${index}.dimensionId`} label={uiText("维度")} value={entry.dimensionId} onCommit={dimensionId => replace({ ...entry, dimensionId })} />}
        {entry.type === "reach_biome" && <Field field={`conditions.${index}.biomeId`} label={uiText("群系")} value={entry.biomeId} onCommit={biomeId => replace({ ...entry, biomeId })} />}
        {"count" in entry && <Field field={`conditions.${index}.count`} label={uiText("数量")} value={String(entry.count)} onCommit={value => replace({ ...entry, count: Number(value) })} />}
        {entry.type === "collect" && <label className="entry-checkbox"><input type="checkbox" checked={entry.consume === true}
          onChange={event => replace({ ...entry, consume: event.target.checked })} />{uiText("消耗")}</label>}
        <Field field={`conditions.${index}.textKey`} label={uiText("显示文字")}
          value={entry.textKey ? context.lang[editLocale][entry.textKey] ?? "" : ""} placeholder={placeholder} hint={uiText("留空时使用上面的默认文案。")}
          onCommit={value => setConditionText(quest.id, entry.id, value)} />
      </EntryCard>;
    })}
    {issue.feedback}
    <button {...issue.attributes} className="ghost" onClick={() => change([...entries, blankCondition(nextId(entries, "cond"), "checkmark")])}>+ {uiText("添加条件")}</button>
  </div>;
}

export function Rewards({ quest, onChange }: EntryProps) {
  const context = useContextForSummary();
  const entries = quest.rewards;
  const change = (rewards: Reward[]) => onChange({ rewards });
  const blank = (id: string, type: Reward["type"]): Reward => type === "item"
    ? { id, type, itemId: "minecraft:torch", count: 1 } : { id, type, amount: 1, unit: "points" };
  return <div>
    {entries.map((entry, index) => {
      const replace = (value: Reward) => change(changeAt(entries, index, value));
      return <EntryCard key={entry.id} index={index} count={entries.length} kind={entry.type} options={rewards}
        summary={rewardSummary(entry, context)} onType={kind => replace({ ...blank(entry.id, kind), ...(entry.textKey ? { textKey: entry.textKey } : {}) })}
        onMove={next => change(move(entries, index, next))} onRemove={() => change(entries.filter((_, i) => i !== index))}>
        {entry.type === "item" && <ItemPicker field={`rewards.${index}.itemId`} value={entry.itemId} onCommit={itemId => replace({ ...entry, itemId })} />}
        <Field field={`rewards.${index}.${entry.type === "item" ? "count" : "amount"}`} label={uiText("数量")} value={String(entry.type === "item" ? entry.count : entry.amount)}
          onCommit={value => replace(entry.type === "item" ? { ...entry, count: Number(value) } : { ...entry, amount: Number(value) })} />
        {entry.type === "xp" && <label className="field">{uiText("经验单位")}
          <RewardUnit field={`rewards.${index}.unit`} value={entry.unit} onChange={unit => replace({ ...entry, unit })} /><Caption text="经验点数与玩家等级按不同单位计算。" />
        </label>}
      </EntryCard>;
    })}
    <button className="ghost" onClick={() => change([...entries, blank(nextId(entries, "reward"), "item")])}>+ {uiText("添加奖励")}</button>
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

