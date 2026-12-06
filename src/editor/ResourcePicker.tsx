import { artSource, useReleaseArt, type ArtSource } from "./releaseArt";
import { Fragment, useMemo, useState } from "react";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { importedResourceKey, isItemIdentifier } from "./mainPack";
import { describeResource, resourceIds, resourceLabels, type ResourceTarget } from "./resourceCatalog";
import { useFieldIssues } from "./forms/FieldIssues";
import { Field } from "./forms/Field";

const sourceLabel = {
  "official-render": "官方贴图立体渲染", "official-flat": "官方平面贴图", "spawn-egg": "刷怪蛋贴图",
} as const;

export function ResourceArt({ icon, label, source }: { icon?: string | null; label: string; source?: ArtSource }) {
  const [failed, setFailed] = useState<string>();
  return <span className="resource-art" aria-hidden="true">{icon && icon !== failed
    ? <img src={icon} alt="" loading="lazy" onError={() => setFailed(icon)} />
    : (label.split(":").at(-1) || "?").slice(0, 1).toUpperCase()}
    {source && source !== "release" && icon !== failed && <small className="art-source-marker" title={uiText(sourceLabel[source])}>·</small>}
  </span>;
}

type PickerProps = { target: ResourceTarget; onClose: () => void; onCommit: (id: string, count?: number) => void };

export function ResourcePicker({ target, onClose, onCommit }: PickerProps) {
  const { kind } = target;
  const release = useReleaseArt();
  const { itemNames, lang, iconUrls, uploadedIconIds, importedResources, siteLocale: locale } = useEditor();
  const [query, setQuery] = useState("");
  const [value, setValue] = useState(target.id);
  const [count, setCount] = useState(target.count);
  const [limit, setLimit] = useState(72);
  const options = useMemo(() => {
    const context = { locale, lang, itemNames };
    return resourceIds(kind, context, iconUrls, release).map(id => describeResource(kind, id, context, iconUrls, release, uploadedIconIds));
  }, [kind, lang, itemNames, iconUrls, uploadedIconIds, locale, release, uploadedIconIds]);
  const needle = query.trim().toLowerCase();
  const matches = options.filter(entry => [entry.id, entry.en_US, entry.zh_CN].some(text => text.toLowerCase().replaceAll("_", " ").includes(needle.replaceAll("_", " "))));
  const groups = new Map<string, typeof matches>();
  for (const entry of matches) {
    const group = importedResources[importedResourceKey(entry.id, kind === "entity")]?.packs[0]?.name ?? "";
    const row = groups.get(group) ?? [];
    row.push(entry);
    groups.set(group, row);
  }
  const results = [...groups].sort(([a], [b]) => Number(!a) - Number(!b) || a.localeCompare(b, locale)).flatMap(([group, entries]) =>
    entries.map((entry, index) => ({ ...entry, heading: index === 0 && groups.size > 1 ? group || uiText("原版和编辑器资源") : group && index === 0 ? group : undefined })));
  const selected = options.find(entry => entry.id === value) ?? describeResource(kind, value, { locale, lang, itemNames }, iconUrls, release, uploadedIconIds);
  const valid = isItemIdentifier;
  const submit = (id: string) => {
    if (!valid(id) || (count !== undefined && (!Number.isSafeInteger(count) || count < 1))) return;
    onCommit(id, count);
    onClose();
  };
  return <Modal title={uiText("选择资源") + " · " + uiText(resourceLabels[kind])}
    onClose={onClose} onSubmit={() => submit(value)} footer={<button className="primary" disabled={!valid(value)}>{uiText("确认")}</button>}>
    <label className="field">{uiText("搜索中文名、英文名或 ID")}
      <input autoFocus value={query} onChange={event => { setQuery(event.target.value); setLimit(72); }}
        onKeyDown={event => {
          if (event.key !== "Enter" || !needle) return;
          event.preventDefault();
          if (isItemIdentifier(query.trim())) submit(query.trim());
          else if (results.length === 1) submit(results[0].id);
        }} />
    </label>
    <div className="resource-selected">
      <ResourceArt icon={selected.icon} label={selected[locale]} source={artSource(release, selected.icon)} /><div><strong>{selected[locale]}</strong><small>{selected.id}</small></div>
      {count !== undefined && <label className="field">{uiText("数量")}
        <input type="number" min={1} step={1} required value={count || ""} onChange={event => setCount(Number(event.target.value))} />
      </label>}
    </div>
    <div className={`resource-options resource-${kind}`}>
      {results.slice(0, limit).map(entry => <Fragment key={entry.id}>
        {entry.heading && <h3 className="resource-group-heading">{entry.heading}</h3>}
        <button type="button" title={entry[locale] + "\n" + entry.id}
        aria-label={entry[locale] + " · " + entry.id} aria-pressed={entry.id === value} onClick={() => setValue(entry.id)}>
        <ResourceArt icon={entry.icon} label={entry[locale]} source={artSource(release, entry.icon)} />
        {kind !== "item" && <span>{entry[locale]}{kind === "biome" && <small>{entry.id}</small>}</span>}
      </button></Fragment>)}
    </div>
    {!results.length && <p>{uiText("没有匹配的资源")}</p>}
    {results.length > limit && <button type="button" className="ghost" onClick={() => setLimit(limit + 72)}>{uiText("显示更多")}</button>}
  </Modal>;
}

export function ResourceField({ target, field, advanced, onCommit }: Omit<PickerProps, "onClose"> & { field: string; advanced: boolean }) {
  const [open, setOpen] = useState(false);
  const release = useReleaseArt();
  const { lang, itemNames, iconUrls, uploadedIconIds, editLocale: locale } = useEditor();
  const { attributes, feedback } = useFieldIssues(field);
  const entry = describeResource(target.kind, target.id, { lang, itemNames, locale }, iconUrls, release, uploadedIconIds);
  const label = uiText(resourceLabels[target.kind]);
  return <div className="field">
    <button type="button" className="resource-trigger" {...(!advanced ? attributes : {})} onClick={() => setOpen(true)}>
      <ResourceArt icon={entry.icon} label={entry[locale]} /><span>{label} · {entry[locale] || uiText("选择…")}</span>
    </button>
    {advanced ? <Field commitOnEnter field={field} label={label + " ID"} value={target.id} onCommit={onCommit} /> : feedback}
    {open && <ResourcePicker target={target} onClose={() => setOpen(false)} onCommit={onCommit} />}
  </div>;
}
