import { BTB_CHECK } from "../../skin/btb";
import { EntryTypeIcon, type EntryTypeIconSource } from "./EntryTypeIcon";
import { timeArt, useReleaseArt } from "../releaseArt";
import { useRef, useState, type ReactNode } from "react";
import { normalizeLootTable, parseItemRewardCount, type Condition, type LeafReward, type Quest, type Reward } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { ResourceArt, ResourceField } from "../ResourcePicker";
import { describeResource, entryTarget, withResource } from "../resourceCatalog";
import { supportsWhen, WhenFields } from "./WhenFields";
import { AnyOfFields } from "./AnyOfFields";
import { supportsAnyOf } from "../../schema/anyOf";
import { Caption, Field } from "./Field";
import { useFieldIssues } from "./FieldIssues";
import { conditionPlaceholder } from "../editLanguage";
import { conditionSummary, rewardSummary } from "./summaries";
import { ENTITY_FAMILY_ART } from "../../skin/itemFamilies";
import { LOTTERY_RARITIES, type Rarity } from "../../export/lottery";
import { LOOT_TABLE_GROUPS, OFFICIAL_LOOT_TABLES, lootTableGroup, lootTableName } from "../lootTables";

export const conditionChoices = {
  collect: ["minecraft:oak_planks", "收集", "检查玩家背包中的指定物品。"],
  kill: ["minecraft:iron_sword", "击杀", "记录玩家击败指定实体或实体家族的次数。"],
  break_block: ["minecraft:coal", "破坏方块", "记录玩家破坏指定方块的次数。"],
  place_block: ["minecraft:grass_block", "放置方块", "记录玩家放置指定方块的次数。"],
  interact_entity: ["minecraft:emerald", "交互实体", "记录玩家与指定实体交互的次数。"],
  use_item: ["minecraft:ender_pearl", "使用物品", "记录玩家使用指定物品的次数。"],
  reach_dimension: ["minecraft:netherrack", "到达维度", "检测玩家是否进入目标维度。"],
  reach_biome: ["minecraft:grass_block", "到达群系", "检测玩家是否进入目标群系。"],
  reach_height: ["minecraft:elytra", "到达高度", "检测玩家是否到达指定高度。"],
  reach_area: ["minecraft:compass", "到达区域", "检测玩家是否进入指定维度中的坐标区域。"],
  has_tag: ["minecraft:name_tag", "拥有标签", "检测玩家是否拥有指定标签。"],
  scoreboard: ["minecraft:oak_sign", "计分板分数", "检测玩家在指定计分板目标上的分数是否达标。"],
  script_event: ["minecraft:command_block", "外部信号", "接收外部附加包或命令以玩家身份发送的信号。"],
  checkmark: [BTB_CHECK, "手动勾选", "由玩家在任务书中手动完成。"],
} as const;
/** Rarity names, lowest first; each has its own frame in the lottery. */
const RARITY_LABELS: Record<Rarity, readonly [en: string, zh: string]> = {
  common: ["Common", "普通"], uncommon: ["Uncommon", "优秀"], rare: ["Rare", "稀有"], epic: ["Epic", "史诗"], legend: ["Legendary", "传说"],
};

/** Rarity picker for a reward or a lottery / choice option: frame in the lottery, name colour in tooltips. */
function RaritySelect<T extends { rarity?: Rarity }>({ value, onChange }: { value: T; onChange: (next: T) => void }) {
  const locale = useEditor(state => state.locale);
  return <select data-tour="rarity" aria-label={uiText("稀有度")} value={value.rarity ?? "common"} onChange={event => {
    const rarity = event.target.value as Rarity;
    const { rarity: _rarity, ...rest } = value;
    onChange((rarity === "common" ? rest : { ...rest, rarity }) as T);
  }}>
    {LOTTERY_RARITIES.map(entry => <option key={entry} value={entry}>{RARITY_LABELS[entry][locale === "zh_CN" ? 1 : 0]}</option>)}
  </select>;
}

