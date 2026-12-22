import { Fragment } from "react";
import { message } from "../i18n/messages";
import { publicUrl } from "../publicUrl";
import { bountyQuest, bountyUrgency, bountyWood, rarityRibbon } from "../schema/bounty";
import { bountyWoods, type Bounty, type BountyBoard, type BountyPool, type Quest } from "../schema/quest";
import { resolveProjectText } from "../schema/projectText";
import { useEditor } from "../store/editorStore";
import { MiddleSelect } from "../ui/MiddleSelect";
import { uiText } from "../ui/siteLanguage";
import {
  addBounty, addThreshold, BOUNTY_LIMIT, boardFields, bountyCount, changeBoard, defaultBoardTitleKey, newBounty, Numeric, offerFields,
  offerText, POOL_LIMIT, poolName, QuestSelect, removeBounty, reputationFields, type DataField,
} from "./bountyFields";
import { selectBounty, useBountySelection } from "./bountySelection";
import { useCarouselIcon } from "./entityArtMotion";
import { Conditions, Rewards } from "./forms/EntryCards";
import { Field, projectField } from "./forms/Field";
import { localized } from "./preview";
import { editorArtwork, useReleaseArt } from "./releaseArt";

const asset = (file: string) => publicUrl(`template/Quests_RP/textures/tzgq/bounty/${file}.png`);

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

const Fields = ({ fields }: { fields: DataField[] }) => <>{fields.map(field => <Fragment key={field.id}>{field.editor}</Fragment>)}</>;

/** The properties panel: the whole board, one pool or one bounty, following the book and the bounty list. */
export function BountyEditor() {
  const state = useEditor();
  const board = state.config.bounty;
  const selection = useBountySelection(board);
  const enable = () => {
    const offer = newBounty();
    state.setBounty({ titleKey: defaultBoardTitleKey, icon: "book", slots: 4, maxActive: 2, refreshMinutes: 5, cooldownMinutes: 5,
      failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
      pools: [{ id: `pool_${crypto.randomUUID().slice(0, 8)}`, weight: 1, bounties: [offer] }] },
      offerText(offer, state.siteLocale, state.lang));
  };
  if (!board) return <section className="bounty-editor"><h2>{uiText("ui.bountyBoard")}</h2>
    <button type="button" onClick={enable}>{uiText("ui.enableBountyBoard")}</button></section>;
  const offer = selection.kind === "bounty" && board.pools.flatMap(pool => pool.bounties).find(entry => entry.id === selection.id);
  const pool = selection.kind === "pool" && board.pools.find(entry => entry.id === selection.id);
  if (offer || pool) return <section className="bounty-editor">
    <button type="button" className="ghost bounty-back" onClick={() => selectBounty()}>
      ‹ {resolveProjectText(state.lang, state.locale, board.titleKey).value || uiText("ui.bountyBoard")}</button>
    {offer ? <OfferEditor key={offer.id} board={board} offer={offer} /> : pool && <><h2>{poolName(board, pool)}</h2><PoolEditor board={board} pool={pool} /></>}
  </section>;
  const reputation = board.reputation;
  return <section className="bounty-editor">
    <h2>{uiText("ui.bountyBoard")}</h2>
    <details open><summary>{uiText("ui.boardSettings")}</summary>
      <div className="bounty-fields"><Fields fields={boardFields(board)} /></div>
      <label><input type="checkbox" checked={!!reputation} onChange={event => changeBoard({ reputation: event.target.checked ? { objective: "tzgq_rep", unlocks: [] } : undefined })} /> {uiText("ui.configureReputationUnlocks")}</label>
      {reputation && <>
        <Fields fields={reputationFields(board)} />
        <button type="button" onClick={addThreshold}>+ {uiText("ui.reputationThreshold")}</button>
      </>}
    </details>
    <h3>{uiText("ui.bountyPools")}</h3>
    {board.pools.map(entry => <details open key={entry.id}>
      <summary>{poolName(board, entry)} · {entry.bounties.length}</summary>
      <PoolEditor board={board} pool={entry} />
    </details>)}
    <div className="bounty-actions">
      <button type="button" className="ghost" disabled={bountyCount(board) >= BOUNTY_LIMIT} onClick={() => addBounty()}>+ {uiText("ui.bountyPools")}</button>
      <button type="button" className="danger" onClick={() => state.setBounty(undefined)}>{uiText("ui.disableBountyBoard")}</button>
    </div>
  </section>;
}

