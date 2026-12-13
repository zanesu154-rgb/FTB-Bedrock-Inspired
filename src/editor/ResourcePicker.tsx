import { useAnimatedEntityIcon } from "./entityArtMotion";
import { artSource, useReleaseArt, type ArtSource } from "./releaseArt";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { importedResourceKey, isItemIdentifier } from "./mainPack";
import { allowedTarget, describeResource, resourceIds, resourceLabels, technicalResource, type ResourceTarget } from "./resourceCatalog";
import { useFieldIssues } from "./forms/FieldIssues";
import { Caption, Field } from "./forms/Field";
import { parseItemRewardCount } from "../schema/quest";
import { MAX_ALTERNATIVES } from "../schema/anyOf";
import { usePickerSelection } from "./pickerSelection";

const sourceLabel = {
  "official-render": "官方贴图立体渲染", "official-flat": "官方平面贴图", "spawn-egg": "刷怪蛋贴图",
} as const;

export function ResourceArt({ icon, label, source, entityId, fallback }: { icon?: string | null; label: string; source?: ArtSource; entityId?: string; fallback?: ReactNode }) {
  const frame = useAnimatedEntityIcon(icon, entityId);
  const [failed, setFailed] = useState<string>();
  return <span className="resource-art" aria-hidden="true">{frame && frame !== failed
    ? <img src={frame} alt="" loading="lazy" onError={() => setFailed(frame)} />
    : fallback ?? (label.split(":").at(-1) || "?").slice(0, 1).toUpperCase()}
    {source && source !== "release" && frame !== failed && <small className="art-source-marker" title={uiText(sourceLabel[source])}>·</small>}
  </span>;
}

type PickerProps = { target: ResourceTarget; onClose: () => void; onCommit: (id: string, count?: number | string, alternatives?: string[]) => void };

