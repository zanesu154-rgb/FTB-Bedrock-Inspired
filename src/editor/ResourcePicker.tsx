import { MiddleSelect } from "../ui/MiddleSelect";
import { MiddleText } from "../ui/MiddleText";
import { catalogLocale } from "../i18n/registry";
import { useResourceNames } from "./useResourceNames";
import { useAnimatedEntityIcon } from "./entityArtMotion";
import { artSource, useReleaseArt, type ArtSource } from "./releaseArt";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { catalogKeyFor, isItemIdentifier } from "./mainPack";
import { allowedTarget, describeResource, resourceIds, resourceLabels, technicalResource, visibilityKey, type ResourceTarget } from "./resourceCatalog";
import { useFieldIssues } from "./forms/FieldIssues";
import { Caption, Field } from "./forms/Field";
import { parseItemRewardCount } from "../schema/quest";
import { MAX_ALTERNATIVES } from "../schema/anyOf";
import { usePickerSelection } from "./pickerSelection";

const sourceLabel = {
  "official-render": "ui.renderedFromOfficialTextures", "official-flat": "ui.officialFlatTexture", "spawn-egg": "ui.spawnEggTexture",
} as const;

export function ResourceArt({ icon, label, source, entityId, fallback }: { icon?: string | null; label: string; source?: ArtSource; entityId?: string; fallback?: ReactNode }) {
  const frame = useAnimatedEntityIcon(icon, entityId);
  const [failed, setFailed] = useState<string>();
  return <span className="resource-art editor-icon" aria-hidden="true">{frame && frame !== failed
    ? <img src={frame} alt="" loading="lazy" onError={() => setFailed(frame)} />
    : fallback ?? (label.split(":").at(-1) || "?").slice(0, 1).toUpperCase()}
    {source && source !== "release" && frame !== failed && <small className="art-source-marker" title={uiText(sourceLabel[source])}>·</small>}
  </span>;
}

const breedable = new Set([
  "armadillo", "axolotl", "bee", "camel", "cat", "chicken", "cow", "donkey", "fox", "frog",
  "goat", "hoglin", "horse", "llama", "mooshroom", "ocelot", "panda", "pig", "rabbit",
  "sheep", "sniffer", "strider", "turtle", "wolf",
].map(id => "minecraft:" + id));
// Vanilla BP entities with tameable or tamemount. Trust and pre-tamed spawns do not count.
const tameable = new Set(["wolf", "cat", "parrot", "horse", "donkey", "mule", "llama"].map(id => "minecraft:" + id));

type PickerProps = { onClear?: () => void; target: ResourceTarget; onClose: () => void; onCommit: (id: string, count?: number | string, alternatives?: string[]) => void };

