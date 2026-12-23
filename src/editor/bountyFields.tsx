import { useState, type ReactNode } from "react";
import { defaultText, message } from "../i18n/messages";
import { fallback, type SiteLocale } from "../i18n/registry";
import { isConfigId } from "../schema/ids";
import type { LangPack } from "../schema/lang";
import { rarity, type Bounty, type BountyBoard, type BountyCost, type BountyPool, type QuestConfig } from "../schema/quest";
import { BOARD_LIMIT } from "../schema/bounty";
import { useEditor } from "../store/editorStore";
import { MiddleSelect } from "../ui/MiddleSelect";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { currentBoard, selectBounty } from "./bountySelection";
import { IconField, IconGrid } from "./forms/Appearance";
import { blankCondition } from "./forms/EntryCards";
import { Field, projectField } from "./forms/Field";
import { localized } from "./preview";
import { ResourceField, ResourcePicker } from "./ResourcePicker";

export const BOUNTY_LIMIT = 64;
export const POOL_LIMIT = 16;
export const defaultBoardTitleKey = "tzgq.bounty.board";

export type DataIcon = { item: string } | { xp: true };
/**
 * One bounty setting. The properties panel shows `editor` directly. The journal page shows
 * `short` …… `value`, and opens the same `editor` in a small popover.
 */
export type DataField = {
  id: string;
  short: string;
  value?: string;
  icon?: DataIcon;
  /** A yes/no setting, switched directly on the page. */
  flag?: { on: boolean; toggle: () => void };
  editor: ReactNode;
  /** Opens a picker directly when the icon on the page is clicked. */
  pick?: (close: () => void) => ReactNode;
};

