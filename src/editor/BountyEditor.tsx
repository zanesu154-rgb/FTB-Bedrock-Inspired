import { useState } from "react";
import { publicUrl } from "../publicUrl";
import { bountyQuest, bountyUrgency, bountyWood } from "../schema/bounty";
import { bountyWoods, rarity, type Bounty, type BountyBoard, type BountyCost, type BountyPool, type Quest } from "../schema/quest";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { Field } from "./forms/Field";
import { blankCondition, Conditions, Rewards } from "./forms/EntryCards";
import { editorArtwork, useReleaseArt } from "./releaseArt";
import { localized } from "./preview";
import { conditionSummary, rewardSummary } from "./forms/summaries";

const titleKey = "tzgq.bounty.board";
const asset = (file: string) => publicUrl(`template/Quests_RP/textures/tzgq/bounty/${file}.png`);
const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
const defaultCost = (type: BountyCost["type"]): BountyCost => type === "item" ? { type, itemId: "minecraft:emerald", count: 1 } :
  type === "xp" ? { type, unit: "levels", amount: 1 } : { type, objective: "tzgq_rep", amount: 1 };

function newBounty(): Bounty {
  const id = newId("offer");
  return {
    id, titleKey: `tzgq.bounty.${id}.title`, descriptionKey: `tzgq.bounty.${id}.description`, icon: "book",
    weight: 1, conditions: [blankCondition("check", "checkmark")],
    rewards: [{ id: "xp", type: "xp", unit: "levels", amount: 1 }], reputation: 1,
  };
}
const offerText = (offer: Bounty) => ({
  en_US: { [offer.titleKey]: "New bounty", [offer.descriptionKey]: "Complete this task to claim your reward." },
  zh_CN: { [offer.titleKey]: "新悬赏", [offer.descriptionKey]: "完成任务后可领取悬赏奖励。" },
});

function Numeric({ label, value, min = 0, max = 2147483647, step = 1, onChange }: {
  label: string; value?: number; min?: number; max?: number; step?: number; onChange: (value?: number) => void;
}) {
  return <label className="field">{uiText(label)}<input type="number" min={min} max={max} step={step} value={value ?? ""}
    onChange={event => {
      const input = event.currentTarget;
      if (!input.value) onChange(undefined);
      else if (input.validity.valid) onChange(input.valueAsNumber);
    }} /></label>;
}

function Sign({ offer, status, hanging = true }: { offer: Bounty; status?: "active" | "ready"; hanging?: boolean }) {
  const state = useEditor();
  const release = useReleaseArt();
  const icon = editorArtwork(offer.icon, state.iconUrls, release, state.uploadedIconIds);
  const urgency = bountyUrgency(offer);
  return <span className="bounty-sign" aria-hidden="true">
    {hanging && <img alt="" className="bounty-backing" src={asset(`hanging_sign_${bountyWood(offer)}_backing`)} />}
    <img alt="" className="bounty-wood" src={asset(`hanging_sign_${bountyWood(offer)}_no_chains`)} />
    {icon && <img alt="" className="bounty-icon" src={icon} />}
    {urgency !== "none" && <img alt="" className="bounty-urgency" src={asset(`icon_exclamation_point_${urgency}`)} />}
    {status && <img alt="" className="bounty-state" src={status === "active" ? asset("map_marker") : publicUrl("template/Quests_RP/textures/tzgq/start_badge_claimable.png")} />}
  </span>;
}

