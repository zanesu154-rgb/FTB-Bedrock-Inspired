import { DETAIL_LIMIT } from "../../export/detailUi";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { MiddleText } from "../../ui/MiddleText";
import { MAX_POOL_WEIGHT } from "../../schema/numeric";
import { firstStructure, StructureFields } from "./StructureFields";
import { defaultText, message, uiText as dictionaryText } from "../../i18n/messages";
import { catalogLocale, fallback, type SiteLocale } from "../../i18n/registry";
import type { LangPack } from "../../schema/lang";
import { BTB_CHECK } from "../../skin/btb";
import { EntryTypeIcon, type EntryTypeIconSource } from "./EntryTypeIcon";
import { timeArt, useReleaseArt } from "../releaseArt";
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import { isResourceId, normalizeLootTable, type Condition, type LeafReward, type Quest, type Reward } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { ResourceArt, ResourceField } from "../ResourcePicker";
import { describeResource, entryTarget, withResource } from "../resourceCatalog";
import { toolWarnings } from "../../schema/useOnBlock";
import { supportsWhen, WhenFields } from "./WhenFields";
import { BundleFields, ItemRewardFields } from "./BundleFields";
import { AnyOfFields } from "./AnyOfFields";
import { conditionTargets, isAnyOf, supportsAnyOf } from "../../schema/anyOf";
import { Caption, Field, IntegerField, projectField } from "./Field";
import { useFieldIssues } from "./FieldIssues";
import { defaultAmount, defaultBlock, ENERGY_RADIUS, formatBuckets, formatEnergy, hasEnergyPack, parseBuckets, parseEnergy, storedResources, targetsFor, type EnergyKind, type StoredResource } from "../../schema/energy";
import { contentName, storageTarget } from "../../export/detailUi";
import { BuildFields } from "./BuildFields";
import { EnchantedItemFields, EnchantmentFields } from "./EnchantFields";
import { ContentDialog } from "./ContentDialog";
import { whenIsActive } from "../../export/whenText";
import { conditionPlaceholder } from "../editLanguage";
import { conditionSummary, rewardSummary } from "./summaries";
import { ENTITY_FAMILY_ART } from "../../skin/itemFamilies";
import { LOTTERY_RARITIES, type Rarity } from "../../export/lottery";
import { LOOT_TABLE_GROUPS, OFFICIAL_LOOT_TABLES, lootTableGroup, lootTableName } from "../lootTables";

export const conditionChoices = {
  collect: ["minecraft:oak_planks", "ui.collect", "ui.checksForTheSpecifiedItemsInThePlayer"],
  enchanted_item: ["minecraft:enchanted_book", "ui.enchanted.title", "ui.enchanted.help"],
  kill: ["minecraft:iron_sword", "ui.defeat", "ui.countDefeatingASpecificEntityOrEntityFamily"],
  tame: ["minecraft:bone", "ui.tame.label", "ui.tame.help"],
  breed: ["minecraft:wheat", "ui.breed.label", "ui.breed.help"],
  break_block: ["minecraft:coal", "ui.breakBlock", "ui.countBreakingASpecificBlock"],
  place_block: ["minecraft:grass_block", "ui.placeBlock", "ui.countPlacingASpecificBlock"],
  interact_entity: ["minecraft:emerald", "ui.interactWithEntity", "ui.countInteractingWithASpecificEntity"],
  use_item: ["minecraft:ender_pearl", "ui.useItem", "ui.countUsingASpecificItem"],
  reach_dimension: ["minecraft:netherrack", "ui.reachDimension", "ui.checksWhetherThePlayerEntersTheTargetDimension"],
  reach_biome: ["minecraft:grass_block", "ui.reachBiome", "ui.checksWhetherThePlayerEntersTheTargetBiome"],
  nearby_block: ["minecraft:grass_block", "ui.nearbyBlock", "ui.nearbyCheck"],
  build_structure: ["minecraft:brick_block", "ui.build.title", "ui.build.help"],
  nearby_energy: ["minecraft:redstone", "ui.energy.title", "ui.energy.help"],
  active_multiblock: ["minecraft:blast_furnace", "ui.multiblock.title", "ui.multiblock.help"],
  reach_height: ["minecraft:elytra", "ui.reachHeight", "ui.checkIfThePlayerReachesATargetY"],
  enter_structure: ["minecraft:compass", "ui.structure.title", "ui.structure.distance"],
  reach_area: ["minecraft:compass", "ui.reachArea", "ui.checkIfThePlayerEntersACoordinateBox"],
  has_tag: ["minecraft:name_tag", "ui.hasTag", "ui.checkIfThePlayerHasASpecificTag"],
  scoreboard: ["minecraft:oak_sign", "ui.scoreboard2", "ui.checkIfThePlayerSScoreOnAn"],
  script_event: ["minecraft:command_block", "ui.scriptEvent", "ui.receiveASignalSentAsThePlayerFrom"],
  checkmark: [BTB_CHECK, "ui.manualCheck", "ui.thePlayerChecksOffThisObjectiveInThe"],
} as const;
/** Rarity picker for a reward or a lottery / choice option: frame in the lottery, name colour in tooltips. */
function RaritySelect<T extends { rarity?: Rarity }>({ value, onChange }: { value: T; onChange: (next: T) => void }) {
  const locale = useEditor(state => state.siteLocale);
  return <MiddleSelect data-tour="rarity" aria-label={uiText("ui.rarity")} value={value.rarity ?? "common"} onChange={event => {
    const rarity = event.target.value as Rarity;
    const { rarity: _rarity, ...rest } = value;
    onChange((rarity === "common" ? rest : { ...rest, rarity }) as T);
  }}>
    {LOTTERY_RARITIES.map(entry => <option key={entry} value={entry}>{uiText("ui.rarity." + entry, locale)}</option>)}
  </MiddleSelect>;
}