const newId = (prefix: string) => `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
export const defaultCost = (type: BountyCost["type"]): BountyCost => type === "item" ? { type, itemId: "minecraft:emerald", count: 1 } :
  type === "xp" ? { type, unit: "levels", amount: 1 } : { type, objective: "tzgq_rep", amount: 1 };
const fill = (key: string, n: number) => uiText(key).replace("{n}", String(n));

export function newBounty(level?: Bounty["rarity"]): Bounty {
  const id = newId("offer");
  return {
    id, titleKey: `tzgq.bounty.${id}.title`, descriptionKey: `tzgq.bounty.${id}.description`, icon: "book",
    ...(level && level !== "common" ? { rarity: level } : {}),
    weight: 1, conditions: [blankCondition("check", "checkmark")],
    rewards: [{ id: "xp", type: "xp", unit: "levels", amount: 1 }], reputation: 1,
  };
}

export function offerText(offer: Bounty, locale: SiteLocale, boardLang?: LangPack, boardKey = defaultBoardTitleKey): LangPack {
  const text: LangPack = {};
  for (const id of fallback(locale)) {
    text[id] = {
      [offer.titleKey]: defaultText("bounty", id),
      [offer.descriptionKey]: defaultText("offer", id),
    };
    if (boardLang && boardLang[id]?.[boardKey] === undefined) {
      text[id][boardKey] = defaultText("board", id);
    }
  }
  return text;
}

/** The author's name for a pool, else its ID. Generated IDs read as noise, so those are numbered instead. */
export function poolName(board: BountyBoard, pool: BountyPool) {
  return pool.name || defaultPoolName(board, pool);
}

function defaultPoolName(board: BountyBoard, pool: BountyPool) {
  return /^pool(?:_[0-9a-f]{8})?$/.test(pool.id) ? fill("ui.bounty.pool", board.pools.findIndex(entry => entry.id === pool.id) + 1) : pool.id;
}

/** All boards of a project share one limit on bounties. */
export const bountiesFull = (config: QuestConfig) => (config.bounties ?? []).reduce((total, board) =>
  total + board.pools.reduce((sum, pool) => sum + pool.bounties.length, 0), 0) >= BOUNTY_LIMIT;

/** Writes one board, replacing the saved board with the same ID. */
function saveBoard(board: BountyBoard, strings?: LangPack) {
  const { config, setBounties } = useEditor.getState();
  setBounties((config.bounties ?? []).map(entry => entry.id === board.id ? board : entry), strings);
}

const defaultObjective = "tzgq_rep";

/** A new board counts reputation on a scoreboard of its own. */
export function addBoard() {
  const { config, setBounties, siteLocale, lang } = useEditor.getState();
  const boards = config.bounties ?? [];
  if (boards.length >= BOARD_LIMIT || bountiesFull(config)) return;
  const id = newId("board"), offer = newBounty();
  const used = new Set(boards.map(board => board.reputation?.objective ?? defaultObjective));
  let objective = defaultObjective;
  for (let n = 2; used.has(objective); n++) objective = `${defaultObjective}_${n}`;
  const titleKey = boards.some(board => board.titleKey === defaultBoardTitleKey) ? `tzgq.bounty.${id}.board` : defaultBoardTitleKey;
  setBounties([...boards, {
    id, titleKey, icon: "book", slots: 4, maxActive: 2, refreshMinutes: 5, cooldownMinutes: 5,
    failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
    ...(objective === defaultObjective ? {} : { reputation: { objective, unlocks: [] } }),
    pools: [{ id: newId("pool"), weight: 1, bounties: [offer] }],
  }], offerText(offer, siteLocale, lang, titleKey));
  selectBounty(undefined, id);
}

export function moveBoard(id: string, step: -1 | 1) {
  const { config, setBounties } = useEditor.getState();
  const boards = [...config.bounties ?? []];
  const index = boards.findIndex(board => board.id === id);
  if (index < 0 || !boards[index + step]) return;
  boards.splice(index + step, 0, ...boards.splice(index, 1));
  setBounties(boards);
}

export function removeBoard(board: BountyBoard) {
  const count = board.pools.reduce((total, pool) => total + pool.bounties.length, 0);
  if (!window.confirm(fill("ui.bounty.removeBoardConfirm", count))) return;
  const { config, setBounties } = useEditor.getState();
  setBounties((config.bounties ?? []).filter(entry => entry.id !== board.id));
  selectBounty();
}

/** Creates a bounty in this pool (or in a new one) and opens it. */
export function addBounty(poolId?: string, level?: Bounty["rarity"]) {
  const { config, siteLocale } = useEditor.getState();
  const board = currentBoard();
  if (!board || bountiesFull(config)) return;
  const offer = newBounty(level);
  const pools = poolId ? board.pools.map(pool => pool.id === poolId ? { ...pool, bounties: [...pool.bounties, offer] } : pool)
    : [...board.pools, { id: newId("pool"), weight: 1, bounties: [offer] }];
  saveBoard({ ...board, pools }, offerText(offer, siteLocale));
  selectBounty({ kind: "bounty", id: offer.id });
  return offer.id;
}

/** A new pool starts with one bounty. Its own page opens first, so it can be named. */
export function addPool() {
  addBounty();
  const pool = currentBoard()?.pools.at(-1);
  if (pool) selectBounty({ kind: "pool", id: pool.id });
}

/** A pool always keeps one bounty, so the last one cannot be removed or moved away. */
export function removeBounty(id: string) {
  const board = currentBoard();
  const pool = board?.pools.find(entry => entry.bounties.some(offer => offer.id === id));
  if (!board || !pool || pool.bounties.length < 2) return;
  saveBoard({ ...board, pools: board.pools.map(entry => entry === pool ?
    { ...pool, bounties: pool.bounties.filter(offer => offer.id !== id) } : entry) });
  selectBounty();
}

/** Puts a copy, with texts of its own, right after the bounty. */
export function copyBounty(id: string) {
  const { config, lang } = useEditor.getState();
  const board = currentBoard();
  const pool = board?.pools.find(entry => entry.bounties.some(offer => offer.id === id));
  if (!board || !pool || bountiesFull(config) || pool.bounties.length >= POOL_LIMIT) return;
  const source = pool.bounties.find(offer => offer.id === id)!;
  const next = newId("offer");
  const text: LangPack = {};
  const keys = new Map<string, string>();
  // Texts are stored by key: everything the bounty names in its own keys gets a new key with the same text.
  const rekey = (key: string, fallbackPart: string) => {
    const own = key.startsWith(`tzgq.bounty.${id}.`) ? key.slice(`tzgq.bounty.${id}.`.length) : fallbackPart;
    const target = keys.get(key) ?? `tzgq.bounty.${next}.${own}`;
    keys.set(key, target);
    return target;
  };
  const walk = (value: unknown, path: string): unknown => Array.isArray(value) ? value.map((entry, index) => walk(entry, `${path}_${index}`)) :
    !value || typeof value !== "object" ? value :
    Object.fromEntries(Object.entries(value).map(([name, entry]) => [name,
      typeof entry === "string" && /Key$/.test(name) && Object.values(lang).some(strings => strings?.[entry] !== undefined)
        ? rekey(entry, `${path}_${name}`) : walk(entry, `${path}_${name}`)]));
  const copy = { ...walk(source, "copy") as Bounty, id: next };
  for (const [locale, strings] of Object.entries(lang)) for (const [from, to] of keys) {
    if (strings?.[from] !== undefined) (text[locale as SiteLocale] ??= {})[to] = strings[from];
  }
  saveBoard({ ...board, pools: board.pools.map(entry => entry === pool ? { ...pool,
    bounties: pool.bounties.flatMap(offer => offer === source ? [offer, copy] : [offer]) } : entry) }, text);
  selectBounty({ kind: "bounty", id: next });
}

/** The target is "<board>/<pool>"; a bounty can move to another board. */
export function moveBounty(offer: Bounty, target: string) {
  const { config, setBounties } = useEditor.getState();
  const boards = config.bounties ?? [];
  const [boardId, poolId] = target.split("/");
  const source = boards.flatMap(board => board.pools).find(pool => pool.bounties.some(entry => entry.id === offer.id));
  const pool = boards.find(board => board.id === boardId)?.pools.find(entry => entry.id === poolId);
  if (!source || !pool || source === pool || source.bounties.length < 2 || pool.bounties.length >= POOL_LIMIT) return;
  setBounties(boards.map(board => !board.pools.includes(source) && !board.pools.includes(pool) ? board : ({
    ...board, pools: board.pools.map(entry => entry === source ? { ...source, bounties: source.bounties.filter(item => item.id !== offer.id) }
      : entry === pool ? { ...pool, bounties: [...pool.bounties, offer] } : entry),
  })));
  selectBounty({ kind: "bounty", id: offer.id }, boardId);
}

export function changeBoard(patch: Partial<BountyBoard>, strings?: LangPack) {
  const board = currentBoard();
  if (board) saveBoard({ ...board, ...patch }, strings);
}

export function Numeric({ label, value, min = 0, max = 2147483647, step = 1, onChange }: {
  label: string; value?: number; min?: number; max?: number; step?: number; onChange: (value?: number) => void;
}) {
  return <label className="field">{uiText(label)}<input data-tour={label === "ui.poolWeight" ? "bounty-pool" : label === "ui.refreshGameMinutes" ? "bounty-settings" : undefined} type="number" min={min} max={max} step={step} value={value ?? ""}
    onChange={event => {
      const input = event.currentTarget;
      if (!input.value) onChange(undefined);
      else if (input.validity.valid) onChange(input.valueAsNumber);
    }} /></label>;
}

/** Quests by name, grouped by chapter. With `chapters`, whole chapters can be chosen too ("c:" and "q:" prefixes). */
export function QuestSelect({ label, value, chapters, onChange }: {
  label: string; value: string; chapters?: boolean; onChange: (value: string) => void;
}) {
  const { config, lang, locale } = useEditor();
  const seen = new Set<string>();
  const name = (key: string) => localized(lang, locale, key);
  const quest = (id: string) => chapters ? "q:" + id : id;
  const groups = config.campaigns.flatMap(campaign => [...campaign.chapters].sort((a, b) => a.order - b.order).map(chapter => ({
    key: campaign.id + "/" + chapter.id,
    label: (config.campaigns.length > 1 ? name(campaign.titleKey) + " · " : "") + name(chapter.titleKey),
    options: [
      ...(chapters && !seen.has("c:" + chapter.id) ? [{ value: "c:" + chapter.id, label: uiText("ui.chapter") + " · " + name(chapter.titleKey) }] : []),
      ...campaign.quests.filter(entry => entry.chapterId === chapter.id).map(entry => ({ value: quest(entry.id), label: name(entry.titleKey) })),
    ].filter(option => !seen.has(option.value) && seen.add(option.value)),
  }))).filter(group => group.options.length);
  return <label className="field">{uiText(label)}<MiddleSelect value={value} onChange={event => onChange(event.target.value)}>
    <option value="">{uiText("ui.noRequirements")}</option>
    {value && !seen.has(value) && <option value={value}>{value.replace(/^[cq]:/, "")}</option>}
    {groups.map(group => <optgroup key={group.key} label={group.label}>
      {group.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </optgroup>)}
  </MiddleSelect></label>;
}

/** The name of a required quest or chapter. */
function requirementName(target: { questId: string } | { chapterId: string } | undefined) {
  if (!target) return uiText("ui.none");
  const { config, lang, locale } = useEditor.getState();
  for (const campaign of config.campaigns) {
    const entry = "questId" in target ? campaign.quests.find(quest => quest.id === target.questId) : campaign.chapters.find(chapter => chapter.id === target.chapterId);
    if (entry) return localized(lang, locale, entry.titleKey);
  }
  return "questId" in target ? target.questId : target.chapterId;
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

/** Written as the player sees it on the board page (journal-layout.md §6.5). */
function costValue(cost?: BountyCost): Pick<DataField, "value" | "icon"> {
  if (!cost) return { value: uiText("ui.disabled") };
  if (cost.type === "item") return { value: cost.count + "x", icon: { item: cost.itemId } };
  if (cost.type === "scoreboard") return { value: cost.amount + " " + uiText("ui.journal.points") };
  return { value: (cost.unit === "levels" ? "Lv." : "") + cost.amount, icon: { xp: true } };
}

const iconField = (value: string, commit: (icon: string) => void): DataField => ({
  id: "icon", short: uiText("ui.icon"), icon: { item: value },
  editor: <div className="bounty-icon-field"><IconField value={value} onCommit={commit} /></div>,
  pick: close => <IconGrid value={value} close={close} choose={icon => { commit(icon); close(); }} />,
});

export function boardFields(board: BountyBoard): DataField[] {
  const { lang, locale, setLang } = useEditor.getState();
  const minutes = (id: "refreshMinutes" | "cooldownMinutes" | "failedCooldownMinutes" | "abandonCooldownMinutes", short: string, label: string): DataField => ({
    id, short: uiText(short), value: fill("ui.bounty.minutes", board[id]),
    editor: <Numeric label={label} value={board[id]} min={id === "refreshMinutes" ? 0.1 : 0} max={1440} step={0.1}
      onChange={value => { if (value !== undefined && (value || id !== "refreshMinutes")) changeBoard({ [id]: value }); }} />,
  });
  const name = projectField(lang, locale, board.titleKey);
  const cost = board.reroll?.cost;
  return [
    { id: "name", short: uiText("ui.name"), value: name.value || name.placeholder,
      editor: <Field label={uiText("ui.name")} {...name} onCommit={value => setLang(locale, board.titleKey, value)} /> },
    iconField(board.icon, icon => changeBoard({ icon })),
    { id: "slots", short: uiText("ui.bounty.slots"), value: String(board.slots),
      editor: <Numeric label="ui.startingSlots" value={board.slots} min={1} max={8}
        onChange={slots => slots && changeBoard({ slots, maxActive: Math.min(slots, board.maxActive) })} /> },
    { id: "maxActive", short: uiText("ui.bounty.active"), value: String(board.maxActive),
      editor: <Numeric label="ui.maximumActiveBounties" value={board.maxActive} min={1} max={board.slots} onChange={maxActive => maxActive && changeBoard({ maxActive })} /> },
    minutes("refreshMinutes", "ui.bounty.refresh", "ui.refreshGameMinutes"),
    minutes("cooldownMinutes", "ui.bounty.turnIn", "ui.turnInRefillGameMinutes"),
    minutes("failedCooldownMinutes", "ui.bounty.failed", "ui.failedBountyRefillGameMinutes"),
    minutes("abandonCooldownMinutes", "ui.bounty.abandoned", "ui.abandonedBountyRefillGameMinutes"),
    { id: "unlock", short: uiText("ui.unlockBoard"), value: requirementName(board.unlock),
      editor: <QuestSelect label="ui.unlockBoard" chapters
        value={board.unlock ? "questId" in board.unlock ? `q:${board.unlock.questId}` : `c:${board.unlock.chapterId}` : ""}
        onChange={value => changeBoard({ unlock: value ? value.startsWith("q:") ? { questId: value.slice(2) } : { chapterId: value.slice(2) } : undefined })} /> },
    { id: "reroll", short: uiText("ui.journal.cost"), ...costValue(cost),
      pick: cost?.type === "item" ? close => <ResourcePicker target={{ kind: "item", id: cost.itemId }} onClose={close}
        onCommit={itemId => changeBoard({ reroll: { cost: { ...cost, itemId } } })} /> : undefined,
      editor: <>
        <label className="field">{uiText("ui.bountyRefreshCost")}<MiddleSelect value={cost?.type ?? ""}
          onChange={event => changeBoard({ reroll: event.target.value ? { cost: defaultCost(event.target.value as BountyCost["type"]) } : undefined })}>
          <option value="">{uiText("ui.disabled")}</option>
          <option value="item">{uiText("ui.item")}</option><option value="xp">{uiText("ui.experience")}</option><option value="scoreboard">{uiText("ui.scoreboard")}</option>
        </MiddleSelect></label>
        {cost && <CostFields cost={cost} onChange={next => changeBoard({ reroll: { cost: next } })} />}
      </> },
  ];
}

export function addThreshold() {
  const reputation = currentBoard()?.reputation ?? { objective: "tzgq_rep", unlocks: [] };
  changeBoard({ reputation: { ...reputation, unlocks: [...reputation.unlocks, { at: 10, slots: 1 }] } });
}

export function reputationFields(board: BountyBoard): DataField[] {
  const reputation = board.reputation;
  if (!reputation) return [];
  const set = (patch: Partial<typeof reputation>) => changeBoard({ reputation: { ...reputation, ...patch } });
  return [
    { id: "objective", short: uiText("ui.reputationObjective"), value: reputation.objective,
      editor: <Field label={uiText("ui.reputationObjective")} value={reputation.objective} onCommit={objective => set({ objective })} /> },
    ...reputation.unlocks.map((entry, index): DataField => {
      const change = (patch: Partial<typeof entry>) => set({ unlocks: reputation.unlocks.map((item, i) => i === index ? { ...item, ...patch } : item) });
      const effects = [entry.slots && fill("ui.bounty.bonus", entry.slots), entry.rerollDiscount && fill("ui.bounty.discount", entry.rerollDiscount)];
      return { id: "threshold." + index, short: uiText("ui.reputationThreshold") + " " + entry.at,
        value: effects.filter(Boolean).join(" ") || uiText("ui.none"),
        editor: <div className="bounty-fields">
          <Numeric label="ui.reputationThreshold" value={entry.at} onChange={at => at !== undefined && change({ at })} />
          <Numeric label="ui.extraSlots" value={entry.slots} min={1} max={8} onChange={slots => change({ slots })} />
          <Numeric label="ui.bountyRefreshDiscount" value={entry.rerollDiscount} max={100} onChange={rerollDiscount => change({ rerollDiscount })} />
          <button type="button" className="ghost" onClick={() => set({ unlocks: reputation.unlocks.filter((_, i) => i !== index) })}>{uiText("ui.delete")}</button>
        </div> };
    }),
  ];
}

export function removePool(id: string) {
  const board = currentBoard();
  if (!board || board.pools.length < 2) return;
  changeBoard({ pools: board.pools.filter(pool => pool.id !== id) });
  selectBounty();
}

export function poolFields(board: BountyBoard, pool: BountyPool): DataField[] {
  const change = (patch: Partial<BountyPool>) => {
    const pools = currentBoard()?.pools ?? [];
    changeBoard({ pools: pools.map(entry => entry.id === pool.id ? { ...entry, ...patch } : entry) });
  };
  const requires = (patch: BountyPool["requires"]) => {
    const { reputation, questId } = { ...pool.requires, ...patch };
    change({ requires: reputation === undefined && !questId ? undefined : { reputation, questId: questId || undefined } });
  };
  return [
    { id: "name", short: uiText("ui.name"), value: poolName(board, pool),
      editor: <Field label={uiText("ui.name")} value={pool.name ?? ""} placeholder={defaultPoolName(board, pool)}
        onCommit={name => change({ name: name.trim().slice(0, 64) || undefined })} /> },
    { id: "id", short: uiText("ui.bounty.poolId"), value: pool.id,
      editor: <Field label={uiText("ui.bounty.poolId")} value={pool.id}
        validate={id => !isConfigId(id) ? uiText("ui.bounty.poolIdInvalid") : board.pools.some(entry => entry.id === id) ? uiText("ui.bounty.poolIdTaken") : undefined}
        onCommit={id => { change({ id }); selectBounty({ kind: "pool", id }); }} /> },
    { id: "weight", short: uiText("ui.poolWeight"), value: String(pool.weight),
      editor: <Numeric label="ui.poolWeight" value={pool.weight} min={1} onChange={weight => weight && change({ weight })} /> },
    { id: "reputation", short: uiText("ui.minimumReputation"), value: pool.requires?.reputation === undefined ? uiText("ui.none") : String(pool.requires.reputation),
      editor: <Numeric label="ui.minimumReputation" value={pool.requires?.reputation} onChange={reputation => requires({ reputation })} /> },
    { id: "requires", short: uiText("ui.prerequisiteQuests"), value: requirementName(pool.requires?.questId ? { questId: pool.requires.questId } : undefined),
      editor: <QuestSelect label="ui.prerequisiteQuests" value={pool.requires?.questId ?? ""} onChange={questId => requires({ questId })} /> },
  ];
}

/** Title, description, conditions and rewards are edited in their own places; these are the remaining settings. */
export function offerFields(board: BountyBoard, offer: Bounty, change: (patch: Partial<Bounty>) => void): DataField[] {
  const site = useEditor.getState().siteLocale;
  const pool = board.pools.find(entry => entry.bounties.some(item => item.id === offer.id))!;
  const level = offer.rarity ?? "common";
  const { config, lang, locale } = useEditor.getState();
  const boards = config.bounties ?? [];
  const pools = (target: BountyBoard) => target.pools.map(entry => <option key={entry.id} value={target.id + "/" + entry.id}
    disabled={entry !== pool && entry.bounties.length >= POOL_LIMIT}>{poolName(target, entry)}</option>);
  const levelName = (value: string) => message(site, `tzgq.ui.bounty_rarity_${value}`);
  return [
    iconField(offer.icon, icon => change({ icon })),
    { id: "rarity", short: uiText("ui.rarity"), value: levelName(level),
      editor: <label className="field">{uiText("ui.rarity")}<MiddleSelect value={level} onChange={e => change({ rarity: e.target.value as Bounty["rarity"] })}>
        {rarity.options.map(value => <option key={value} value={value}>{levelName(value)}</option>)}
      </MiddleSelect></label> },
    { id: "weight", short: uiText("ui.weight"), value: String(offer.weight),
      editor: <Numeric label="ui.weight" value={offer.weight} min={1} onChange={weight => weight && change({ weight })} /> },
    { id: "reputation", short: uiText("ui.reputationEarned"), value: String(offer.reputation),
      editor: <Numeric label="ui.reputationEarned" value={offer.reputation} onChange={reputation => reputation !== undefined && change({ reputation })} /> },
    { id: "failReputation", short: uiText("ui.reputationLostOnFailure"), value: String(offer.failReputation ?? 0),
      editor: <Numeric label="ui.reputationLostOnFailure" value={offer.failReputation} onChange={failReputation => change({ failReputation })} /> },
    { id: "abandonReputation", short: uiText("ui.reputationLostOnAbandonment"), value: String(offer.abandonReputation ?? 0),
      editor: <Numeric label="ui.reputationLostOnAbandonment" value={offer.abandonReputation} onChange={abandonReputation => change({ abandonReputation })} /> },
    { id: "timeLimit", short: uiText("ui.bounty.limit"), value: offer.timeLimitMinutes ? fill("ui.bounty.minutes", offer.timeLimitMinutes) : uiText("ui.none"),
      editor: <Numeric label="ui.timeLimitGameMinutes" value={offer.timeLimitMinutes} min={0.1} step={0.1} max={1440} onChange={timeLimitMinutes => change({ timeLimitMinutes })} /> },
    { id: "noDeath", short: uiText("ui.noDeaths"), flag: { on: !!offer.noDeath, toggle: () => change({ noDeath: offer.noDeath ? undefined : true }) },
      editor: <label><input type="checkbox" checked={!!offer.noDeath} onChange={e => change({ noDeath: e.target.checked || undefined })} /> {uiText("ui.noDeaths")}</label> },
    { id: "requires", short: uiText("ui.prerequisiteQuests"), value: requirementName(offer.requires),
      editor: <QuestSelect label="ui.prerequisiteQuests" value={offer.requires?.questId ?? ""}
        onChange={questId => change({ requires: questId ? { questId } : undefined })} /> },
    { id: "pool", short: uiText("ui.bountyPools"), value: poolName(board, pool),
      editor: <label className="field">{uiText("ui.bountyPools")}<MiddleSelect value={board.id + "/" + pool.id} disabled={pool.bounties.length < 2}
        onChange={e => moveBounty(offer, e.target.value)}>
        {boards.length > 1 ? boards.map(target => <optgroup key={target.id} label={localized(lang, locale, target.titleKey)}>{pools(target)}</optgroup>) : pools(board)}
      </MiddleSelect></label> },
  ];
}

/** Asks which pool a new bounty of this rarity belongs to. */
export function PoolPicker({ board, level, onClose }: { board: BountyBoard; level?: Bounty["rarity"]; onClose: () => void }) {
  const { lang, locale } = useEditor();
  const choose = (id?: string) => { addBounty(id, level); onClose(); };
  return <Modal title={uiText("ui.bounty.choosePool")} onClose={onClose} onSubmit={() => {}} footer={null}>
    <div className="bounty-pool-list">
      {board.pools.map(pool => <button type="button" key={pool.id} data-pool={pool.id} disabled={pool.bounties.length >= POOL_LIMIT} onClick={() => choose(pool.id)}>
        <strong>{poolName(board, pool)} · {pool.bounties.length}</strong>
        <small>{pool.bounties.map(offer => localized(lang, locale, offer.titleKey)).join(" / ")}</small>
      </button>)}
      <button type="button" data-pool="" onClick={() => choose()}>+ {uiText("ui.bounty.newPool")}</button>
    </div>
  </Modal>;
}

/** Creates right away when there is only one pool to choose from. */
export function useAddBounty(board: BountyBoard | undefined) {
  const [level, setLevel] = useState<Bounty["rarity"]>();
  const full = useEditor(state => bountiesFull(state.config));
  const open = board && !full;
  return {
    add: open ? (next: NonNullable<Bounty["rarity"]>) => {
      if (board.pools.length === 1 && board.pools[0].bounties.length < POOL_LIMIT) addBounty(board.pools[0].id, next);
      else setLevel(next);
    } : undefined,
    dialog: level && board && <PoolPicker board={board} level={level} onClose={() => setLevel(undefined)} />,
  };
}
