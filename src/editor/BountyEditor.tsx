import type { QuestStructure } from "../schema/structureShape";
import { StructureList } from "./StructureDialog";
import { Fragment } from "react";
import { message } from "../i18n/messages";
import { cardBoard } from "../export/bountyCards";
import { publicUrl } from "../publicUrl";
import { bountyQuest, bountyUrgency, bountyWood, rarityRibbon } from "../schema/bounty";
import type { LangPack } from "../schema/lang";
import { bountyWoods, type Bounty, type BountyBoard, type BountyPool, type Quest, type Recipe } from "../schema/quest";
import { resolveProjectText } from "../schema/projectText";
import type { SkinId } from "../skin/frames";
import { useEditor } from "../store/editorStore";
import { MiddleSelect } from "../ui/MiddleSelect";
import { uiText } from "../ui/siteLanguage";
import {
  addBoard, addBounty, addPool, addThreshold, bountiesFull, boardFields, changeBoard, offerFields,
  POOL_LIMIT, poolFields, poolName, removeBoard, removeBounty, removePool, reputationFields, type DataField,
} from "./bountyFields";
import { currentBoard, selectBounty, useBoard, useBountySelection } from "./bountySelection";
import { useCarouselIcon } from "./entityArtMotion";
import { Conditions, Rewards } from "./forms/EntryCards";
import { Field, projectField } from "./forms/Field";
import { RecipeList } from "./RecipeDialog";
import { localized } from "./preview";
import { BountyToastCard, bountyToastSummary } from "./ToastCard";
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