const COMMON_FAMILIES = [
  "monster", "undead", "arthropod", "zombie", "skeleton", "illager", "villager", "aquatic", "mob", "player",
] as const;

/** Vanilla entity families, common ones first (official names from the behavior pack). */
function FamilyPicker({ value, onChange }: { value: string; onChange: (family: string) => void }) {
  const locale = useEditor(state => state.siteLocale);
  const label = (id: string) => `${ENTITY_FAMILY_ART[id].name[locale]} · ${id}`;
  const common = COMMON_FAMILIES.filter(id => ENTITY_FAMILY_ART[id]);
  const rest = Object.keys(ENTITY_FAMILY_ART).filter(id => !common.includes(id as typeof common[number]))
    .sort((a, b) => ENTITY_FAMILY_ART[a].name[locale].localeCompare(ENTITY_FAMILY_ART[b].name[locale], locale.replace("_", "-")));
  return <label className="field">{uiText("ui.entityFamily")}
    <MiddleSelect value={ENTITY_FAMILY_ART[value] ? value : ""} onChange={event => { if (event.target.value) onChange(event.target.value); }}>
      <option value="">{uiText("ui.custom")}</option>
      <optgroup label={uiText("ui.common")}>{common.map(id => <option key={id} value={id}>{label(id)}</option>)}</optgroup>
      <optgroup label={uiText("ui.all")}>{rest.map(id => <option key={id} value={id}>{label(id)}</option>)}</optgroup>
    </MiddleSelect>
  </label>;
}

/** Vanilla loot tables grouped by where they come from; custom paths stay in the text field below. */
function LootTablePicker({ value, onChange }: { value: string; onChange: (table: string) => void }) {
  const locale = useEditor(state => state.siteLocale);

  return <label className="field">{uiText("ui.vanillaLootTable")}
    <MiddleSelect value={OFFICIAL_LOOT_TABLES.includes(value) ? value : ""} onChange={event => { if (event.target.value) onChange(event.target.value); }}>
      <option value="">{uiText("ui.custom")}</option>
      {LOOT_TABLE_GROUPS.map(group => <optgroup key={group.id} label={message(locale, group.name)}>
        {OFFICIAL_LOOT_TABLES.filter(path => lootTableGroup(path) === group.id).map(path => <option key={path} value={path}>
          {lootTableName(path, locale) ?? path}
        </option>)}
      </optgroup>)}
    </MiddleSelect>
  </label>;
}
export const rewardChoices = {
  item: ["minecraft:oak_planks", "ui.item", "ui.grantsTheSpecifiedItems"],
  xp: ["minecraft:experience_bottle", "ui.experience", "ui.grantsExperiencePointsOrLevels"],
  scoreboard: ["minecraft:oak_sign", "ui.scoreboard", "ui.scoreRewardHelp"],
  command: ["minecraft:command_block", "ui.command", "ui.runACommandAsTheClaimingPlayer"],
  loot_table: ["minecraft:chest", "ui.lootTable", "ui.spawnDropsFromABehaviorPackLootTable"],
  random: ["textures/ui/random_dice", "ui.randomReward", "ui.pickOneRewardFromAWeightedPool"],
  choice: ["textures/ui/icon_blackfriday", "ui.choiceReward", "ui.letThePlayerChoose1Of24"],
} as const;
/** These only work with UtilityCraft, so they are offered only when it is imported. A condition that is there already stays. */
const PACK_CONDITIONS = new Set<string>(["nearby_energy", "active_multiblock"] satisfies Condition["type"][]);
export const offered = (type: string) => !PACK_CONDITIONS.has(type) || hasEnergyPack(useEditor.getState().importedResources);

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
      <strong><MiddleText>{uiText(title)}</MiddleText></strong><button data-tour="entry-change" type="button" className="ghost" onClick={() => setPicking(true)}>{uiText("ui.change")}</button></header>
    <p className="entry-summary">{summary}</p>
    {children}
    <footer>
      <button type="button" className="ghost" disabled={index === 0} onClick={() => onMove(index - 1)}>{uiText("ui.moveUp")}</button>
      <button type="button" className="ghost" disabled={index + 1 === count} onClick={() => onMove(index + 1)}>{uiText("ui.moveDown")}</button>
      <button type="button" className="danger" onClick={onRemove}>{uiText("ui.delete")}</button>
    </footer>
    {picking && <EntryTypeDialog options={options} kind={kind} onClose={() => setPicking(false)} onPick={value => {
      if (value !== kind) onType(value);
      setPicking(false);
    }} />}
  </article>;
}

/** Every condition or reward type with its icon and description. */
export function EntryTypeDialog<T extends string>({ options, kind, onPick, onClose }: {
  options: Record<T, Choice>; kind?: T; onPick: (value: T) => void; onClose: () => void;
}) {
  return <Modal title={uiText("ui.chooseType")} onClose={onClose} onSubmit={onClose} footer={null}>
    <div className="entry-type-options">{(Object.keys(options) as T[]).filter(value => value === kind || offered(value)).map(value => {
      const [source, label, help] = options[value];
      const unavailable = value === "enter_structure" && !firstStructure();
      return <button disabled={unavailable} type="button" key={value} data-tour={"entry-" + value} aria-pressed={kind && value === kind}
        onClick={() => onPick(value)}><EntryTypeIcon source={source} /><strong>{uiText(label)}</strong><small>{uiText(unavailable ? "ui.structure.none" : help)}</small></button>;
    })}</div>
  </Modal>;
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
  const projectLocale = useEditor(state => state.locale);
  const lang = useEditor(state => state.lang);
  const itemNames = useEditor(state => state.itemNames);
  return { locale, projectLocale, lang, itemNames };
}