export function ResourcePicker({ target, onClose, onCommit, onClear }: PickerProps) {
  const { kind } = target;
  const release = useReleaseArt();
  const { itemNames, lang, iconUrls, uploadedIconIds, importedResources, entityVisibility, setEntityVisibility, locale } = useEditor();
  const lookup = useResourceNames(locale);
  const display = (entry: { id: string; en_US: string; zh_CN: string }) => lookup(kind, entry.id, entry[catalogLocale(locale)]);
  const [query, setQuery] = useState("");
  const world = kind === "biome" || kind === "dimension";
  const [manual, setManual] = useState("");
  const selectionLimit = target.selectionLimit ?? MAX_ALTERNATIVES + 1;
  const { restriction } = target;
  const valid = (id: string) => isItemIdentifier(id) && allowedTarget(restriction, id, importedResources, release);
  const selection = usePickerSelection(valid(target.id) ? target.id : "", (target.alternatives ?? []).filter(valid), selectionLimit);
  const value = manual.trim() || selection.ids[0] || "";
  const visibilityId = visibilityKey(kind, value);
  const [count, setCount] = useState(target.count === undefined ? undefined : String(target.count));
  const [limit, setLimit] = useState(72);
  const [allEntities, setAllEntities] = useState(false);
  const [technicalItems, setTechnicalItems] = useState(false);
  const [technicalEntitiesOpen, setTechnicalEntitiesOpen] = useState(false);
  const options = useMemo(() => {
    const context = { locale, lang, itemNames };
    return resourceIds(kind, context, iconUrls, release)
      .filter(id => allowedTarget(restriction, id, importedResources, release))
      .map(id => describeResource(kind, id, context, iconUrls, release, uploadedIconIds));
  }, [kind, lang, itemNames, iconUrls, uploadedIconIds, locale, release, restriction, importedResources]);
  const needle = query.trim().toLowerCase();
  const canTame = (id: string) => tameable.has(id) || importedResources[catalogKeyFor("entity", id)]?.tameable === true;
  const canBreed = (id: string) => id !== "minecraft:villager_v2" && id !== "minecraft:villager"
    && (importedResources[catalogKeyFor("entity", id)]?.breedable ?? breedable.has(id));
  const matches = options.filter(entry => {
    if (target.breed && !allEntities && !canBreed(entry.id)) return false;
    if (target.tame && !allEntities && !canTame(entry.id)) return false;
    return [entry.id, entry.en_US, entry.zh_CN, display(entry)].some(text =>
      text.toLowerCase().replaceAll("_", " ").includes(needle.replaceAll("_", " ")));
  });
  const isTechnical = (id: string) => {
    // A tameable component is stronger evidence than the missing-health heuristic.
    if (((target.tame && canTame(id)) || (target.breed && canBreed(id))) && entityVisibility[id] === undefined) return false;
    return technicalResource(kind, id, importedResources, entityVisibility, release);
  };
  function groupEntries(entries: typeof matches) {
    const groups = new Map<string, typeof matches>();
    for (const entry of entries) {
      const group = importedResources[catalogKeyFor(kind, entry.id)]?.packs[0]?.name ?? "";
      const row = groups.get(group) ?? [];
      row.push(entry);
      groups.set(group, row);
    }
    return [...groups].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b, locale.replace("_", "-"))).flatMap(([group, rows]) =>
      rows.map((entry, index) => ({ ...entry, heading: index === 0 ? group || (groups.size > 1 ? uiText("ui.vanillaAndEditorResources") : "") : "" })));
  }
  const results = groupEntries(matches.filter(entry => !isTechnical(entry.id) || kind === "item" && technicalItems));
  const technical = kind === "entity" ? groupEntries(matches.filter(entry => isTechnical(entry.id))) : [];
  const searchable = technicalEntitiesOpen ? [...results, ...technical] : results;
  const selected = options.find(entry => entry.id === value) ?? describeResource(kind, value, { locale, lang, itemNames }, iconUrls, release, uploadedIconIds);
  const parsedCount = count === undefined ? undefined : target.allowCountRange ? parseItemRewardCount(count) : Number(count);
  const validCount = count === undefined || (typeof parsedCount === "string" ||
    (typeof parsedCount === "number" && Number.isSafeInteger(parsedCount) && parsedCount >= 1));
  const submit = (id: string) => {
    if (!valid(id) || !validCount) return;
    onCommit(id, parsedCount, target.alternatives && (selection.multiple ? selection.ids.slice(1) : []));
    onClose();
  };
  function renderEntries(entries: ReturnType<typeof groupEntries>) {
    return <div className={`resource-options resource-${kind}`}>
      {entries.slice(0, limit).map(entry => <Fragment key={entry.id}>
        {entry.heading && <h3 className="resource-group-heading">{entry.heading}</h3>}
        <button type="button" data-tour={"pick-" + entry.id} title={display(entry) + "\n" + entry.id}
          aria-label={display(entry) + " · " + entry.id} aria-pressed={selection.ids.includes(entry.id)}
          disabled={selection.multiple && selection.ids.length >= selectionLimit && !selection.ids.includes(entry.id)}
          onClick={() => { setManual(""); selection.pick(entry.id); }}>
          <ResourceArt icon={entry.icon} entityId={entry.id} label={display(entry)} source={artSource(release, entry.icon)} />
          {kind !== "item" && <span><MiddleText>{display(entry)}</MiddleText>{kind === "biome" && <small>{entry.id}</small>}</span>}
        </button>
      </Fragment>)}
    </div>;
  }

  return <Modal title={uiText("ui.chooseResource") + " · " + uiText(resourceLabels[kind])}
    onClose={onClose} onSubmit={() => submit(value)} footer={<>
      {onClear && <button type="button" className="ghost" onClick={() => { onClear(); onClose(); }}>{uiText("ui.clear")}</button>}
      <button data-tour="resource-confirm" className="primary" disabled={!valid(value) || !validCount}>{uiText("ui.confirm")}</button></>}>
    <label className="field">{uiText("ui.searchChineseNamesEnglishNamesOrIDs")}
      <input data-tour="resource-search" autoFocus value={query} onChange={event => { setQuery(event.target.value); setLimit(72); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.key !== "Enter" || !needle) return;
          event.preventDefault();
          const vanilla = kind === "item" && searchable.find(entry => entry.id === "minecraft:" + needle);
          const id = isItemIdentifier(query.trim()) ? query.trim() : vanilla ? vanilla.id : searchable.length === 1 ? searchable[0].id : undefined;
          if (id && valid(id)) {
            if (selection.multiple) selection.pick(id);
            else submit(id);
          }
        }} />
    </label>
    <div className="resource-selected">
      <ResourceArt icon={selected.icon} entityId={selected.id} label={display(selected)} source={artSource(release, selected.icon)} /><div><strong><MiddleText>{display(selected)}</MiddleText></strong><small>{selected.id}</small></div>
      {count !== undefined && <label className="field">{uiText("ui.count")}
        <input data-tour="amount" aria-label={uiText("ui.count")} type={target.allowCountRange ? "text" : "number"} min={1} step={1} required
          title={target.allowCountRange ? uiText("ui.enterAFixedQuantityOrARangeFor") : undefined}
          placeholder={target.allowCountRange ? "3 / 2-6" : undefined}
          value={count} onChange={event => setCount(event.target.value)} />
      </label>}
    </div>
    {(kind === "item" || target.alternatives) && <div className="picker-switches">
      {(target.tame || target.breed) && <label className="modal-check"><input type="checkbox" checked={allEntities}
        onChange={event => setAllEntities(event.target.checked)} />{uiText("ui.showAll")}</label>}
      {kind === "item" && <label className="modal-check"><input type="checkbox" checked={technicalItems}
        onChange={event => setTechnicalItems(event.target.checked)} />{uiText("ui.showTechnicalResources")}</label>}
      {target.alternatives && <label className="modal-check"><input type="checkbox" checked={selection.multiple}
        onChange={event => selection.toggleMultiple(event.target.checked)} />{uiText("ui.multipleSelection")}</label>}
      {kind === "item" && <small className="field-hint basis-full">{uiText("ui.technicalItemHint")}</small>}
      {selection.multiple && <Caption text={uiText("ui.selectedNMax").replace("{n}", String(selection.ids.length)).replace("{max}", String(selectionLimit))} />}
    </div>}
    {((kind === "entity" && options.some(entry => entry.id === value)) || (kind === "item" && importedResources[value])) && <label className="field">
      {uiText(kind === "item" ? "ui.itemPickerVisibility" : "ui.entityPickerVisibility")}
      <MiddleSelect value={entityVisibility[visibilityId] === undefined ? "auto" : entityVisibility[visibilityId] ? "shown" : "hidden"}
        onChange={event => setEntityVisibility(visibilityId, event.target.value === "auto" ? undefined : event.target.value === "shown")}>
        <option value="auto">{uiText("ui.auto")}</option>
        <option value="shown">{uiText("ui.show")}</option>
        <option value="hidden">{uiText("ui.hide")}</option>
      </MiddleSelect>
    </label>}
    {renderEntries(results)}
    {technical.length > 0 && <details onToggle={event => setTechnicalEntitiesOpen(event.currentTarget.open)}>
      <summary>{uiText("ui.technicalEntities")} ({technical.length})</summary>
      {technicalEntitiesOpen && renderEntries(technical)}
    </details>}
    {!results.length && !technical.length && <p>{uiText("ui.noMatchingResources")}</p>}
    {Math.max(results.length, technicalEntitiesOpen ? technical.length : 0) > limit &&
      <button type="button" className="ghost" onClick={() => setLimit(limit + 72)}>{uiText("ui.showMore")}</button>}
    {world && <label className="field">{uiText("ui.world.enter")}
      <input data-tour="world-id" value={manual} onChange={event => setManual(event.target.value)}
        placeholder={kind === "dimension" ? "ms:upper_realm" : "example:forest"} />
    </label>}
  </Modal>;
}