/** The journal and Blueprint have no signs, so their bounties are listed by icon, title and rarity. */
const hasSigns = (skin: SkinId) => skin !== "journal" && !cardBoard(skin);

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
  const change = (patch: Partial<Bounty>, strings?: LangPack) => {
    // Read the board again: a text edit and an entry edit can follow each other in one event.
    const board = currentBoard();
    if (board) changeBoard({ pools: board.pools.map(pool => ({ ...pool,
      bounties: pool.bounties.map(entry => entry.id === offer.id ? { ...entry, ...patch } : entry) })) }, strings);
  };
  return {
    change,
    entries: ({ icon, conditions, rewards }: Partial<Quest>) => change({
      ...(icon && { icon }), ...(conditions && { conditions }), ...(rewards && { rewards }),
    }),
    recipes: (recipes: Recipe[], strings: LangPack) => change({ recipes: recipes.length ? recipes : undefined }, strings),
    structures: (structures: QuestStructure[], strings: LangPack) => change({ structures: structures.length ? structures : undefined }, strings),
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
export function BountyEditor({ phone }: { phone: boolean }) {
  const state = useEditor();
  const board = useBoard();
  const selection = useBountySelection(board);
  if (!board) return <section className="bounty-editor"><h2>{uiText("ui.bountyBoard")}</h2>
    <button type="button" onClick={addBoard}>{uiText("ui.enableBountyBoard")}</button></section>;
  const offer = selection.kind === "bounty" && board.pools.flatMap(pool => pool.bounties).find(entry => entry.id === selection.id);
  const pool = selection.kind === "pool" && board.pools.find(entry => entry.id === selection.id);
  if (offer || pool) return <section className="bounty-editor">
    <button type="button" className="ghost bounty-back" onClick={() => selectBounty()}>
      ‹ {resolveProjectText(state.lang, state.locale, board.titleKey).value || uiText("ui.bountyBoard")}</button>
    {offer ? <OfferEditor key={offer.id} board={board} offer={offer} phone={phone} /> : pool && <><h2>{poolName(board, pool)}</h2><PoolEditor board={board} pool={pool} /></>}
  </section>;
  const reputation = board.reputation;
  return <section className="bounty-editor">
    <h2>{resolveProjectText(state.lang, state.locale, board.titleKey).value || uiText("ui.bountyBoard")}</h2>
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
      <button type="button" className="ghost" disabled={bountiesFull(state.config)} onClick={addPool}>+ {uiText("ui.bountyPools")}</button>
      <button type="button" className="danger" onClick={() => removeBoard(board)}>{uiText("ui.bounty.removeBoard")}</button>
    </div>
  </section>;
}

function PoolEditor({ board, pool }: { board: BountyBoard; pool: BountyPool }) {
  const state = useEditor();
  const rows = !hasSigns(state.skinId);
  return <>
    <div className="bounty-fields">
      <Fields fields={poolFields(board, pool)} />
      <button type="button" disabled={board.pools.length <= 1} onClick={() => removePool(pool.id)}>{uiText("ui.removePool")}</button>
    </div>
    <div className={rows ? "bounty-cards bounty-rows" : "bounty-cards"}>{pool.bounties.map(offer => <button type="button" key={offer.id} onClick={() => selectBounty({ kind: "bounty", id: offer.id })}>
      {rows ? <OfferRow offer={offer} /> : <><Sign offer={offer} /><span>{localized(state.lang, state.locale, offer.titleKey)}</span></>}
    </button>)}</div>
    <button type="button" disabled={bountiesFull(state.config) || pool.bounties.length >= POOL_LIMIT} onClick={() => addBounty(pool.id)}>+ {uiText("ui.bounty")}</button>
  </>;
}

function OfferEditor({ board, offer, phone }: { board: BountyBoard; offer: Bounty; phone: boolean }) {
  const state = useEditor();
  const journal = state.skinId === "journal", signs = hasSigns(state.skinId);
  const quest = bountyQuest(offer);
  const description = projectField(state.lang, state.locale, offer.descriptionKey);
  const { change, entries, conditionText, namespace, recipes, structures } = bountyActions(offer);
  const [icon, ...fields] = offerFields(board, offer, change);
  // Texts, goals and rewards are edited on the bounty itself. Phones keep them here too: the book is small there.
  const inPlace = !journal && !phone && state.display === "graph";
  const only = board.pools.some(pool => pool.bounties.length < 2 && pool.bounties[0].id === offer.id);
  return <div data-bounty-offer={offer.id}>
    <h2>{localized(state.lang, state.locale, offer.titleKey)}</h2>
    {signs && <Sign offer={offer} hanging={false} />}
    <div className="bounty-fields">
      {icon.editor}
      {!inPlace && <><Field label={uiText("ui.title")} {...projectField(state.lang, state.locale, offer.titleKey)} onCommit={title => state.setLang(state.locale, offer.titleKey, title)} />
      <label className="field">{uiText("ui.description")}<textarea value={description.value} placeholder={description.placeholder}
        onChange={event => state.setLang(state.locale, offer.descriptionKey, event.target.value)} />
        {description.fallbackLabel && <small className="field-hint">{description.fallbackLabel}</small>}
      </label></>}
      <Fields fields={fields} />
      {/* Only the default skin and BTB have signs, and the journal has no exclamation mark; the saved values are kept. */}
      {signs && <label className="field">{uiText("ui.signMaterial")}<MiddleSelect value={offer.sign ?? ""} onChange={e => change({ sign: (e.target.value || undefined) as Bounty["sign"] })}>
        <option value="">{uiText("ui.default")}</option>{bountyWoods.map(value => <option key={value} value={value}>{uiText("ui.wood." + value)}</option>)}
      </MiddleSelect></label>}
      {!journal && <label><input type="checkbox" checked={!!offer.wanted} onChange={e => change({ wanted: e.target.checked })} /> {uiText("ui.wanted")}</label>}
    </div>
    <details className="bounty-toast" data-toast=""><summary>{uiText("ui.toast.bountyTitle")} <small>{bountyToastSummary(offer, state.lang, state.locale)}</small></summary>
      <BountyToastCard offer={offer} /></details>
    {inPlace ? <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("tzgq:edit-bounty", { detail: offer.id }))}>{uiText("ui.openDetails")}</button> : <>
    <h3>{uiText("ui.conditions")}</h3>
    <Conditions quest={quest} advanced onChange={entries} onConditionText={conditionText} />
    <h3>{uiText("ui.rewards")}</h3>
    <Rewards quest={quest} advanced onChange={entries} namespace={namespace} />
    <h3>{uiText("ui.recipes")}</h3>
    <RecipeList owner={{ quest, namespace, save: recipes }} />
    <h3>{uiText("ui.guide.structure")}</h3>
    <StructureList owner={{ quest, namespace, save: structures }} />
    </>}
    {!only && <button type="button" className="danger" onClick={() => removeBounty(offer.id)}>{uiText("ui.removeBounty")}</button>}
  </div>;
}