function conditionTargetKey(entry: Condition): string {
  if (entry.type === "kill" || entry.type === "tame" || entry.type === "breed") return entry.family !== undefined ? `${entry.type}:family:${entry.family}` : `${entry.type}:entity:${entry.entityId ?? ""}`;
  if ("itemId" in entry) return `${entry.type}:${entry.itemId}`;
  if (entry.type === "build_structure") return [entry.type, entry.size.join("x"), entry.blockIds.join(), entry.cells.join("")].join(":");
  if ("blockId" in entry) return `${entry.type}:${entry.blockId}`;
  if ("entityId" in entry) return `${entry.type}:${entry.entityId}`;
  if ("biomeId" in entry) return `${entry.type}:${entry.biomeId}`;
  if (entry.type === "reach_dimension") return `${entry.type}:${entry.dimensionId}`;
  if (entry.type === "reach_height") return `${entry.type}:${entry.direction}:${entry.y}`;
  if (entry.type === "enter_structure") return entry.type + ":" + entry.structureId;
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
      }}>{uiText(copied ? "ui.copied" : "ui.copy")}</button>
    </div>
  </div>;
}

function anyOfField(entry: Condition): string {
  if (entry.type === "collect" || entry.type === "use_item" || entry.type === "enchanted_item") return "itemIds";
  if (entry.type === "break_block" || entry.type === "place_block" || entry.type === "nearby_block" || entry.type === "nearby_energy" || entry.type === "active_multiblock") return "blockIds";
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
  const resources = useEditor(state => state.importedResources);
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
      const placeholder = conditionPlaceholder(entry, { ...context, locale: context.projectLocale });
      const entityId = (entry.type === "kill" || entry.type === "tame" || entry.type === "breed") ? entry.entityId : entry.type === "interact_entity" ? entry.entityId : undefined;
      const entity = entityId ? describeResource("entity", entityId, context, icons, release, uploadedIconIds) : undefined;
      const target = entryTarget(entry);
      const isKillFamily = (entry.type === "kill" || entry.type === "tame" || entry.type === "breed") && entry.family !== undefined;
      return <EntryCard art={entity && <ResourceArt icon={entity.icon} entityId={entity.id} label={entity[catalogLocale(context.locale)]} />}
        key={entry.id} entryKey={`conditions/${entry.id}`} index={index} count={entries.length} kind={entry.type} options={conditionChoices}
        summary={<>
          {summary}
          {"when" in entry && entry.when?.time ? <img alt="" width={16} height={16} data-time-icon={entry.when.time} src={timeArt(release, entry.when.time)} /> : null}
        </>} onType={kind => replace({ ...blankCondition(entry.id, kind), ...(entry.textKey ? { textKey: entry.textKey } : {}) })}
        onMove={next => change(move(entries, index, next))} onRemove={() => change(entries.filter((_, i) => i !== index))}>
        {(entry.type === "kill" || entry.type === "tame" || entry.type === "breed") && <label className="field">{uiText("ui.matchBy")}
          <MiddleSelect value={isKillFamily ? "family" : entry.entityId ? "entityId" : "any"} onChange={event => {
            const base = { id: entry.id, type: entry.type, count: entry.count, when: entry.when, ...(entry.textKey ? { textKey: entry.textKey } : {}) };
            replace(event.target.value === "any" ? base : event.target.value === "family"
              ? { ...base, family: entry.type === "tame" ? "wolf" : entry.type === "breed" ? "cow" : "monster" }
              : { ...base, entityId: entry.type === "tame" ? "minecraft:wolf" : entry.type === "breed" ? "minecraft:cow" : "minecraft:zombie" });
          }}>
            {entry.type !== "kill" && <option value="any">{uiText("ui.tame.any")}</option>}
            <option value="entityId">{uiText("ui.entityID")}</option>
            <option value="family">{uiText("ui.entityFamily")}</option>
          </MiddleSelect>
        </label>}
        {entry.type === "tame" && conditionTargets(entry).some(id => resources["entity:" + id]?.tameable === false) &&
          <Caption text="ui.tame.warning" />}
        {isKillFamily && <>
          <FamilyPicker value={entry.family ?? ""} onChange={family => replace({ ...entry, family })} />
          <Field field={`conditions.${index}.family`} label={uiText("ui.familyID")} value={entry.family ?? ""}
            onCommit={value => replace({ ...entry, family: value.trim() })} />
        </>}
        {entry.type === "nearby_energy" && <>
          <div className="field"><span>{uiText("ui.storage.resource")}</span>
            <div className="segments stored-kinds" role="group" aria-label={uiText("ui.storage.resource")}>
              {[undefined, ...storedResources].map(resource => <button key={resource ?? "energy"} type="button" data-stored={resource ?? "energy"} aria-pressed={entry.resource === resource}
                onClick={() => { if (entry.resource !== resource) replace(withStored(entry, resource)); }}>{uiText("ui.storage." + (resource ?? "energy"))}</button>)}
            </div>
          </div>
          {entry.resource && <ContentField resource={entry.resource} value={entry.content} onChange={content => replace({ ...entry, content })} />}
          <label className="field">{uiText("ui.energy.target")}
            <MiddleSelect value={entry.blockId === undefined ? entry.target : "block"} onChange={event => {
              const { blockId: _block, blockIds: _blocks, ...rest } = entry;
              const kind = event.target.value;
              replace(kind === "block" ? { ...rest, target: "any", blockId: defaultBlock(entry.resource) } : { ...rest, target: kind as EnergyKind });
            }}>
              {targetsFor(entry.resource).map(kind => <option key={kind} value={kind}>{uiText(storageTarget(entry.resource, kind))}</option>)}
              <option value="block">{uiText("ui.energy.block")}</option>
            </MiddleSelect>
          </label>
          {entry.target === "battery" && <Caption text="ui.energy.creative" />}
        </>}
        {entry.type === "build_structure" && <BuildFields quest={quest} entry={entry} field={`conditions.${index}`} onChange={replace} />}
        {entry.type === "active_multiblock" && <label className="field">{uiText("ui.energy.target")}
          <MiddleSelect value={entry.blockId === undefined ? "any" : "block"} onChange={event => {
            const { blockId: _block, blockIds: _blocks, ...rest } = entry;
            replace(event.target.value === "block" ? { ...rest, blockId: DEFAULT_CONTROLLER } : rest);
          }}>
            <option value="any">{uiText("ui.multiblock.any")}</option>
            <option value="block">{uiText("ui.multiblock.controller")}</option>
          </MiddleSelect>
        </label>}
        {entry.type === "enchanted_item" && <EnchantedItemFields entry={entry} onChange={replace} />}
        {target && <ResourceField advanced={advanced} target={target}
          field={`conditions.${index}.${conditionResourceField(entry)}`}
          onCommit={(id, count, alternatives) => replace(withResource(entry, id, count, alternatives))} />}
        {supportsAnyOf(entry) && <AnyOfFields entry={entry} field={`conditions.${index}.${anyOfField(entry)}`} onChange={replace} />}
        {entry.type === "collect" && isAnyOf(entry) && <>
          <label className="entry-checkbox"><input type="checkbox" checked={!!entry.sameItem}
            onChange={event => replace({ ...entry, sameItem: event.target.checked || undefined })} />{uiText("ui.sameItem.label")}</label>
          <Caption text="ui.sameItem.help" />
        </>}
        {entry.type === "enchanted_item" && <EnchantmentFields entry={entry} field={`conditions.${index}.enchantments`} onChange={replace} />}
        {entry.type === "nearby_block" && <>
          <Caption text="ui.nearbyLimit" />
          <IntegerField min={2} max={8} field={`conditions.${index}.radius`} label={uiText("ui.nearbyRadius")} value={String(entry.radius)}
            onCommit={value => replace({ ...entry, radius: value })} />
          <ResourceField advanced={advanced} field={`conditions.${index}.dimensionId`}
            target={{ kind: "dimension", id: entry.dimensionId ?? "" }}
            onCommit={id => replace({ ...entry, dimensionId: id || undefined })} />
          <button type="button" className="ghost" disabled={!entry.dimensionId}
            onClick={() => replace({ ...entry, dimensionId: undefined })}>{uiText("ui.nearbyAnyDimension")}</button>
        </>}
        {entry.type === "nearby_energy" && <>
          {entry.resource ? <Field key={entry.resource} field={`conditions.${index}.amount`} label={uiText("ui.storage.amount")} value={formatBuckets(entry.amount)}
            hint={`${entry.amount.toLocaleString("en-US")} mB · ${uiText("ui.storage.amountHint")}`}
            validate={text => parseBuckets(text) === undefined ? uiText("ui.storage.amountError") : undefined}
            onCommit={text => replace({ ...entry, amount: parseBuckets(text)! })} />
          : <Field key="energy" field={`conditions.${index}.amount`} label={uiText("ui.energy.amount")} value={formatEnergy(entry.amount)}
            hint={`${entry.amount.toLocaleString("en-US")} DE · ${uiText("ui.energy.amountHint")}`}
            validate={text => parseEnergy(text) === undefined ? uiText("ui.energy.amountError") : undefined}
            onCommit={text => replace({ ...entry, amount: parseEnergy(text)! })} />}
          <IntegerField {...ENERGY_RADIUS} field={`conditions.${index}.radius`} label={uiText("ui.energy.radius")} value={String(entry.radius)}
            onCommit={value => replace({ ...entry, radius: value })} />
          <ResourceField advanced={advanced} field={`conditions.${index}.dimensionId`}
            target={{ kind: "dimension", id: entry.dimensionId ?? "" }}
            onCommit={id => replace({ ...entry, dimensionId: id || undefined })} />
          <button type="button" className="ghost" disabled={!entry.dimensionId}
            onClick={() => replace({ ...entry, dimensionId: undefined })}>{uiText("ui.nearbyAnyDimension")}</button>
        </>}
        {entry.type === "active_multiblock" && <IntegerField {...ENERGY_RADIUS} field={`conditions.${index}.radius`} label={uiText("ui.energy.radius")} value={String(entry.radius)}
          onCommit={value => replace({ ...entry, radius: value })} />}
        {(entry.type === "active_multiblock" || entry.type === "build_structure") && <>
          <ResourceField advanced={advanced} field={`conditions.${index}.dimensionId`}
            target={{ kind: "dimension", id: entry.dimensionId ?? "" }}
            onCommit={id => replace({ ...entry, dimensionId: id || undefined })} />
          <button type="button" className="ghost" disabled={!entry.dimensionId}
            onClick={() => replace({ ...entry, dimensionId: undefined })}>{uiText("ui.nearbyAnyDimension")}</button>
          {quest.repeatable && <Caption text="ui.build.repeat" />}
        </>}
        {entry.type === "reach_height" && <>
          <IntegerField field={`conditions.${index}.y`} label={uiText("ui.targetY")} value={String(entry.y)}
            onCommit={value => replace({ ...entry, y: value })} />
          <label className="field">{uiText("ui.direction")}
            <MiddleSelect value={entry.direction} onChange={event => replace({ ...entry, direction: event.target.value as "above" | "below" })}>
              <option value="above">{uiText("ui.aboveOrEqual")}</option>
              <option value="below">{uiText("ui.belowOrEqual")}</option>
            </MiddleSelect>
          </label>
        </>}
        {entry.type === "enter_structure" && <StructureFields field={`conditions.${index}`} entry={entry} onChange={replace} />}
        {entry.type === "reach_area" && <>
          <div className="field">
            <span>{uiText("ui.minCorner")}</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>
              {(["X", "Y", "Z"] as const).map((axis, i) => (
                <IntegerField max={entry.max[i]} key={axis} field={`conditions.${index}.min`} label={axis} value={String(entry.min[i])} placeholder={String([0, 60, 0][i])}
                  onCommit={value => {
                    const next: [number, number, number] = [...entry.min];
                    next[i] = value;
                    replace({ ...entry, min: next });
                  }} />
              ))}
            </div>
          </div>
          <div className="field">
            <span>{uiText("ui.maxCorner")}</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>
              {(["X", "Y", "Z"] as const).map((axis, i) => (
                <IntegerField min={entry.min[i]} key={axis} field={`conditions.${index}.max`} label={axis} value={String(entry.max[i])} placeholder={String([10, 80, 10][i])}
                  onCommit={value => {
                    const next: [number, number, number] = [...entry.max];
                    next[i] = value;
                    replace({ ...entry, max: next });
                  }} />
              ))}
            </div>
          </div>
        </>}
        {entry.type === "has_tag" && <Field field={`conditions.${index}.tag`} label={uiText("ui.tag")} value={entry.tag}
          onCommit={value => replace({ ...entry, tag: value })} />}
        {entry.type === "scoreboard" && <>
          <ObjectiveField field={`conditions.${index}.objective`} value={entry.objective}
            onCommit={value => replace({ ...entry, objective: value })} />
          <IntegerField field={`conditions.${index}.min`} label={uiText("ui.minimumScore")} value={String(entry.min)}
            onCommit={value => replace({ ...entry, min: value })} />
        </>}
        {entry.type === "script_event" && <>
          <Field field={`conditions.${index}.eventId`} label={uiText("ui.eventID")} value={entry.eventId}
            onCommit={value => replace({ ...entry, eventId: value.trim() })} />
          <CopySnippet label="ui.exampleCommand" code={`/execute as <${dictionaryText("default.player")}> run scriptevent tzgq:signal ${entry.eventId}`} />
          <CopySnippet label="ui.exampleScript" code={`player.runCommand("scriptevent tzgq:signal ${entry.eventId}")`} />
        </>}
        {supportsWhen(entry.type) && <WhenFields type={entry.type} field={`conditions.${index}.when`} when={"when" in entry ? entry.when : undefined} onChange={when => replace({ ...entry, when } as Condition)} />}
        {toolWarnings(entry, resources).map(key => <small className="field-hint" key={key}>{uiText(key)}</small>)}
        {targetChanged && <Caption text="ui.keepingTheSameConditionIDPreservesExistingProgress" />}
        {"count" in entry && <IntegerField min={1} max={entry.type === "enchanted_item" ? 64 : undefined} field={`conditions.${index}.count`} label={uiText("ui.count")} value={String(entry.count)} onCommit={value => replace({ ...entry, count: value })} />}
        {entry.type === "collect" && <label className="entry-checkbox"><input type="checkbox" checked={entry.consume === true}
          onChange={event => replace({ ...entry, consume: event.target.checked })} />{uiText("ui.consume")}</label>}
        {entry.type === "collect" && entry.consume === true && <small className="field-hint">{uiText("ui.submitAfterUnlock")}</small>}
        <Field field={`conditions.${index}.textKey`} label={uiText("ui.displayText")}
          {...projectField(context.lang, context.projectLocale, entry.textKey, placeholder)}
          hint={uiText("ui.leaveBlankToUseTheDefaultTextAbove")}
          onCommit={value => onConditionText ? onConditionText(entry.id, value) : setConditionText(quest.id, entry.id, value)} />
        {"when" in entry && whenIsActive(entry.when) && <Caption text="ui.customConditionWhen" />}
      </EntryCard>;
    })}
    {issue.feedback}
    {!onlyId && <button data-tour="add-condition" type="button" disabled={entries.length >= (limit ?? DETAIL_LIMIT)} {...issue.attributes} className="ghost" onClick={() => change([...entries, blankCondition(nextEntryId(entries, "cond"), "checkmark")])}>+ {uiText("ui.addCondition")}</button>}
  </div>;
}

