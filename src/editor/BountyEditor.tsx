import { MiddleSelect } from "../ui/MiddleSelect";
import { defaultText, message } from "../i18n/messages";
import { useState } from "react";
import { publicUrl } from "../publicUrl";
import { bountyQuest, bountyUrgency, bountyWood, rarityRibbon } from "../schema/bounty";
import { bountyWoods, rarity, type Bounty, type BountyBoard, type BountyCost, type BountyPool, type Quest } from "../schema/quest";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { IconField } from "./forms/Appearance";
import { fallback, type SiteLocale } from "../i18n/registry";
import type { LangPack } from "../schema/lang";
import { Field, projectField } from "./forms/Field";
import { blankCondition, Conditions, Rewards } from "./forms/EntryCards";
import { editorArtwork, useReleaseArt } from "./releaseArt";
import { localized } from "./preview";
import { useCarouselIcon } from "./entityArtMotion";
import { ResourceField } from "./ResourcePicker";

export const defaultBoardTitleKey = "tzgq.bounty.board";
const asset = (file: string) => publicUrl(`template/Quests_RP/textures/tzgq/bounty/${file}.png`);
const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
const defaultCost = (type: BountyCost["type"]): BountyCost => type === "item" ? { type, itemId: "minecraft:emerald", count: 1 } :
  type === "xp" ? { type, unit: "levels", amount: 1 } : { type, objective: "tzgq_rep", amount: 1 };


function BountyIcon({ value, onCommit }: { value: string; onCommit: (icon: string) => void }) {
  return <div className="bounty-icon-field">
    <IconField value={value} onCommit={onCommit} />
  </div>;
}

function newBounty(): Bounty {
  const id = newId("offer");
  return {
    id, titleKey: `tzgq.bounty.${id}.title`, descriptionKey: `tzgq.bounty.${id}.description`, icon: "book",
    weight: 1, conditions: [blankCondition("check", "checkmark")],
    rewards: [{ id: "xp", type: "xp", unit: "levels", amount: 1 }], reputation: 1,
  };
}
function offerText(offer: Bounty, locale: SiteLocale, boardLang?: LangPack): LangPack {
  const text: LangPack = {};
  for (const id of fallback(locale)) {
    text[id] = {
      [offer.titleKey]: defaultText("bounty", id),
      [offer.descriptionKey]: defaultText("offer", id),
    };
    if (boardLang && boardLang[id]?.[defaultBoardTitleKey] === undefined) {
      text[id][defaultBoardTitleKey] = defaultText("board", id);
    }
  }
  return text;
}

function Numeric({ label, value, min = 0, max = 2147483647, step = 1, onChange }: {
  label: string; value?: number; min?: number; max?: number; step?: number; onChange: (value?: number) => void;
}) {
  return <label className="field">{uiText(label)}<input data-tour={label === "ui.poolWeight" ? "bounty-pool" : label === "ui.refreshGameMinutes" ? "bounty-settings" : undefined} type="number" min={min} max={max} step={step} value={value ?? ""}
    onChange={event => {
      const input = event.currentTarget;
      if (!input.value) onChange(undefined);
      else if (input.validity.valid) onChange(input.valueAsNumber);
    }} /></label>;
}

function Sign({ offer, hanging = true }: { offer: Bounty; hanging?: boolean }) {
  const state = useEditor();
  const release = useReleaseArt();
  const icon = editorArtwork(offer.icon, state.iconUrls, release, state.uploadedIconIds);
  const urgency = bountyUrgency(offer);
  return <span className="bounty-sign" aria-hidden="true">
    {hanging && <img alt="" className="bounty-backing" src={asset(`hanging_sign_${bountyWood(offer)}_backing`)} />}
    <img alt="" className="bounty-wood" src={asset(`hanging_sign_${bountyWood(offer)}_no_chains`)} />
    {icon && <img alt="" className="bounty-icon editor-icon" src={icon} />}
    {urgency !== "none" && <img alt="" className="bounty-urgency" src={asset(`icon_exclamation_point_${urgency}`)} />}
  </span>;
}