export function BountyEditor({ preview }: { preview: boolean }) {
  const state = useEditor();
  const board = state.config.bounty;
  const [selected, select] = useState<string>();
  const set = state.setBounty;
  const update = (patch: Partial<BountyBoard>) => { if (board) set({ ...board, ...patch }); };
  const enable = () => {
    const offer = newBounty();
    const text = offerText(offer);
    set({ titleKey, icon: "book", slots: 4, maxActive: 2, refreshMinutes: 5, cooldownMinutes: 5,
      failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
      pools: [{ id: newId("pool"), weight: 1, bounties: [offer] }] },
    { en_US: { ...text.en_US, [titleKey]: "Bounty board" }, zh_CN: { ...text.zh_CN, [titleKey]: "悬赏榜" } });
  };
  if (!board) return <section className="bounty-editor"><h2>{uiText("悬赏榜")}</h2>
    <button type="button" onClick={enable}>{uiText("启用悬赏榜")}</button></section>;
  if (preview) return <BountySimulation key={state.projectId} board={board} />;
  const questIds = [...new Set(state.config.campaigns.flatMap(campaign => campaign.quests.map(quest => quest.id)))];
  const chapterIds = [...new Set(state.config.campaigns.flatMap(campaign => campaign.chapters.map(chapter => chapter.id)))];
  const updatePool = (id: string, patch: Partial<BountyPool>) => update({ pools: board.pools.map(pool => pool.id === id ? { ...pool, ...patch } : pool) });
  const updateOffer = (pool: BountyPool, id: string, patch: Partial<Bounty>) =>
    updatePool(pool.id, { bounties: pool.bounties.map(offer => offer.id === id ? { ...offer, ...patch } : offer) });
  const append = (pool?: BountyPool) => {
    const offer = newBounty();
    const pools = pool ? board.pools.map(entry => entry.id === pool.id ? { ...entry, bounties: [...entry.bounties, offer] } : entry) :
      [...board.pools, { id: newId("pool"), weight: 1, bounties: [offer] }];
    set({ ...board, pools }, offerText(offer));
  };
  const selection = board.pools.flatMap(pool => pool.bounties.map(offer => ({ pool, offer }))).find(({ offer }) => offer.id === selected);
  const count = board.pools.reduce((total, pool) => total + pool.bounties.length, 0);
  const reputation = board.reputation;
  return <section className="bounty-editor">
    <h2>{uiText("悬赏榜")}</h2>
    <details open><summary>{uiText("榜单设置")}</summary>
      <div className="bounty-fields">
        <Field label={uiText("名称")} value={state.lang[state.editLocale][board.titleKey] ?? ""} onCommit={value => state.setLang(state.editLocale, board.titleKey, value)} />
        <Field label={uiText("图标")} value={board.icon} onCommit={icon => update({ icon })} />
        <Numeric label="初始槽位" value={board.slots} min={1} max={8}
          onChange={slots => slots && update({ slots, maxActive: Math.min(slots, board.maxActive) })} />
        <Numeric label="同时接取上限" value={board.maxActive} min={1} max={board.slots} onChange={maxActive => maxActive && update({ maxActive })} />
        <Numeric label="刷新（游戏分钟）" value={board.refreshMinutes} min={0.1} max={1440} step={0.1} onChange={refreshMinutes => refreshMinutes && update({ refreshMinutes })} />
        <Numeric label="交付补位（游戏分钟）" value={board.cooldownMinutes} max={1440} step={0.1} onChange={cooldownMinutes => cooldownMinutes !== undefined && update({ cooldownMinutes })} />
        <Numeric label="失败补位（游戏分钟）" value={board.failedCooldownMinutes} max={1440} step={0.1} onChange={failedCooldownMinutes => failedCooldownMinutes !== undefined && update({ failedCooldownMinutes })} />
        <Numeric label="放弃补位（游戏分钟）" value={board.abandonCooldownMinutes} max={1440} step={0.1} onChange={abandonCooldownMinutes => abandonCooldownMinutes !== undefined && update({ abandonCooldownMinutes })} />
        <label className="field">{uiText("榜单解锁")}<select value={board.unlock ? "questId" in board.unlock ? `q:${board.unlock.questId}` : `c:${board.unlock.chapterId}` : ""}
          onChange={event => { const value = event.target.value; update({ unlock: value ? value.startsWith("q:") ? { questId: value.slice(2) } : { chapterId: value.slice(2) } : undefined }); }}>
          <option value="">{uiText("无要求")}</option>
          {questIds.map(id => <option key={`q:${id}`} value={`q:${id}`}>{uiText("任务")} · {id}</option>)}
          {chapterIds.map(id => <option key={`c:${id}`} value={`c:${id}`}>{uiText("章")} · {id}</option>)}
        </select></label>
        <label className="field">{uiText("刷新悬赏花费")}<select value={board.reroll?.cost.type ?? ""}
          onChange={event => update({ reroll: event.target.value ? { cost: defaultCost(event.target.value as BountyCost["type"]) } : undefined })}>
          <option value="">{uiText("禁用")}</option>
          <option value="item">{uiText("物品")}</option><option value="xp">{uiText("经验")}</option><option value="scoreboard">{uiText("记分板")}</option>
        </select></label>
        {board.reroll && <CostFields cost={board.reroll.cost} onChange={cost => update({ reroll: { cost } })} />}
      </div>
      <label><input type="checkbox" checked={!!reputation} onChange={event => update({ reputation: event.target.checked ? { objective: "tzgq_rep", unlocks: [] } : undefined })} /> {uiText("配置声望解锁")}</label>
      {reputation && <>
        <Field label={uiText("声望记分板")} value={reputation.objective} onCommit={objective => update({ reputation: { ...reputation, objective } })} />
        {reputation.unlocks.map((entry, index) => {
          const change = (patch: Partial<typeof entry>) => update({ reputation: { ...reputation, unlocks: reputation.unlocks.map((item, i) => i === index ? { ...item, ...patch } : item) } });
          return <div className="bounty-fields" key={index}>
            <Numeric label="声望阈值" value={entry.at} onChange={at => at !== undefined && change({ at })} />
            <Numeric label="增加槽位" value={entry.slots} min={1} max={8} onChange={slots => change({ slots })} />
            <Numeric label="刷新悬赏折扣 (%)" value={entry.rerollDiscount} max={100} onChange={rerollDiscount => change({ rerollDiscount })} />
            <button onClick={() => update({ reputation: { ...reputation, unlocks: reputation.unlocks.filter((_, i) => i !== index) } })}>{uiText("删除")}</button>
          </div>;
        })}
        <button onClick={() => update({ reputation: { ...reputation, unlocks: [...reputation.unlocks, { at: 10, slots: 1 }] } })}>+ {uiText("声望阈值")}</button>
      </>}
    </details>
    <h3>{uiText("悬赏池")}</h3>
    {board.pools.map(pool => <details open key={pool.id}>
      <summary>{pool.id} · {pool.bounties.length}</summary>
      <div className="bounty-fields">
        <Numeric label="池权重" value={pool.weight} min={1} onChange={weight => weight && updatePool(pool.id, { weight })} />
        <Numeric label="最低声望" value={pool.requires?.reputation} onChange={reputation => updatePool(pool.id, { requires: { ...pool.requires, reputation } })} />
        <label className="field">{uiText("前置任务")}<select value={pool.requires?.questId ?? ""}
          onChange={event => updatePool(pool.id, { requires: { ...pool.requires, questId: event.target.value || undefined } })}>
          <option value="">{uiText("无要求")}</option>{questIds.map(id => <option key={id}>{id}</option>)}
        </select></label>
        <button disabled={board.pools.length <= 1} onClick={() => update({ pools: board.pools.filter(entry => entry !== pool) })}>{uiText("删除池")}</button>
      </div>
      <div className="bounty-cards">{pool.bounties.map(offer => <button key={offer.id} onClick={() => select(offer.id)}>
        <Sign offer={offer} /><span>{localized(state.lang, state.editLocale, offer.titleKey)}</span>
      </button>)}</div>
      <button disabled={count >= 64 || pool.bounties.length >= 16} onClick={() => append(pool)}>+ {uiText("悬赏")}</button>
    </details>)}
    <button disabled={count >= 64} onClick={() => append()}>+ {uiText("悬赏池")}</button>
    <button onClick={() => set(undefined)}>{uiText("停用悬赏榜")}</button>
    {selection && <OfferEditor offer={selection.offer} onClose={() => select(undefined)}
      onChange={patch => updateOffer(selection.pool, selection.offer.id, patch)}
      onDelete={selection.pool.bounties.length > 1 ? () => {
        updatePool(selection.pool.id, { bounties: selection.pool.bounties.filter(offer => offer !== selection.offer) });
        select(undefined);
      } : undefined} />}
  </section>;
}