/** Objective name with the ones this project already uses as suggestions. */
export function ObjectiveField({ value, onCommit, field }: { value: string; onCommit: (value: string) => void; field?: string }) {
  const id = useId();
  const config = useEditor(state => state.config);
  const names = useMemo(() => {
    const found = new Set<string>(config.bounties?.map(board => board.reputation?.objective ?? "tzgq_rep"));
    JSON.stringify(config, (key, entry) => {
      if (key === "objective" && typeof entry === "string" && entry) found.add(entry);
      return entry;
    });
    return [...found];
  }, [config]);
  return <>
    <Field field={field} list={id} label={uiText("ui.objective")} value={value} onCommit={next => onCommit(next.trim())} />
    <datalist id={id}>{names.map(name => <option key={name} value={name} />)}</datalist>
  </>;
}

function LeafRewardFields({ entry, fieldPrefix, advanced, locale, lang, setLang, onChange }: {
  entry: LeafReward;
  fieldPrefix: string;
  advanced: boolean;
  locale: SiteLocale;
  lang: LangPack;
  setLang: (locale: SiteLocale, key: string, value: string | undefined) => void;
  onChange: (next: LeafReward) => void;
}) {
  if (entry.type === "bundle") {
    return <BundleFields {...{ entry, fieldPrefix, advanced, locale, lang, setLang, onChange }} />;
  }
  if (entry.type === "item") {
    return <ItemRewardFields item={entry} field={fieldPrefix} advanced={advanced} onChange={item => onChange({ ...entry, ...item })} />;
  }
  if (entry.type === "xp") {
    return <>
      <IntegerField min={1} field={`${fieldPrefix}.amount`} label={uiText("ui.count")} value={String(entry.amount)}
        onCommit={value => onChange({ ...entry, amount: value })} />
      <label className="field">{uiText("ui.experienceUnit")}
        <RewardUnit field={`${fieldPrefix}.unit`} value={entry.unit} onChange={unit => onChange({ ...entry, unit })} />
        <Caption text="ui.chooseWhetherTheAmountRepresentsPointsOrPlayer" />
      </label>
    </>;
  }
  if (entry.type === "scoreboard") {
    const setName = (value: string) => {
      const key = entry.textKey ?? `tzgq.campaign.${useEditor.getState().campaignId}.score_${crypto.randomUUID().slice(0, 8)}`;
      setLang(locale, key, value.trim() || undefined);
      const named = Object.values(useEditor.getState().lang).some(strings => strings?.[key]?.trim());
      if (named !== Boolean(entry.textKey)) onChange({ ...entry, textKey: named ? key : undefined });
    };
    return <>
      <ObjectiveField field={`${fieldPrefix}.objective`} value={entry.objective} onCommit={objective => onChange({ ...entry, objective })} />
      <IntegerField field={`${fieldPrefix}.amount`} label={uiText("ui.scoreAmount")} value={String(entry.amount)}
        onCommit={amount => onChange({ ...entry, amount })} />
      <Caption text="ui.scoreAmountHint" />
      <Field field={`${fieldPrefix}.textKey`} label={uiText("ui.scoreName")}
        {...projectField(lang, locale, entry.textKey, entry.objective)} onCommit={setName} />
    </>;
  }
  if (entry.type === "command") {
    return <>
      <Field field={`${fieldPrefix}.command`} label={uiText("ui.command2")} value={entry.command} placeholder="effect @s speed 30 1"
        onCommit={value => onChange({ ...entry, command: value })} />
      <Caption text="ui.thisCommandRunsAsTheClaimingPlayerS" />
      <Field field={`${fieldPrefix}.textKey`} label={uiText("ui.displayText")}
        {...projectField(lang, locale, entry.textKey, entry.textKey)}
        onCommit={value => setLang(locale, entry.textKey, value.trim() ? value : undefined)} />
    </>;
  }
  return <>
    <LootTablePicker value={normalizeLootTable(entry.table)} onChange={table => onChange({ ...entry, table })} />
    <Field field={`${fieldPrefix}.table`} label={uiText("ui.lootTablePath")} value={entry.table} placeholder="chests/simple_dungeon"
      onCommit={value => onChange({ ...entry, table: value.trim() })} />
    <Caption text="ui.acceptsChestsXLootTablesChestsXOr" />
  </>;
}