/** The journal has no signs, so its bounties are listed by icon, title and rarity. */
function OfferRow({ offer }: { offer: Bounty }) {
  const state = useEditor();
  const release = useReleaseArt();
  const icon = useCarouselIcon(editorArtwork(offer.icon, state.iconUrls, release, state.uploadedIconIds), offer.icon);
  const level = offer.rarity ?? "common";
  return <>
    {icon ? <img alt="" className="bounty-row-icon editor-icon" src={icon} /> : <span className="bounty-row-icon" />}
    <span>{localized(state.lang, state.locale, offer.titleKey)}
      <small><i style={{ background: rarityRibbon[level] }} />{message(state.siteLocale, `tzgq.ui.bounty_rarity_${level}`)}</small>
    </span>
  </>;
}

/** Edits one bounty, from the properties dialog or directly in the journal book. */
export function bountyActions(offer: Bounty) {
  const state = useEditor.getState();
  const change = (patch: Partial<Bounty>) => {
    // Read the board again: a text edit and an entry edit can follow each other in one event.
    const { config, setBounty } = useEditor.getState();
    if (config.bounty) setBounty({ ...config.bounty, pools: config.bounty.pools.map(pool => ({ ...pool,
      bounties: pool.bounties.map(entry => entry.id === offer.id ? { ...entry, ...patch } : entry) })) });
  };
  return {
    change,
    entries: ({ icon, conditions, rewards }: Partial<Quest>) => change({
      ...(icon && { icon }), ...(conditions && { conditions }), ...(rewards && { rewards }),
    }),
    title: (value: string) => state.setLang(state.locale, offer.titleKey, value),
    conditionText: (id: string, value: string) => {
      const current = offer.conditions.find(condition => condition.id === id)!;
      const key = current.textKey ?? `tzgq.bounty.${offer.id}.condition.${id}`;
      state.setLang(state.locale, key, value.trim() ? value : undefined);
      const keepKey = value.trim() || Object.entries(state.lang).some(([locale, bucket]) => locale !== state.locale && bucket[key]?.trim());
      change({ conditions: offer.conditions.map(condition => condition.id === id ?
        { ...condition, textKey: keepKey ? key : undefined } : condition) });
    },
    namespace: `tzgq.bounty.${offer.id}`,
  };
}