const COMMON_FAMILIES = [
  "monster", "undead", "arthropod", "zombie", "skeleton", "illager", "villager", "aquatic", "mob", "player",
] as const;

/** Vanilla entity families, common ones first (official names from the behavior pack). */
function FamilyPicker({ value, locale, onChange }: { value: string; locale: "en_US" | "zh_CN"; onChange: (family: string) => void }) {
  const label = (id: string) => `${ENTITY_FAMILY_ART[id].name[locale]} · ${id}`;
  const common = COMMON_FAMILIES.filter(id => ENTITY_FAMILY_ART[id]);
  const rest = Object.keys(ENTITY_FAMILY_ART).filter(id => !common.includes(id as typeof common[number]))
    .sort((a, b) => ENTITY_FAMILY_ART[a].name[locale].localeCompare(ENTITY_FAMILY_ART[b].name[locale], locale === "zh_CN" ? "zh" : "en"));
  return <label className="field">{uiText("实体家族")}
    <select value={ENTITY_FAMILY_ART[value] ? value : ""} onChange={event => { if (event.target.value) onChange(event.target.value); }}>
      <option value="">{uiText("自定义")}</option>
      <optgroup label={uiText("常用")}>{common.map(id => <option key={id} value={id}>{label(id)}</option>)}</optgroup>
      <optgroup label={uiText("全部")}>{rest.map(id => <option key={id} value={id}>{label(id)}</option>)}</optgroup>
    </select>
  </label>;
}

/** Vanilla loot tables grouped by where they come from; custom paths stay in the text field below. */
function LootTablePicker({ value, locale, onChange }: { value: string; locale: "en_US" | "zh_CN"; onChange: (table: string) => void }) {
  const index = locale === "zh_CN" ? 1 : 0;
  return <label className="field">{uiText("原版战利品表")}
    <select value={OFFICIAL_LOOT_TABLES.includes(value) ? value : ""} onChange={event => { if (event.target.value) onChange(event.target.value); }}>
      <option value="">{uiText("自定义")}</option>
      {LOOT_TABLE_GROUPS.map(group => <optgroup key={group.id} label={group.name[index]}>
        {OFFICIAL_LOOT_TABLES.filter(path => lootTableGroup(path) === group.id).map(path => <option key={path} value={path}>
          {lootTableName(path, locale) ?? path}
        </option>)}
      </optgroup>)}
    </select>
  </label>;
}
export const rewardChoices = {
  item: ["minecraft:oak_planks", "物品", "发放指定物品。"],
  xp: ["minecraft:experience_bottle", "经验", "发放经验点数或等级。"],
  command: ["minecraft:command_block", "命令", "以领取玩家身份执行一条命令。"],
  loot_table: ["minecraft:chest", "战利品表", "在玩家脚下生成指定战利品表的掉落物。"],
  random: ["textures/ui/random_dice", "随机奖励", "按权重从候选池中随机抽取 1 项发放。"],
  choice: ["textures/ui/icon_blackfriday", "自选奖励", "让玩家从 2～4 项奖励中任选 1 项领取。"],
} as const;
type Choice = readonly [EntryTypeIconSource, string, string];
type EntryProps = {
  onlyId?: string; quest: Quest; advanced: boolean; onChange: (patch: Partial<Quest>) => void; limit?: number;
};