// Keep an incomplete option in this card, including reorders and quantity
// edits. Other cards still work with the last committed reward array.
function RewardDraft({ saved, commit, children }: {
  saved: Reward;
  commit: (reward: Reward) => void;
  children: (entry: Reward, replace: (reward: Reward) => void) => ReactNode;
}) {
  const [draft, setDraft] = useState<{ base: Reward; value: Reward }>();
  if (draft && draft.base !== saved) setDraft(undefined);
  return children(draft?.base === saved ? draft.value : saved, next => {
    const leaves = next.type === "choice" ? next.options : next.type === "random" ? next.pool.map(row => row.reward) : [next];
    if (leaves.some(leaf => leaf.type === "bundle" && leaf.items.some(item => !isResourceId(item.itemId)))) {
      setDraft({ base: saved, value: next });
    } else {
      setDraft(undefined);
      commit(next);
    }
  });
}

export function Rewards({ quest, advanced, onChange, onlyId, namespace, limit }: EntryProps & { namespace?: string }) {
  const context = useContextForSummary();
  const campaignId = useEditor(state => state.campaignId);
  const setLang = useEditor(state => state.setLang);
  const entries = quest.rewards;
  const initializeCommandText = (key: string) => {
    for (const locale of fallback(useEditor.getState().siteLocale)) {
      if (context.lang[locale]?.[key] === undefined) setLang(locale, key, defaultText("speed", locale));
    }
  };
  const change = (rewards: Reward[]) => onChange({ rewards });
  const commandTextKey = (rewardId: string, suffix = "") => `${namespace ?? `tzgq.campaign.${campaignId}.${quest.id}`}.reward.${rewardId}${suffix}`;
  return <div>
    {entries.map((entry, index) => {
      if (onlyId && entry.id !== onlyId) return null;
      return <RewardDraft key={entry.id} saved={entry} commit={value => change(changeAt(entries, index, value))}>
        {(entry, replace) => {
          const totalWeight = entry.type === "random" ? entry.pool.reduce((sum, item) => sum + (item.weight > 0 ? item.weight : 0), 0) : 0;
          return <EntryCard key={entry.id} entryKey={`rewards/${entry.id}`} index={index} count={entries.length} kind={entry.type} options={rewardChoices}
            summary={rewardSummary(entry, context)}
            onType={kind => {
              const next = blankReward(entry.id, kind, commandTextKey(entry.id));
              if (kind === "command") initializeCommandText(next.textKey!);
              replace(next);
            }}
            onMove={next => change(move(entries, index, next))} onRemove={() => change(entries.filter((_, i) => i !== index))}>
            {entry.type === "random" ? (
              <div className="field">
                <label className="entry-checkbox"><input data-tour="animation" type="checkbox" checked={entry.animation !== false}
                  onChange={event => {
                    const { animation: _animation, ...rest } = entry;
                    replace(event.target.checked ? rest : { ...rest, animation: false });
                  }} />{uiText("ui.lotteryAnimation")}</label>
                <span>{uiText("ui.randomPoolMax8")}</span>
                {entry.pool.map((item, j) => {
                  const pct = totalWeight > 0 && item.weight > 0 ? Math.round((item.weight / totalWeight) * 1000) / 10 : 0;
                  const replacePool = (nextPool: typeof entry.pool) => replace({ ...entry, pool: nextPool });
                  return <div key={j} style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: "6px", padding: "8px", marginTop: "6px" }}>
                    <div style={{ display: "flex", gap: "6px", alignItems: "center", marginBottom: "6px", flexWrap: "wrap" }}>
                      <MiddleSelect value={item.reward.type} onChange={event => {
                        const nextType = event.target.value as LeafReward["type"];
                        const key = commandTextKey(entry.id, `_p${j}`);
                        const nextLeaf = blankLeafReward(nextType, key);
                        if (nextType === "command") initializeCommandText(key);
                        replacePool(changeAt(entry.pool, j, { ...item, reward: nextLeaf }));
                      }}>
                        <option value="item">{uiText("ui.item")}</option>
                        <option value="bundle">{uiText("ui.bundle.label")}</option>
                        <option value="xp">{uiText("ui.experience")}</option>
                        <option value="scoreboard">{uiText("ui.scoreboard")}</option>
                        <option value="command">{uiText("ui.command")}</option>
                        <option value="loot_table">{uiText("ui.lootTable")}</option>
                      </MiddleSelect>
                      <span style={{ fontSize: "12px", opacity: 0.8 }}>{uiText("ui.chance")}: {pct}%</span>
                      <RaritySelect value={item.reward} onChange={reward => replacePool(changeAt(entry.pool, j, { ...item, reward }))} />
                      {entry.pool.length > 1 && <button type="button" className="danger" onClick={() => replacePool(entry.pool.filter((_, k) => k !== j))}>{uiText("ui.delete")}</button>}
                    </div>
                    <IntegerField min={1} max={MAX_POOL_WEIGHT} field={`rewards.${index}.pool.${j}.weight`} label={uiText("ui.weight")} value={String(item.weight)}
                      onCommit={value => replacePool(changeAt(entry.pool, j, { ...item, weight: value }))} />
                    <LeafRewardFields entry={item.reward} fieldPrefix={`rewards.${index}.pool.${j}.reward`} advanced={advanced}
                      locale={context.projectLocale} lang={context.lang} setLang={setLang}
                      onChange={nextLeaf => replacePool(changeAt(entry.pool, j, { ...item, reward: nextLeaf }))} />
                  </div>;
                })}
                {entry.pool.length < 8 && <button type="button" className="ghost" onClick={() => replace({
                  ...entry, pool: [...entry.pool, { reward: blankLeafReward("item"), weight: 1 }],
                })}>+ {uiText("ui.addPoolEntry")}</button>}
              </div>
            ) : entry.type === "choice" ? (
              <div className="field">
                <span>{uiText("ui.choiceOptions24")}</span>
                {entry.options.map((option, k) => {
                  const replaceOptions = (nextOptions: typeof entry.options) => replace({ ...entry, options: nextOptions });
                  return <div key={k} style={{ border: "1px solid rgba(255,255,255,0.12)", borderRadius: "6px", padding: "8px", marginTop: "6px" }}>
                    <div style={{ display: "flex", gap: "6px", alignItems: "center", marginBottom: "6px", flexWrap: "wrap" }}>
                      <MiddleSelect value={option.type} onChange={event => {
                        const nextType = event.target.value as LeafReward["type"];
                        const key = commandTextKey(entry.id, `_o${k}`);
                        const nextLeaf = blankLeafReward(nextType, key);
                        if (nextType === "command") initializeCommandText(key);
                        replaceOptions(changeAt(entry.options, k, nextLeaf));
                      }}>
                        <option value="item">{uiText("ui.item")}</option>
                        <option value="bundle">{uiText("ui.bundle.label")}</option>
                        <option value="xp">{uiText("ui.experience")}</option>
                        <option value="scoreboard">{uiText("ui.scoreboard")}</option>
                        <option value="command">{uiText("ui.command")}</option>
                        <option value="loot_table">{uiText("ui.lootTable")}</option>
                      </MiddleSelect>
                      <RaritySelect value={option} onChange={next => replaceOptions(changeAt(entry.options, k, next))} />
                      <button type="button" className="ghost" disabled={k === 0} onClick={() => replaceOptions(move(entry.options, k, k - 1))}>{uiText("ui.moveUp")}</button>
                      <button type="button" className="ghost" disabled={k + 1 === entry.options.length} onClick={() => replaceOptions(move(entry.options, k, k + 1))}>{uiText("ui.moveDown")}</button>
                      {entry.options.length > 2 && <button type="button" className="danger" onClick={() => replaceOptions(entry.options.filter((_, idx) => idx !== k))}>{uiText("ui.delete")}</button>}
                    </div>
                    <LeafRewardFields entry={option} fieldPrefix={`rewards.${index}.options.${k}`} advanced={advanced}
                      locale={context.projectLocale} lang={context.lang} setLang={setLang}
                      onChange={nextLeaf => replaceOptions(changeAt(entry.options, k, nextLeaf))} />
                  </div>;
                })}
                {entry.options.length < 4 && <button type="button" className="ghost" onClick={() => replace({
                  ...entry, options: [...entry.options, blankLeafReward("item")],
                })}>+ {uiText("ui.addOption")}</button>}
              </div>
            ) : (<>
              <div data-tour="reward-rarity" className="field"><span>{uiText("ui.rarity")}</span><RaritySelect value={entry} onChange={replace} /></div>
              <LeafRewardFields entry={entry} fieldPrefix={`rewards.${index}`} advanced={advanced}
                locale={context.projectLocale} lang={context.lang} setLang={setLang}
                onChange={next => { if (next.type !== "bundle") replace({ id: entry.id, ...next }); }} />
            </>)}
          </EntryCard>;
        }}
      </RewardDraft>;
    })}
    {!onlyId && <button data-tour="add-reward" type="button" disabled={entries.length >= (limit ?? DETAIL_LIMIT)} className="ghost" onClick={() => change([...entries, blankReward(nextEntryId(entries, "reward"), "item")])}>+ {uiText("ui.addReward")}</button>}
  </div>;
}