export function ResourcePicker({ target, onClose, onCommit }: PickerProps) {
  const { kind } = target;
  const release = useReleaseArt();
  const { itemNames, lang, iconUrls, uploadedIconIds, importedResources, entityVisibility, setEntityVisibility, locale } = useEditor();
  const [query, setQuery] = useState("");
  const selectionLimit = target.selectionLimit ?? MAX_ALTERNATIVES + 1;
  const { restriction } = target;
  const valid = (id: string) => isItemIdentifier(id) && allowedTarget(restriction, id, importedResources, release);
  const selection = usePickerSelection(valid(target.id) ? target.id : "", (target.alternatives ?? []).filter(valid), selectionLimit);
  const value = selection.ids[0] ?? "";
  const [count, setCount] = useState(target.count === undefined ? undefined : String(target.count));
  const [limit, setLimit] = useState(72);
  const [technicalItems, setTechnicalItems] = useState(false);
  const [technicalEntitiesOpen, setTechnicalEntitiesOpen] = useState(false);
  const options = useMemo(() => {
    const context = { locale, lang, itemNames };
    return resourceIds(kind, context, iconUrls, release)
      .filter(id => allowedTarget(restriction, id, importedResources, release))
      .map(id => describeResource(kind, id, context, iconUrls, release, uploadedIconIds));
  }, [kind, lang, itemNames, iconUrls, uploadedIconIds, locale, release, restriction, importedResources]);
  const needle = query.trim().toLowerCase();
  const matches = options.filter(entry => [entry.id, entry.en_US, entry.zh_CN].some(text => text.toLowerCase().replaceAll("_", " ").includes(needle.replaceAll("_", " "))));
  const isTechnical = (id: string) => technicalResource(kind, id, importedResources, entityVisibility, release);
  function groupEntries(entries: typeof matches) {
    const groups = new Map<string, typeof matches>();
    for (const entry of entries) {
      const group = importedResources[importedResourceKey(entry.id, kind === "entity")]?.packs[0]?.name ?? "";
      const row = groups.get(group) ?? [];
      row.push(entry);
      groups.set(group, row);
    }
    return [...groups].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b, locale.replace("_", "-"))).flatMap(([group, rows]) =>
      rows.map((entry, index) => ({ ...entry, heading: index === 0 ? group || (groups.size > 1 ? uiText("原版和编辑器资源") : "") : "" })));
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
        <button type="button" data-tour={"pick-" + entry.id} title={entry[locale] + "\n" + entry.id}
          aria-label={entry[locale] + " · " + entry.id} aria-pressed={selection.ids.includes(entry.id)}
          disabled={selection.multiple && selection.ids.length >= selectionLimit && !selection.ids.includes(entry.id)}
          onClick={() => selection.pick(entry.id)}>
          <ResourceArt icon={entry.icon} entityId={entry.id} label={entry[locale]} source={artSource(release, entry.icon)} />
          {kind !== "item" && <span>{entry[locale]}{kind === "biome" && <small>{entry.id}</small>}</span>}
        </button>
      </Fragment>)}
    </div>;
  }

  return <Modal title={uiText("选择资源") + " · " + uiText(resourceLabels[kind])}
    onClose={onClose} onSubmit={() => submit(value)} footer={<button data-tour="resource-confirm" className="primary" disabled={!valid(value) || !validCount}>{uiText("确认")}</button>}>
    <label className="field">{uiText("搜索中文名、英文名或 ID")}
      <input data-tour="resource-search" autoFocus value={query} onChange={event => { setQuery(event.target.value); setLimit(72); }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.key !== "Enter" || !needle) return;
          event.preventDefault();
          const id = isItemIdentifier(query.trim()) ? query.trim() : searchable.length === 1 ? searchable[0].id : undefined;
          if (id && valid(id)) {
            if (selection.multiple) selection.pick(id);
            else submit(id);
          }
        }} />
    </label>
    <div className="resource-selected">
      <ResourceArt icon={selected.icon} entityId={selected.id} label={selected[locale]} source={artSource(release, selected.icon)} /><div><strong>{selected[locale]}</strong><small>{selected.id}</small></div>
      {count !== undefined && <label className="field">{uiText("数量")}
        <input data-tour="amount" aria-label={uiText("数量")} type={target.allowCountRange ? "text" : "number"} min={1} step={1} required
          title={target.allowCountRange ? uiText("输入固定数量或区间，例如 3 或 2-6。") : undefined}
          placeholder={target.allowCountRange ? "3 / 2-6" : undefined}
          value={count} onChange={event => setCount(event.target.value)} />
      </label>}
    </div>
    {(kind === "item" || target.alternatives) && <div className="picker-switches">
      {kind === "item" && <label className="modal-check"><input type="checkbox" checked={technicalItems}
        onChange={event => setTechnicalItems(event.target.checked)} />{uiText("显示技术项")}</label>}
      {target.alternatives && <label className="modal-check"><input type="checkbox" checked={selection.multiple}
        onChange={event => selection.toggleMultiple(event.target.checked)} />{uiText("多选")}</label>}
      {selection.multiple && <Caption text={uiText("已选 {n} / {max}").replace("{n}", String(selection.ids.length)).replace("{max}", String(selectionLimit))} />}
    </div>}
    {kind === "entity" && options.some(entry => entry.id === value) && <label className="field">
      {uiText("实体在选择器中的显示")}
      <select value={entityVisibility[value] === undefined ? "auto" : entityVisibility[value] ? "shown" : "hidden"}
        onChange={event => setEntityVisibility(value, event.target.value === "auto" ? undefined : event.target.value === "shown")}>
        <option value="auto">{uiText("自动")}</option>
        <option value="shown">{uiText("显示")}</option>
        <option value="hidden">{uiText("隐藏")}</option>
      </select>
    </label>}
    {renderEntries(results)}
    {technical.length > 0 && <details onToggle={event => setTechnicalEntitiesOpen(event.currentTarget.open)}>
      <summary>{uiText("技术实体")} ({technical.length})</summary>
      {technicalEntitiesOpen && renderEntries(technical)}
    </details>}
    {!results.length && !technical.length && <p>{uiText("没有匹配的资源")}</p>}
    {Math.max(results.length, technicalEntitiesOpen ? technical.length : 0) > limit &&
      <button type="button" className="ghost" onClick={() => setLimit(limit + 72)}>{uiText("显示更多")}</button>}
  </Modal>;
}

export function ResourceField({ target, field, advanced, onCommit }: Omit<PickerProps, "onClose"> & { field: string; advanced: boolean }) {
  const [open, setOpen] = useState(false);
  const release = useReleaseArt();
  const { lang, itemNames, iconUrls, uploadedIconIds, locale } = useEditor();
  const { attributes, feedback } = useFieldIssues(field);
  const entry = describeResource(target.kind, target.id, { lang, itemNames, locale }, iconUrls, release, uploadedIconIds);
  const label = uiText(resourceLabels[target.kind]);
  return <div className="field">
    <button type="button" data-tour="entry-resource" className="resource-trigger" {...(!advanced ? attributes : {})} onClick={() => setOpen(true)}>
      <ResourceArt icon={entry.icon} entityId={entry.id} label={entry[locale]} /><span>{label} · {entry[locale] || uiText("选择…")}</span>
    </button>
    {advanced ? <Field field={field} label={label + " ID"} value={target.id} onCommit={onCommit} /> : feedback}
    {open && <ResourcePicker target={target} onClose={() => setOpen(false)} onCommit={onCommit} />}
  </div>;
}