function EntryCard<T extends string>({ entryKey, art, index, count, kind, options, summary, onType, onMove, onRemove, children }: {
  entryKey: string; art?: ReactNode; index: number; count: number; kind: T; options: Record<T, Choice>; summary: ReactNode; onType: (value: T) => void;
  onMove: (index: number) => void; onRemove: () => void; children: ReactNode;
}) {
  const [picking, setPicking] = useState(false);
  const [icon, title] = options[kind];
  return <article className="entry-card" data-entry-key={entryKey}
    data-tour={index === count - 1 ? (entryKey.startsWith("conditions/") ? "last-condition" : "last-reward") : undefined} tabIndex={-1}>
    <header><span className="entry-ordinal">{index + 1}</span>{art ?? <EntryTypeIcon source={icon} />}
      <strong>{uiText(title)}</strong><button data-tour="entry-change" type="button" className="ghost" onClick={() => setPicking(true)}>{uiText("更换")}</button></header>
    <p className="entry-summary">{summary}</p>
    {children}
    <footer>
      <button type="button" className="ghost" disabled={index === 0} onClick={() => onMove(index - 1)}>{uiText("上移")}</button>
      <button type="button" className="ghost" disabled={index + 1 === count} onClick={() => onMove(index + 1)}>{uiText("下移")}</button>
      <button type="button" className="danger" onClick={onRemove}>{uiText("删除")}</button>
    </footer>
    {picking && <Modal title={uiText("选择类型")} onClose={() => setPicking(false)} onSubmit={() => setPicking(false)} footer={null}>
      <div className="entry-type-options">{(Object.keys(options) as T[]).map(value => {
        const [source, label, help] = options[value];
        return <button type="button" key={value} data-tour={"entry-" + value} aria-pressed={value === kind} onClick={() => {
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
  const locale = useEditor(state => state.locale);
  const lang = useEditor(state => state.lang);
  const itemNames = useEditor(state => state.itemNames);
  return { locale, lang, itemNames };
}

function conditionTargetKey(entry: Condition): string {
  if (entry.type === "kill") return entry.family !== undefined ? `kill:family:${entry.family}` : `kill:entity:${entry.entityId ?? ""}`;
  if ("itemId" in entry) return `${entry.type}:${entry.itemId}`;
  if ("blockId" in entry) return `${entry.type}:${entry.blockId}`;
  if ("entityId" in entry) return `${entry.type}:${entry.entityId}`;
  if ("biomeId" in entry) return `${entry.type}:${entry.biomeId}`;
  if (entry.type === "reach_dimension") return `${entry.type}:${entry.dimensionId}`;
  if (entry.type === "reach_height") return `${entry.type}:${entry.direction}:${entry.y}`;
  if (entry.type === "reach_area") return `${entry.type}:${entry.dimensionId}:${entry.min.join(",")}:${entry.max.join(",")}`;
  if (entry.type === "has_tag") return `${entry.type}:${entry.tag}`;
  if (entry.type === "scoreboard") return `${entry.type}:${entry.objective}:${entry.min}`;
  if (entry.type === "script_event") return `${entry.type}:${entry.eventId}`;
  return entry.type;
}

function CopySnippet({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="field">
    <span>{uiText(label)}</span>
    <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
      <code style={{ flex: 1, fontSize: "12px", overflowX: "auto", padding: "3px 6px", background: "rgba(0,0,0,0.2)", borderRadius: "4px" }}>{code}</code>
      <button type="button" className="ghost" onClick={() => {
        navigator.clipboard?.writeText(code).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      }}>{uiText(copied ? "已复制" : "复制")}</button>
    </div>
  </div>;
}

function anyOfField(entry: Condition): string {
  if (entry.type === "collect" || entry.type === "use_item") return "itemIds";
  if (entry.type === "break_block" || entry.type === "place_block") return "blockIds";
  return "entityIds";
}

function conditionResourceField(entry: Condition): string {
  if ("itemId" in entry) return "itemId";
  if ("blockId" in entry) return "blockId";
  if ("entityId" in entry) return "entityId";
  if ("biomeId" in entry) return "biomeId";
  return "dimensionId";
}

export function Conditions({ quest, advanced, onChange, onlyId, onConditionText, limit }: EntryProps & {
  onConditionText?: (id: string, value: string) => void;
}) {
  const context = useContextForSummary();
  const release = useReleaseArt();
  const uploadedIconIds = useEditor(state => state.uploadedIconIds);
  const icons = useEditor(state => state.iconUrls);
  const issue = useFieldIssues("conditions");
  const setConditionText = useEditor(state => state.setConditionText);
  const initialTargets = useRef(new Map<string, string>());
  const entries = quest.conditions;
  const change = (conditions: Condition[]) => onChange({ conditions });
  return <div>
    {entries.map((entry, index) => {
      if (onlyId && entry.id !== onlyId) return null;
      const trackKey = `${quest.id}:${entry.id}`;
      const currentTarget = conditionTargetKey(entry);
      if (!initialTargets.current.has(trackKey)) initialTargets.current.set(trackKey, currentTarget);
      const targetChanged = initialTargets.current.get(trackKey) !== currentTarget;
      const replace = (value: Condition) => change(changeAt(entries, index, value));
      const summary = conditionSummary(entry, context);
      const placeholder = conditionPlaceholder(entry, context);
      const entityId = entry.type === "kill" ? entry.entityId : entry.type === "interact_entity" ? entry.entityId : undefined;
      const entity = entityId ? describeResource("entity", entityId, context, icons, release, uploadedIconIds) : undefined;
      const target = entryTarget(entry);
      const isKillFamily = entry.type === "kill" && entry.family !== undefined;
      return <EntryCard art={entity && <ResourceArt icon={entity.icon} entityId={entity.id} label={entity[context.locale]} />}
        key={entry.id} entryKey={`conditions/${entry.id}`} index={index} count={entries.length} kind={entry.type} options={conditionChoices}
        summary={<>
          {summary}
          {"when" in entry && entry.when?.time ? <img alt="" width={16} height={16} data-time-icon={entry.when.time} src={timeArt(release, entry.when.time)} /> : null}
        </>} onType={kind => replace({ ...blankCondition(entry.id, kind), ...(entry.textKey ? { textKey: entry.textKey } : {}) })}
        onMove={next => change(move(entries, index, next))} onRemove={() => change(entries.filter((_, i) => i !== index))}>
        {entry.type === "kill" && <label className="field">{uiText("匹配方式")}
          <select value={isKillFamily ? "family" : "entityId"} onChange={event => {
            const base = { id: entry.id, type: "kill" as const, count: entry.count, ...(entry.textKey ? { textKey: entry.textKey } : {}) };
            replace(event.target.value === "family"
              ? { ...base, family: "monster" }
              : { ...base, entityId: "minecraft:zombie" });
          }}>
            <option value="entityId">{uiText("实体 ID")}</option>
            <option value="family">{uiText("实体家族")}</option>
          </select>
        </label>}
        {isKillFamily && <>
          <FamilyPicker value={entry.family ?? ""} locale={context.locale} onChange={family => replace({ ...entry, family })} />
          <Field field={`conditions.${index}.family`} label={uiText("家族 ID")} value={entry.family ?? ""}
            onCommit={value => replace({ ...entry, family: value.trim() })} />
        </>}
        {target && <ResourceField advanced={advanced} target={target}
          field={`conditions.${index}.${conditionResourceField(entry)}`}
          onCommit={(id, count, alternatives) => replace(withResource(entry, id, count, alternatives))} />}
        {supportsAnyOf(entry) && <AnyOfFields entry={entry} field={`conditions.${index}.${anyOfField(entry)}`} onChange={replace} />}
        {entry.type === "reach_height" && <>
          <Field field={`conditions.${index}.y`} label={uiText("目标高度 Y")} value={String(entry.y)}
            onCommit={value => replace({ ...entry, y: Number(value) })} />
          <label className="field">{uiText("方向")}
            <select value={entry.direction} onChange={event => replace({ ...entry, direction: event.target.value as "above" | "below" })}>
              <option value="above">{uiText("高于或等于 (≥)")}</option>
              <option value="below">{uiText("低于或等于 (≤)")}</option>
            </select>
          </label>
        </>}
        {entry.type === "reach_area" && <>
          <div className="field">
            <span>{uiText("最小坐标 (min)")}</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>
              {(["X", "Y", "Z"] as const).map((axis, i) => (
                <Field key={axis} field={`conditions.${index}.min`} label={axis} value={String(entry.min[i])} placeholder={String([0, 60, 0][i])}
                  onCommit={value => {
                    const next: [number, number, number] = [...entry.min];
                    next[i] = Number(value);
                    replace({ ...entry, min: next });
                  }} />
              ))}
            </div>
          </div>
          <div className="field">
            <span>{uiText("最大坐标 (max)")}</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>
              {(["X", "Y", "Z"] as const).map((axis, i) => (
                <Field key={axis} field={`conditions.${index}.max`} label={axis} value={String(entry.max[i])} placeholder={String([10, 80, 10][i])}
                  onCommit={value => {
                    const next: [number, number, number] = [...entry.max];
                    next[i] = Number(value);
                    replace({ ...entry, max: next });
                  }} />
              ))}
            </div>
          </div>
        </>}
        {entry.type === "has_tag" && <Field field={`conditions.${index}.tag`} label={uiText("标签")} value={entry.tag}
          onCommit={value => replace({ ...entry, tag: value })} />}
        {entry.type === "scoreboard" && <>
          <Field field={`conditions.${index}.objective`} label={uiText("计分板目标")} value={entry.objective}
            onCommit={value => replace({ ...entry, objective: value })} />
          <Field field={`conditions.${index}.min`} label={uiText("最低分数")} value={String(entry.min)}
            onCommit={value => replace({ ...entry, min: Number(value) })} />
        </>}
        {entry.type === "script_event" && <>
          <Field field={`conditions.${index}.eventId`} label={uiText("事件 ID")} value={entry.eventId}
            onCommit={value => replace({ ...entry, eventId: value.trim() })} />
          <CopySnippet label="示例命令" code={`/execute as <玩家> run scriptevent tzgq:signal ${entry.eventId}`} />
          <CopySnippet label="示例脚本" code={`player.runCommand("scriptevent tzgq:signal ${entry.eventId}")`} />
        </>}
        {supportsWhen(entry.type) && <WhenFields field={`conditions.${index}.when`} when={"when" in entry ? entry.when : undefined} onChange={when => replace({ ...entry, when } as Condition)} />}
        {targetChanged && <Caption text="沿用原条件 ID 会保留原进度。" />}
        {"count" in entry && <Field field={`conditions.${index}.count`} label={uiText("数量")} value={String(entry.count)} onCommit={value => replace({ ...entry, count: Number(value) })} />}
        {entry.type === "collect" && <label className="entry-checkbox"><input type="checkbox" checked={entry.consume === true}
          onChange={event => replace({ ...entry, consume: event.target.checked })} />{uiText("消耗")}</label>}
        <Field field={`conditions.${index}.textKey`} label={uiText("显示文字")}
          value={entry.textKey ? context.lang[context.locale][entry.textKey] ?? "" : ""} placeholder={placeholder} hint={uiText("留空时使用上面的默认文案。")}
          onCommit={value => onConditionText ? onConditionText(entry.id, value) : setConditionText(quest.id, entry.id, value)} />
      </EntryCard>;
    })}
    {issue.feedback}
    {!onlyId && <button data-tour="add-condition" type="button" disabled={limit !== undefined && entries.length >= limit} {...issue.attributes} className="ghost" onClick={() => change([...entries, blankCondition(nextEntryId(entries, "cond"), "checkmark")])}>+ {uiText("添加条件")}</button>}
  </div>;
}

function LeafRewardFields({ entry, fieldPrefix, advanced, locale, lang, setLang, onChange }: {
  entry: LeafReward;
  fieldPrefix: string;
  advanced: boolean;
  locale: "en_US" | "zh_CN";
  lang: { en_US: Record<string, string>; zh_CN: Record<string, string> };
  setLang: (locale: "en_US" | "zh_CN", key: string, value: string | undefined) => void;
  onChange: (next: LeafReward) => void;
}) {
  if (entry.type === "item") {
    return <>
      <ResourceField advanced={advanced} target={{ kind: "item", id: entry.itemId, count: entry.count, allowCountRange: true }}
        field={`${fieldPrefix}.itemId`} onCommit={(id, count) => onChange({ ...entry, itemId: id, count: count ?? entry.count })} />
      <Field field={`${fieldPrefix}.count`} label={uiText("数量")} value={String(entry.count)}
        hint={uiText("输入固定数量或区间，例如 3 或 2-6。")}
        onCommit={value => onChange({ ...entry, count: parseItemRewardCount(value) ?? value })} />
    </>;
  }
  if (entry.type === "xp") {
    return <>
      <Field field={`${fieldPrefix}.amount`} label={uiText("数量")} value={String(entry.amount)}
        onCommit={value => onChange({ ...entry, amount: Number(value) })} />
      <label className="field">{uiText("经验单位")}
        <RewardUnit field={`${fieldPrefix}.unit`} value={entry.unit} onChange={unit => onChange({ ...entry, unit })} />
        <Caption text="经验点数与玩家等级按不同单位计算。" />
      </label>
    </>;
  }
  if (entry.type === "command") {
    return <>
      <Field field={`${fieldPrefix}.command`} label={uiText("命令正文")} value={entry.command} placeholder="effect @s speed 30 1"
        onCommit={value => onChange({ ...entry, command: value })} />
      <Caption text="指令将以领取玩家身份执行（@s 指代领取者），请确认命令安全无副作用。" />
      <Field field={`${fieldPrefix}.textKey`} label={uiText("显示文字")} value={lang[locale][entry.textKey] ?? ""}
        placeholder={entry.textKey}
        onCommit={value => setLang(locale, entry.textKey, value.trim() ? value : undefined)} />
    </>;
  }
  return <>
    <LootTablePicker value={normalizeLootTable(entry.table)} locale={locale} onChange={table => onChange({ ...entry, table })} />
    <Field field={`${fieldPrefix}.table`} label={uiText("战利品表路径")} value={entry.table} placeholder="chests/simple_dungeon"
      onCommit={value => onChange({ ...entry, table: value.trim() })} />
    <Caption text="支持 chests/x、loot_tables/chests/x 或 chests/x.json，导出时自动规范化。" />
  </>;
}

export function Rewards({ quest, advanced, onChange, onlyId, namespace, limit }: EntryProps & { namespace?: string }) {
  const context = useContextForSummary();
  const campaignId = useEditor(state => state.campaignId);
  const setLang = useEditor(state => state.setLang);
  const entries = quest.rewards;
  const change = (rewards: Reward[]) => onChange({ rewards });
  const commandTextKey = (rewardId: string, suffix = "") => `${namespace ?? `tzgq.campaign.${campaignId}.${quest.id}`}.reward.${rewardId}${suffix}`;
  return <div>
    {entries.map((entry, index) => {
      if (onlyId && entry.id !== onlyId) return null;
      const replace = (value: Reward) => change(changeAt(entries, index, value));
      const totalWeight = entry.type === "random" ? entry.pool.reduce((sum, item) => sum + (item.weight > 0 ? item.weight : 0), 0) : 0;
      return <EntryCard key={entry.id} entryKey={`rewards/${entry.id}`} index={index} count={entries.length} kind={entry.type} options={rewardChoices}
        summary={rewardSummary(entry, context)}
        onType={kind => {
          const next = blankReward(entry.id, kind, commandTextKey(entry.id));
          if (kind === "command") {
            setLang("en_US", next.textKey!, context.lang.en_US[next.textKey!] || "Speed boost");
            setLang("zh_CN", next.textKey!, context.lang.zh_CN[next.textKey!] || "获得速度效果");
          }
          replace(next);
        }}
        onMove={next => change(move(entries, index, next))} onRemove={() => change(entries.filter((_, i) => i !== index))}>
        {entry.type === "random" ? (
          <div className="field">
            <label className="entry-checkbox"><input data-tour="animation" type="checkbox" checked={entry.animation !== false}
              onChange={event => {
                const { animation: _animation, ...rest } = entry;
                replace(event.target.checked ? rest : { ...rest, animation: false });
              }} />{uiText("抽奖动画")}</label>
            <span>{uiText("随机池（最多 8 项）")}</span>
            {entry.pool.map((item, j) => {
              const pct = totalWeight > 0 && item.weight > 0 ? Math.round((item.weight / totalWeight) * 1000) / 10 : 0;
              const replacePool = (nextPool: typeof entry.pool) => replace({ ...entry, pool: nextPool });
              return <div key={j} style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: "6px", padding: "8px", marginTop: "6px" }}>
                <div style={{ display: "flex", gap: "6px", alignItems: "center", marginBottom: "6px" }}>
                  <select value={item.reward.type} onChange={event => {
                    const nextType = event.target.value as LeafReward["type"];
                    const key = commandTextKey(entry.id, `_p${j}`);
                    const nextLeaf = blankLeafReward(nextType, key);
                    if (nextType === "command") {
                      setLang("en_US", key, context.lang.en_US[key] || "Speed boost");
                      setLang("zh_CN", key, context.lang.zh_CN[key] || "获得速度效果");
                    }
                    replacePool(changeAt(entry.pool, j, { ...item, reward: nextLeaf }));
                  }}>
                    <option value="item">{uiText("物品")}</option>
                    <option value="xp">{uiText("经验")}</option>
                    <option value="command">{uiText("命令")}</option>
                    <option value="loot_table">{uiText("战利品表")}</option>
                  </select>
                  <span style={{ fontSize: "12px", opacity: 0.8 }}>{uiText("概率")}: {pct}%</span>
                  <RaritySelect value={item.reward} onChange={reward => replacePool(changeAt(entry.pool, j, { ...item, reward }))} />
                  {entry.pool.length > 1 && <button type="button" className="danger" onClick={() => replacePool(entry.pool.filter((_, k) => k !== j))}>{uiText("删除")}</button>}
                </div>
                <Field field={`rewards.${index}.pool.${j}.weight`} label={uiText("权重")} value={String(item.weight)}
                  onCommit={value => replacePool(changeAt(entry.pool, j, { ...item, weight: Number(value) }))} />
                <LeafRewardFields entry={item.reward} fieldPrefix={`rewards.${index}.pool.${j}.reward`} advanced={advanced}
                  locale={context.locale} lang={context.lang} setLang={setLang}
                  onChange={nextLeaf => replacePool(changeAt(entry.pool, j, { ...item, reward: nextLeaf }))} />
              </div>;
            })}
            {entry.pool.length < 8 && <button type="button" className="ghost" onClick={() => replace({
              ...entry, pool: [...entry.pool, { reward: blankLeafReward("item"), weight: 1 }],
            })}>+ {uiText("添加候选项")}</button>}
          </div>
        ) : entry.type === "choice" ? (
          <div className="field">
            <span>{uiText("可选奖励（2～4 项）")}</span>
            {entry.options.map((option, k) => {
              const replaceOptions = (nextOptions: typeof entry.options) => replace({ ...entry, options: nextOptions });
              return <div key={k} style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: "6px", padding: "8px", marginTop: "6px" }}>
                <div style={{ display: "flex", gap: "6px", alignItems: "center", marginBottom: "6px", flexWrap: "wrap" }}>
                  <select value={option.type} onChange={event => {
                    const nextType = event.target.value as LeafReward["type"];
                    const key = commandTextKey(entry.id, `_o${k}`);
                    const nextLeaf = blankLeafReward(nextType, key);
                    if (nextType === "command") {
                      setLang("en_US", key, context.lang.en_US[key] || "Speed boost");
                      setLang("zh_CN", key, context.lang.zh_CN[key] || "获得速度效果");
                    }
                    replaceOptions(changeAt(entry.options, k, nextLeaf));
                  }}>
                    <option value="item">{uiText("物品")}</option>
                    <option value="xp">{uiText("经验")}</option>
                    <option value="command">{uiText("命令")}</option>
                    <option value="loot_table">{uiText("战利品表")}</option>
                  </select>
                  <RaritySelect value={option} onChange={next => replaceOptions(changeAt(entry.options, k, next))} />
                  <button type="button" className="ghost" disabled={k === 0} onClick={() => replaceOptions(move(entry.options, k, k - 1))}>{uiText("上移")}</button>
                  <button type="button" className="ghost" disabled={k + 1 === entry.options.length} onClick={() => replaceOptions(move(entry.options, k, k + 1))}>{uiText("下移")}</button>
                  {entry.options.length > 2 && <button type="button" className="danger" onClick={() => replaceOptions(entry.options.filter((_, idx) => idx !== k))}>{uiText("删除")}</button>}
                </div>
                <LeafRewardFields entry={option} fieldPrefix={`rewards.${index}.options.${k}`} advanced={advanced}
                  locale={context.locale} lang={context.lang} setLang={setLang}
                  onChange={nextLeaf => replaceOptions(changeAt(entry.options, k, nextLeaf))} />
              </div>;
            })}
            {entry.options.length < 4 && <button type="button" className="ghost" onClick={() => replace({
              ...entry, options: [...entry.options, blankLeafReward("item")],
            })}>+ {uiText("添加选项")}</button>}
          </div>
        ) : (<>
          <div data-tour="reward-rarity" className="field"><span>{uiText("稀有度")}</span><RaritySelect value={entry} onChange={replace} /></div>
          <LeafRewardFields entry={entry} fieldPrefix={`rewards.${index}`} advanced={advanced}
            locale={context.locale} lang={context.lang} setLang={setLang}
            onChange={next => replace({ id: entry.id, ...next })} />
        </>)}
      </EntryCard>;
    })}
    {!onlyId && <button data-tour="add-reward" type="button" disabled={limit !== undefined && entries.length >= limit} className="ghost" onClick={() => change([...entries, blankReward(nextEntryId(entries, "reward"), "item")])}>+ {uiText("添加奖励")}</button>}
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
  if (type === "break_block") return { id, type, blockId: "minecraft:oak_log", count: 1 };
  if (type === "place_block") return { id, type, blockId: "minecraft:stone", count: 1 };
  if (type === "interact_entity") return { id, type, entityId: "minecraft:villager_v2", count: 1 };
  if (type === "use_item") return { id, type, itemId: "minecraft:ender_pearl", count: 1 };
  if (type === "reach_dimension") return { id, type, dimensionId: "minecraft:nether" };
  if (type === "reach_biome") return { id, type, biomeId: "minecraft:hell" };
  if (type === "reach_height") return { id, type, y: 200, direction: "above" };
  if (type === "reach_area") return { id, type, dimensionId: "minecraft:overworld", min: [0, 60, 0], max: [10, 80, 10] };
  if (type === "has_tag") return { id, type, tag: "quest_tag" };
  if (type === "scoreboard") return { id, type, objective: "kills", min: 1 };
  if (type === "script_event") return { id, type, eventId: "custom:signal" };
  return { id, type: "checkmark" };
}

export function blankLeafReward(type: LeafReward["type"], textKey = "tzgq.campaign.reward.cmd"): LeafReward {
  if (type === "item") return { type, itemId: "minecraft:torch", count: 1 };
  if (type === "xp") return { type, amount: 1, unit: "points" };
  if (type === "command") return { type, command: "effect @s speed 30 1", textKey };
  return { type: "loot_table", table: "chests/simple_dungeon" };
}

export function blankReward(id: string, type: Reward["type"], textKey = `tzgq.campaign.reward.${id}`): Reward {
  if (type === "random") {
    return {
      id, type,
      pool: [
        { reward: { type: "item", itemId: "minecraft:diamond", count: 1 }, weight: 1 },
        { reward: { type: "item", itemId: "minecraft:gold_ingot", count: 4 }, weight: 1 },
      ],
    };
  }
  if (type === "choice") {
    return {
      id, type,
      options: [
        { type: "item", itemId: "minecraft:diamond", count: 1 },
        { type: "item", itemId: "minecraft:emerald", count: 2 },
      ],
    };
  }
  return { id, ...blankLeafReward(type, textKey) };
}