function RewardUnit({ field, value, onChange }: { field: string; value: "points" | "levels"; onChange: (unit: "points" | "levels") => void }) {
  const { attributes, feedback } = useFieldIssues(field);
  return <><MiddleSelect {...attributes} value={value} onChange={event => onChange(event.target.value as "points" | "levels")}>
    <option value="points">{uiText("ui.points")}</option><option value="levels">{uiText("ui.levels")}</option>
  </MiddleSelect>{feedback}</>;
}

type StoredCondition = Extract<Condition, { type: "nearby_energy" }>;

/** Another kind of contents starts with its own name and amount. The block stays, unless it was only the suggested one. */
export function withStored({ resource: old, content: _content, ...entry }: StoredCondition, resource: StoredResource | undefined): StoredCondition {
  const target = resource && entry.target === "battery" ? "tank" : !resource && entry.target === "tank" ? "battery" : entry.target;
  const amount = !old === !resource ? entry.amount : defaultAmount(resource);
  const suggested = entry.blockId === defaultBlock(old) && !entry.blockIds?.length;
  return { ...entry, ...(resource ? { resource } : {}), target, amount, ...(suggested ? { blockId: defaultBlock(resource) } : {}) };
}

function ContentField({ resource, value, onChange }: { resource: StoredResource; value?: string; onChange: (content: string | undefined) => void }) {
  const [open, setOpen] = useState(false);
  const site = useEditor(state => state.siteLocale);
  return <div className="field"><span>{uiText("ui.storage." + resource)}</span>
    <button type="button" className="content-field" data-content-field onClick={() => setOpen(true)}>{contentName(resource, value, site)}</button>
    {open && <ContentDialog resource={resource} value={value} onSave={onChange} onClose={() => setOpen(false)} />}
  </div>;
}