export function BountyEditor() {
  const state = useEditor();
  const board = state.config.bounty;
  const titleKey = defaultBoardTitleKey;
  const [selected, select] = useState<string>();
  const set = state.setBounty;
  const update = (patch: Partial<BountyBoard>) => { if (board) set({ ...board, ...patch }); };
  const enable = () => {
    const offer = newBounty();
    set({ titleKey, icon: "book", slots: 4, maxActive: 2, refreshMinutes: 5, cooldownMinutes: 5,
      failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
      pools: [{ id: newId("pool"), weight: 1, bounties: [offer] }] },
      offerText(offer, state.siteLocale, state.lang));
  };
  if (!board) return <section className="bounty-editor"><h2>{uiText("ui.bountyBoard")}</h2>
    <button type="button" onClick={enable}>{uiText("ui.enableBountyBoard")}</button></section>;
  const questIds = [...new Set(state.config.campaigns.flatMap(campaign => campaign.quests.map(quest => quest.id)))];
  const chapterIds = [...new Set(state.config.campaigns.flatMap(campaign => campaign.chapters.map(chapter => chapter.id)))];
  const updatePool = (id: string, patch: Partial<BountyPool>) => update({ pools: board.pools.map(pool => pool.id === id ? { ...pool, ...patch } : pool) });
  const updateOffer = (pool: BountyPool, id: string, patch: Partial<Bounty>) =>
    updatePool(pool.id, { bounties: pool.bounties.map(offer => offer.id === id ? { ...offer, ...patch } : offer) });
  const append = (pool?: BountyPool) => {
    const offer = newBounty();
    const pools = pool ? board.pools.map(entry => entry.id === pool.id ? { ...entry, bounties: [...entry.bounties, offer] } : entry) :
      [...board.pools, { id: newId("pool"), weight: 1, bounties: [offer] }];
    set({ ...board, pools }, offerText(offer, state.siteLocale));
  };
  const selection = board.pools.flatMap(pool => pool.bounties.map(offer => ({ pool, offer }))).find(({ offer }) => offer.id === selected);
  const journal = state.skinId === "journal";
  const count = board.pools.reduce((total, pool) => total + pool.bounties.length, 0);
  const reputation = board.reputation;
  return <section className="bounty-editor">
    <h2>{uiText("ui.bountyBoard")}</h2>
    <details open><summary>{uiText("ui.boardSettings")}</summary>
      <div className="bounty-fields">
        <Field label={uiText("ui.name")} {...projectField(state.lang, state.locale, board.titleKey)} onCommit={value => state.setLang(state.locale, board.titleKey, value)} />
        <BountyIcon value={board.icon} onCommit={icon => update({ icon })} />
        <Numeric label="ui.startingSlots" value={board.slots} min={1} max={8}
          onChange={slots => slots && update({ slots, maxActive: Math.min(slots, board.maxActive) })} />
        <Numeric label="ui.maximumActiveBounties" value={board.maxActive} min={1} max={board.slots} onChange={maxActive => maxActive && update({ maxActive })} />
        <Numeric label="ui.refreshGameMinutes" value={board.refreshMinutes} min={0.1} max={1440} step={0.1} onChange={refreshMinutes => refreshMinutes && update({ refreshMinutes })} />
        <Numeric label="ui.turnInRefillGameMinutes" value={board.cooldownMinutes} max={1440} step={0.1} onChange={cooldownMinutes => cooldownMinutes !== undefined && update({ cooldownMinutes })} />
        <Numeric label="ui.failedBountyRefillGameMinutes" value={board.failedCooldownMinutes} max={1440} step={0.1} onChange={failedCooldownMinutes => failedCooldownMinutes !== undefined && update({ failedCooldownMinutes })} />
        <Numeric label="ui.abandonedBountyRefillGameMinutes" value={board.abandonCooldownMinutes} max={1440} step={0.1} onChange={abandonCooldownMinutes => abandonCooldownMinutes !== undefined && update({ abandonCooldownMinutes })} />
        <label className="field">{uiText("ui.unlockBoard")}<MiddleSelect value={board.unlock ? "questId" in board.unlock ? `q:${board.unlock.questId}` : `c:${board.unlock.chapterId}` : ""}
          onChange={event => { const value = event.target.value; update({ unlock: value ? value.startsWith("q:") ? { questId: value.slice(2) } : { chapterId: value.slice(2) } : undefined }); }}>
          <option value="">{uiText("ui.noRequirements")}</option>
          {questIds.map(id => <option key={`q:${id}`} value={`q:${id}`}>{uiText("ui.quest")} · {id}</option>)}
          {chapterIds.map(id => <option key={`c:${id}`} value={`c:${id}`}>{uiText("ui.chapters2")} · {id}</option>)}
        </MiddleSelect></label>
        <label className="field">{uiText("ui.bountyRefreshCost")}<MiddleSelect value={board.reroll?.cost.type ?? ""}
          onChange={event => update({ reroll: event.target.value ? { cost: defaultCost(event.target.value as BountyCost["type"]) } : undefined })}>
          <option value="">{uiText("ui.disabled")}</option>
          <option value="item">{uiText("ui.item")}</option><option value="xp">{uiText("ui.experience")}</option><option value="scoreboard">{uiText("ui.scoreboard")}</option>
        </MiddleSelect></label>
        {board.reroll && <CostFields cost={board.reroll.cost} onChange={cost => update({ reroll: { cost } })} />}
      </div>
      <label><input type="checkbox" checked={!!reputation} onChange={event => update({ reputation: event.target.checked ? { objective: "tzgq_rep", unlocks: [] } : undefined })} /> {uiText("ui.configureReputationUnlocks")}</label>
      {reputation && <>
        <Field label={uiText("ui.reputationObjective")} value={reputation.objective} onCommit={objective => update({ reputation: { ...reputation, objective } })} />
        {reputation.unlocks.map((entry, index) => {
          const change = (patch: Partial<typeof entry>) => update({ reputation: { ...reputation, unlocks: reputation.unlocks.map((item, i) => i === index ? { ...item, ...patch } : item) } });
          return <div className="bounty-fields" key={index}>
            <Numeric label="ui.reputationThreshold" value={entry.at} onChange={at => at !== undefined && change({ at })} />
            <Numeric label="ui.extraSlots" value={entry.slots} min={1} max={8} onChange={slots => change({ slots })} />
            <Numeric label="ui.bountyRefreshDiscount" value={entry.rerollDiscount} max={100} onChange={rerollDiscount => change({ rerollDiscount })} />
            <button onClick={() => update({ reputation: { ...reputation, unlocks: reputation.unlocks.filter((_, i) => i !== index) } })}>{uiText("ui.delete")}</button>
          </div>;
        })}
        <button onClick={() => update({ reputation: { ...reputation, unlocks: [...reputation.unlocks, { at: 10, slots: 1 }] } })}>+ {uiText("ui.reputationThreshold")}</button>
      </>}
    </details>
    <h3>{uiText("ui.bountyPools")}</h3>
    {board.pools.map(pool => <details open key={pool.id}>
      <summary>{pool.id} · {pool.bounties.length}</summary>
      <div className="bounty-fields">
        <Numeric label="ui.poolWeight" value={pool.weight} min={1} onChange={weight => weight && updatePool(pool.id, { weight })} />
        <Numeric label="ui.minimumReputation" value={pool.requires?.reputation} onChange={reputation => updatePool(pool.id, { requires: { ...pool.requires, reputation } })} />
        <label className="field">{uiText("ui.prerequisiteQuests")}<MiddleSelect value={pool.requires?.questId ?? ""}
          onChange={event => updatePool(pool.id, { requires: { ...pool.requires, questId: event.target.value || undefined } })}>
          <option value="">{uiText("ui.noRequirements")}</option>{questIds.map(id => <option key={id}>{id}</option>)}
        </MiddleSelect></label>
        <button disabled={board.pools.length <= 1} onClick={() => update({ pools: board.pools.filter(entry => entry !== pool) })}>{uiText("ui.removePool")}</button>
      </div>
      <div className={journal ? "bounty-cards bounty-rows" : "bounty-cards"}>{pool.bounties.map(offer => <button key={offer.id} onClick={() => select(offer.id)}>
        {journal ? <OfferRow offer={offer} /> : <><Sign offer={offer} /><span>{localized(state.lang, state.locale, offer.titleKey)}</span></>}
      </button>)}</div>
      <button disabled={count >= 64 || pool.bounties.length >= 16} onClick={() => append(pool)}>+ {uiText("ui.bounty")}</button>
    </details>)}
    <div className="bounty-actions">
      <button className="ghost" disabled={count >= 64} onClick={() => append()}>+ {uiText("ui.bountyPools")}</button>
      <button className="danger" onClick={() => set(undefined)}>{uiText("ui.disableBountyBoard")}</button>
    </div>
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
    {cost.type === "item" && <ResourceField advanced field="bounty.reroll.itemId" target={{ kind: "item", id: cost.itemId }}
      onCommit={itemId => onChange({ ...cost, itemId })} />}
    {cost.type === "scoreboard" && <Field label={uiText("ui.scoreboard")} value={cost.objective} onCommit={objective => onChange({ ...cost, objective })} />}
    {cost.type === "xp" && <label className="field">{uiText("ui.unit")}<MiddleSelect value={cost.unit} onChange={event => onChange({ ...cost, unit: event.target.value as "points" | "levels" })}>
      <option value="levels">{uiText("ui.levels")}</option><option value="points">{uiText("ui.xpPoints")}</option>
    </MiddleSelect></label>}
    <Numeric label="ui.cost" value={cost.type === "item" ? cost.count : cost.amount} onChange={value => {
      if (value !== undefined) onChange(cost.type === "item" ? { ...cost, count: value } : { ...cost, amount: value });
    }} />
  </>;
}