function PoolEditor({ board, pool }: { board: BountyBoard; pool: BountyPool }) {
  const state = useEditor();
  const journal = state.skinId === "journal";
  const update = (patch: Partial<BountyPool>) => changeBoard({ pools: board.pools.map(entry => entry.id === pool.id ? { ...entry, ...patch } : entry) });
  return <>
    <div className="bounty-fields">
      <Numeric label="ui.poolWeight" value={pool.weight} min={1} onChange={weight => weight && update({ weight })} />
      <Numeric label="ui.minimumReputation" value={pool.requires?.reputation} onChange={reputation => update({ requires: { ...pool.requires, reputation } })} />
      <QuestSelect label="ui.prerequisiteQuests" value={pool.requires?.questId ?? ""}
        onChange={questId => update({ requires: { ...pool.requires, questId: questId || undefined } })} />
      <button type="button" disabled={board.pools.length <= 1} onClick={() => { changeBoard({ pools: board.pools.filter(entry => entry.id !== pool.id) }); selectBounty(); }}>{uiText("ui.removePool")}</button>
    </div>
    <div className={journal ? "bounty-cards bounty-rows" : "bounty-cards"}>{pool.bounties.map(offer => <button type="button" key={offer.id} onClick={() => selectBounty({ kind: "bounty", id: offer.id })}>
      {journal ? <OfferRow offer={offer} /> : <><Sign offer={offer} /><span>{localized(state.lang, state.locale, offer.titleKey)}</span></>}
    </button>)}</div>
    <button type="button" disabled={bountyCount(board) >= BOUNTY_LIMIT || pool.bounties.length >= POOL_LIMIT} onClick={() => addBounty(pool.id)}>+ {uiText("ui.bounty")}</button>
  </>;
}

function OfferEditor({ board, offer }: { board: BountyBoard; offer: Bounty }) {
  const state = useEditor();
  const journal = state.skinId === "journal";
  const quest = bountyQuest(offer);
  const description = projectField(state.lang, state.locale, offer.descriptionKey);
  const { change, entries, conditionText, namespace } = bountyActions(offer);
  const [icon, ...fields] = offerFields(board, offer, change);
  const only = board.pools.some(pool => pool.bounties.length < 2 && pool.bounties[0].id === offer.id);
  return <div data-bounty-offer={offer.id}>
    <h2>{localized(state.lang, state.locale, offer.titleKey)}</h2>
    {!journal && <Sign offer={offer} hanging={false} />}
    <div className="bounty-fields">
      {icon.editor}
      <Field label={uiText("ui.title")} {...projectField(state.lang, state.locale, offer.titleKey)} onCommit={title => state.setLang(state.locale, offer.titleKey, title)} />
      <label className="field">{uiText("ui.description")}<textarea value={description.value} placeholder={description.placeholder}
        onChange={event => state.setLang(state.locale, offer.descriptionKey, event.target.value)} />
        {description.fallbackLabel && <small className="field-hint">{description.fallbackLabel}</small>}
      </label>
      <Fields fields={fields} />
      {/* Signs and their exclamation mark exist only in the graph styles; the saved values are kept. */}
      {!journal && <label className="field">{uiText("ui.signMaterial")}<MiddleSelect value={offer.sign ?? ""} onChange={e => change({ sign: (e.target.value || undefined) as Bounty["sign"] })}>
        <option value="">{uiText("ui.default")}</option>{bountyWoods.map(value => <option key={value} value={value}>{uiText("ui.wood." + value)}</option>)}
      </MiddleSelect></label>}
      {!journal && <label><input type="checkbox" checked={!!offer.wanted} onChange={e => change({ wanted: e.target.checked })} /> {uiText("ui.wanted")}</label>}
    </div>
    <h3>{uiText("ui.conditions")}</h3>
    <Conditions quest={quest} advanced onChange={entries} onConditionText={conditionText} limit={6} />
    <h3>{uiText("ui.rewards")}</h3>
    <Rewards quest={quest} advanced onChange={entries} namespace={namespace} limit={6} />
    {!only && <button type="button" className="danger" onClick={() => removeBounty(offer.id)}>{uiText("ui.removeBounty")}</button>}
  </div>;
}