const DEFAULT_CONTROLLER = "utilitycraft:power_condenser_controller";

export function blankCondition(id: string, type: Condition["type"]): Condition {
  if (type === "collect") return { id, type, itemId: "minecraft:oak_planks", count: 1 };
  if (type === "breed") return { id, type, entityId: "minecraft:cow", count: 1 };
  if (type === "tame") return { id, type, entityId: "minecraft:wolf", count: 1 };
  if (type === "kill") return { id, type, entityId: "minecraft:zombie", count: 1 };
  if (type === "break_block") return { id, type, blockId: "minecraft:oak_log", count: 1 };
  if (type === "place_block") return { id, type, blockId: "minecraft:stone", count: 1 };
  if (type === "interact_entity") return { id, type, entityId: "minecraft:villager_v2", count: 1 };
  if (type === "use_item") return { id, type, itemId: "minecraft:ender_pearl", count: 1 };
  if (type === "reach_dimension") return { id, type, dimensionId: "minecraft:nether" };
  if (type === "reach_biome") return { id, type, biomeId: "minecraft:hell" };
  if (type === "nearby_block") return { id, type, blockId: "minecraft:trial_spawner", count: 1, radius: 6 };
  if (type === "enchanted_item") return { id, type, target: "weapon", enchantments: [{ id: "minecraft:sharpness", level: 1 }], count: 1 };
  if (type === "nearby_energy") return { id, type, target: "any", amount: 64000, radius: 8 };
  if (type === "active_multiblock") return { id, type, radius: 8 };
  if (type === "build_structure") return { id, type, size: [3, 3, 3], blockIds: [], cells: Array(27).fill(0), picture: true };
  if (type === "reach_height") return { id, type, y: 200, direction: "above" };
  if (type === "enter_structure") return { id, type, structureId: firstStructure() ?? "", radius: 32 };
  if (type === "reach_area") return { id, type, dimensionId: "minecraft:overworld", min: [0, 60, 0], max: [10, 80, 10] };
  if (type === "has_tag") return { id, type, tag: "quest_tag" };
  if (type === "scoreboard") return { id, type, objective: "kills", min: 1 };
  if (type === "script_event") return { id, type, eventId: "custom:signal" };
  return { id, type: "checkmark" };
}

type StandaloneLeaf = Exclude<LeafReward, { type: "bundle" }>;
export function blankLeafReward(type: StandaloneLeaf["type"], textKey?: string): StandaloneLeaf;
export function blankLeafReward(type: LeafReward["type"], textKey?: string): LeafReward;
export function blankLeafReward(type: LeafReward["type"], textKey = "tzgq.campaign.reward.cmd"): LeafReward {
  // Option indices can be reused after reordering. Keep new names independent of previous leaves.
  if (type === "bundle") return { type, textKey: textKey + ".bundle_" + crypto.randomUUID().slice(0, 8),
    items: [{ itemId: "", count: 1 }, { itemId: "", count: 1 }] };
  if (type === "item") return { type, itemId: "minecraft:torch", count: 1 };
  if (type === "xp") return { type, amount: 1, unit: "points" };
  if (type === "scoreboard") return { type, objective: "points", amount: 1 };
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