function CostFields({ cost, onChange }: { cost: BountyCost; onChange: (cost: BountyCost) => void }) {
  return <>
    {cost.type === "item" && <Field label={uiText("物品 ID")} value={cost.itemId} onCommit={itemId => onChange({ ...cost, itemId })} />}
    {cost.type === "scoreboard" && <Field label={uiText("记分板")} value={cost.objective} onCommit={objective => onChange({ ...cost, objective })} />}
    {cost.type === "xp" && <label className="field">{uiText("单位")}<select value={cost.unit} onChange={event => onChange({ ...cost, unit: event.target.value as "points" | "levels" })}>
      <option value="levels">{uiText("等级")}</option><option value="points">{uiText("经验点")}</option>
    </select></label>}
    <Numeric label="花费" value={cost.type === "item" ? cost.count : cost.amount} onChange={value => {
      if (value !== undefined) onChange(cost.type === "item" ? { ...cost, count: value } : { ...cost, amount: value });
    }} />
  </>;
}

function OfferEditor({ offer, onChange, onClose, onDelete }: {
  offer: Bounty; onChange: (patch: Partial<Bounty>) => void; onClose: () => void; onDelete?: () => void;
}) {
  const state = useEditor();
  const quest = bountyQuest(offer);
  const text = (id: string, value: string) => {
    const current = offer.conditions.find(condition => condition.id === id)!;
    const key = current.textKey ?? `tzgq.bounty.${offer.id}.condition.${id}`;
    state.setLang(state.editLocale, key, value.trim() ? value : undefined);
    const keepKey = value.trim() || state.lang[state.editLocale === "zh_CN" ? "en_US" : "zh_CN"][key];
    onChange({ conditions: offer.conditions.map(condition => condition.id === id ?
      { ...condition, textKey: keepKey ? key : undefined } : condition) });
  };
  const entries = (patch: Partial<Quest>) => {
    if (patch.conditions) onChange({ conditions: patch.conditions });
    if (patch.rewards) onChange({ rewards: patch.rewards });
  };
  return <Modal title={uiText("悬赏详情")} onClose={onClose} onSubmit={() => {}} footer={null}>
    <Sign offer={offer} hanging={false} />
    <div className="bounty-fields">
      <Field label={uiText("标题")} value={state.lang[state.editLocale][offer.titleKey] ?? ""} onCommit={title => state.setLang(state.editLocale, offer.titleKey, title)} />
      <label className="field">{uiText("说明")}<textarea value={state.lang[state.editLocale][offer.descriptionKey] ?? ""}
        onChange={event => state.setLang(state.editLocale, offer.descriptionKey, event.target.value)} /></label>
      <Field label={uiText("图标")} value={offer.icon} onCommit={icon => onChange({ icon })} />
      <label className="field">{uiText("稀有度")}<select value={offer.rarity ?? "common"} onChange={e => onChange({ rarity: e.target.value as Bounty["rarity"] })}>
        {rarity.options.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label className="field">{uiText("告示牌材质")}<select value={offer.sign ?? ""} onChange={e => onChange({ sign: (e.target.value || undefined) as Bounty["sign"] })}>
        <option value="">{uiText("默认")}</option>{bountyWoods.map(value => <option key={value}>{value}</option>)}
      </select></label>
      <Numeric label="权重" value={offer.weight} min={1} onChange={weight => weight && onChange({ weight })} />
      <Numeric label="领取声望" value={offer.reputation} onChange={reputation => reputation !== undefined && onChange({ reputation })} />
      <Numeric label="失败扣除声望" value={offer.failReputation} onChange={failReputation => onChange({ failReputation })} />
      <Numeric label="放弃扣除声望" value={offer.abandonReputation} onChange={abandonReputation => onChange({ abandonReputation })} />
      <Numeric label="限时（游戏分钟）" value={offer.timeLimitMinutes} min={0.1} step={0.1} max={1440} onChange={timeLimitMinutes => onChange({ timeLimitMinutes })} />
      <label><input type="checkbox" checked={!!offer.noDeath} onChange={e => onChange({ noDeath: e.target.checked })} /> {uiText("不可死亡")}</label>
      <label><input type="checkbox" checked={!!offer.wanted} onChange={e => onChange({ wanted: e.target.checked })} /> {uiText("通缉")}</label>
    </div>
    <h3>{uiText("条件")}</h3>
    <Conditions quest={quest} advanced onChange={entries} onConditionText={text} limit={6} />
    <h3>{uiText("奖励")}</h3>
    <Rewards quest={quest} advanced onChange={entries} namespace={`tzgq.bounty.${offer.id}`} limit={6} />
    {onDelete && <button type="button" onClick={onDelete}>{uiText("删除悬赏")}</button>}
  </Modal>;
}

type SimulationSlot = { offer: Bounty; status: "offered" | "active" | "ready" };
function BountySimulation({ board }: { board: BountyBoard }) {
  const editor = useEditor();
  const eligible = (score: number) => board.pools.filter(pool => score >= (pool.requires?.reputation ?? 0)).flatMap(pool => pool.bounties);
  const summary = { lang: editor.lang, locale: editor.locale, itemNames: editor.itemNames };
  const [slots, setSlots] = useState<(SimulationSlot | undefined)[]>(() => {
    const offers = eligible(0);
    return Array.from({ length: board.slots }, (_, i) => offers[i] && { offer: offers[i], status: "offered" });
  });
  const [selected, setSelected] = useState<number>();
  const [reputation, setReputation] = useState(0);
  const [abandon, confirmAbandon] = useState(false);
  const capacity = board.slots + (board.reputation?.unlocks.reduce((count, entry) =>
    count + (reputation >= entry.at ? entry.slots ?? 0 : 0), 0) ?? 0);
  const active = slots.filter(entry => entry && entry.status !== "offered").length;
  const change = (index: number, status: SimulationSlot["status"]) =>
    setSlots(current => current.map((slot, i) => i === index && slot ? { ...slot, status } : slot));
  const remove = (index: number) => {
    setSlots(current => current.map((entry, i) => i === index ? undefined : entry));
    setSelected(undefined);
  };
  const refresh = () => {
    const kept = new Set(slots.flatMap(slot => slot && slot.status !== "offered" ? [slot.offer.id] : []));
    const available = eligible(reputation).filter(offer => !kept.has(offer.id));
    for (let index = available.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [available[index], available[swap]] = [available[swap], available[index]];
    }
    setSelected(undefined);
    setSlots(Array.from({ length: Math.max(capacity, slots.length) }, (_, i) => {
      const saved = slots[i];
      if (saved && saved.status !== "offered") return saved;
      const offer = i < capacity ? available.pop() : undefined;
      return offer ? { offer, status: "offered" } : undefined;
    }));
  };
  const firstOffered = slots.findIndex((entry, index) => index < capacity && entry?.status === "offered");
  const firstActive = slots.findIndex(entry => entry?.status === "active");
  const slot = selected === undefined ? undefined : slots[selected];
  return <section className="bounty-editor bounty-preview">
    <h2>{localized(editor.lang, editor.locale, board.titleKey)}</h2>
    <p>{uiText("声望")} {reputation}</p>
    <div className="bounty-fields">
      <button onClick={refresh}>{uiText("刷新悬赏")}</button>
      <button disabled={firstOffered < 0 || active >= board.maxActive} onClick={() => change(firstOffered, "active")}>{uiText("接取第一个")}</button>
      <button disabled={firstActive < 0} onClick={() => change(firstActive, "ready")}>{uiText("设为可交付")}</button>
    </div>
    <div className="bounty-cards">{Array.from({ length: Math.max(capacity, slots.length) }, (_, index) => {
      const entry = slots[index];
      if (!entry) return index < capacity ? <span key={index} className="bounty-empty">
        <img src={asset("barrier")} alt={uiText("空槽")} />
      </span> : null;
      return <button key={index} aria-label={localized(editor.lang, editor.locale, entry.offer.titleKey)}
        onClick={() => { confirmAbandon(false); setSelected(index); }}>
        <Sign offer={entry.offer} status={entry.status === "offered" ? undefined : entry.status} />
      </button>;
    })}</div>
    {slot && selected !== undefined && <Modal title={localized(editor.lang, editor.locale, slot.offer.titleKey)} onClose={() => setSelected(undefined)} onSubmit={() => {}} footer={null}>
      <Sign offer={slot.offer} hanging={false} /><p>{localized(editor.lang, editor.locale, slot.offer.descriptionKey)}</p>
      <ul>{slot.offer.conditions.map(entry => <li key={entry.id}>{conditionSummary(entry, summary)}</li>)}</ul>
      <ul>{slot.offer.rewards.map(entry => <li key={entry.id}>{rewardSummary(entry, summary)}</li>)}</ul>
      <p>{uiText(slot.status === "offered" ? "待接取" : slot.status === "active" ? "进行中" : "可交付")}</p>
      {slot.status === "active" && !!slot.offer.timeLimitMinutes &&
        <p>{uiText("限时（游戏分钟）")} {slot.offer.timeLimitMinutes}</p>}
      {slot.status === "offered" && active >= board.maxActive && <p>{uiText("同时接取上限")} {board.maxActive}</p>}
      {slot.status === "offered" && <button type="button" disabled={active >= board.maxActive} onClick={() => change(selected, "active")}>{uiText("接取")}</button>}
      {slot.status === "active" && (abandon ? <button type="button" onClick={() => { setReputation(value => value - (slot.offer.abandonReputation ?? 0)); remove(selected); }}>{uiText("确认放弃")}</button> :
        <button type="button" onClick={() => confirmAbandon(true)}>{uiText("放弃")}</button>)}
      {slot.status === "ready" && <button type="button" onClick={() => { setReputation(value => value + slot.offer.reputation); remove(selected); }}>{uiText("领取")}</button>}
    </Modal>}
  </section>;
}