function ItemIdField({ id, field, label, onCommit }: {
  id: string; field: string; label: string; onCommit: (id: string) => void;
}) {
  const [draft, setDraft] = useState(id);
  return <Field field={field} label={label} value={draft} resetOnCommit
    draftError={draft !== id && !isItemIdentifier(draft) ? uiText("ui.enterAValidResourceIdentifier") : undefined}
    onCommit={value => {
    const raw = value.trim();
    const next = raw.includes(":") ? raw : "minecraft:" + raw;
    if (!isItemIdentifier(next)) {
      setDraft(value);
      return;
    }
    setDraft(next);
    if (next !== id) onCommit(next);
  }} />;
}

export function ResourceField({ target, field, advanced, onCommit }: Omit<PickerProps, "onClose"> & { field: string; advanced: boolean }) {
  const [open, setOpen] = useState(false);
  const release = useReleaseArt();
  const { lang, itemNames, iconUrls, uploadedIconIds, locale } = useEditor();
  const { attributes, feedback } = useFieldIssues(field);
  const entry = describeResource(target.kind, target.id, { lang, itemNames, locale }, iconUrls, release, uploadedIconIds);
  const label = uiText(resourceLabels[target.kind]);
  const lookup = useResourceNames(locale);
  const name = lookup(target.kind, entry.id, entry[catalogLocale(locale)]);
  return <div className="field">
    <button type="button" data-tour="entry-resource" className="resource-trigger" {...(!advanced ? attributes : {})} onClick={() => setOpen(true)}>
      <ResourceArt icon={entry.icon} entityId={entry.id} label={name} /><MiddleText>{label + " · " + (name || uiText("ui.choose"))}</MiddleText>
    </button>
    {!advanced ? feedback : target.kind === "item"
      ? <ItemIdField key={target.id} id={target.id} field={field} label={label + " ID"} onCommit={onCommit} />
      : <Field field={field} label={label + " ID"} value={target.id} onCommit={onCommit} />}
    {(target.kind === "dimension" || target.kind === "biome") && !field.startsWith("when.") && <Caption text="ui.world.limits" />}
    {open && <ResourcePicker target={target} onClose={() => setOpen(false)} onCommit={onCommit} />}
  </div>;
}