function OfferEditor({ offer, onChange, onClose, onDelete }: {
  offer: Bounty; onChange: (patch: Partial<Bounty>) => void; onClose: () => void; onDelete?: () => void;
}) {
  const state = useEditor();
  const journal = state.skinId === "journal";
  const quest = bountyQuest(offer);
  const description = projectField(state.lang, state.locale, offer.descriptionKey);
  const { entries, conditionText, namespace } = bountyActions(offer);
  return <Modal title={uiText("ui.bountyDetails")} onClose={onClose} onSubmit={() => {}} hideCancel
    footer={<button type="button" className="ghost" onClick={onClose}>{uiText("ui.close")}</button>}>
    {!journal && <Sign offer={offer} hanging={false} />}
    <div className="bounty-fields">
      <BountyIcon value={offer.icon} onCommit={icon => onChange({ icon })} />
      <Field label={uiText("ui.title")} {...projectField(state.lang, state.locale, offer.titleKey)} onCommit={title => state.setLang(state.locale, offer.titleKey, title)} />
      <label className="field">{uiText("ui.description")}<textarea value={description.value} placeholder={description.placeholder}
        onChange={event => state.setLang(state.locale, offer.descriptionKey, event.target.value)} />
        {description.fallbackLabel && <small className="field-hint">{description.fallbackLabel}</small>}
      </label>
      <label className="field">{uiText("ui.rarity")}<MiddleSelect value={offer.rarity ?? "common"} onChange={e => onChange({ rarity: e.target.value as Bounty["rarity"] })}>
        {rarity.options.map(value => <option key={value} value={value}>{message(state.siteLocale, `tzgq.ui.bounty_rarity_${value}`)}</option>)}
      </MiddleSelect></label>
      {/* Signs and their exclamation mark exist only in the graph styles; the saved values are kept. */}
      {!journal && <label className="field">{uiText("ui.signMaterial")}<MiddleSelect value={offer.sign ?? ""} onChange={e => onChange({ sign: (e.target.value || undefined) as Bounty["sign"] })}>
        <option value="">{uiText("ui.default")}</option>{bountyWoods.map(value => <option key={value} value={value}>{uiText("ui.wood." + value)}</option>)}
      </MiddleSelect></label>}
      <Numeric label="ui.weight" value={offer.weight} min={1} onChange={weight => weight && onChange({ weight })} />
      <Numeric label="ui.reputationEarned" value={offer.reputation} onChange={reputation => reputation !== undefined && onChange({ reputation })} />
      <Numeric label="ui.reputationLostOnFailure" value={offer.failReputation} onChange={failReputation => onChange({ failReputation })} />
      <Numeric label="ui.reputationLostOnAbandonment" value={offer.abandonReputation} onChange={abandonReputation => onChange({ abandonReputation })} />
      <Numeric label="ui.timeLimitGameMinutes" value={offer.timeLimitMinutes} min={0.1} step={0.1} max={1440} onChange={timeLimitMinutes => onChange({ timeLimitMinutes })} />
      <label><input type="checkbox" checked={!!offer.noDeath} onChange={e => onChange({ noDeath: e.target.checked })} /> {uiText("ui.noDeaths")}</label>
      {!journal && <label><input type="checkbox" checked={!!offer.wanted} onChange={e => onChange({ wanted: e.target.checked })} /> {uiText("ui.wanted")}</label>}
    </div>
    <h3>{uiText("ui.conditions")}</h3>
    <Conditions quest={quest} advanced onChange={entries} onConditionText={conditionText} limit={6} />
    <h3>{uiText("ui.rewards")}</h3>
    <Rewards quest={quest} advanced onChange={entries} namespace={namespace} limit={6} />
    {onDelete && <button type="button" onClick={onDelete}>{uiText("ui.removeBounty")}</button>}
  </Modal>;
}
