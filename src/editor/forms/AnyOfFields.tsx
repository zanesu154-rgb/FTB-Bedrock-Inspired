import { useState } from "react";
import { anyOfKind, conditionTargets } from "../../schema/anyOf";
import type { Condition } from "../../schema/quest";
import { familiesFor, itemFamily } from "../../skin/itemFamilies";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { useReleaseArt } from "../releaseArt";
import { ResourceArt, ResourcePicker } from "../ResourcePicker";
import { describeResource } from "../resourceCatalog";
import { useFieldIssues } from "./FieldIssues";

export type AnyOfCondition = Extract<Condition, { type: "collect" | "use_item" | "break_block" | "place_block" | "kill" | "interact_entity" }>;

const MAX_ALTERNATIVES = 32;

function primaryOf(entry: AnyOfCondition): string {
  return entry.type === "collect" || entry.type === "use_item" ? entry.itemId
    : entry.type === "break_block" || entry.type === "place_block" ? entry.blockId
    : entry.entityId ?? "";
}

/** Rewrites the primary id and the alternatives; clears group / tag unless given. */
export function withTargets(entry: AnyOfCondition, primary: string, alternatives: string[], group?: { id: string; tag?: string }): AnyOfCondition {
  const alts = [...new Set(alternatives.filter(id => id && id !== primary))].slice(0, MAX_ALTERNATIVES);
  const list = alts.length ? alts : undefined;
  if (entry.type === "collect" || entry.type === "use_item") {
    const { itemIds: _ids, itemTag: _tag, group: _group, ...rest } = entry;
    return { ...rest, itemId: primary, ...(list ? { itemIds: list } : {}), ...(group?.tag ? { itemTag: group.tag } : {}), ...(group ? { group: group.id } : {}) };
  }
  if (entry.type === "break_block" || entry.type === "place_block") {
    const { blockIds: _ids, group: _group, ...rest } = entry;
    return { ...rest, blockId: primary, ...(list ? { blockIds: list } : {}), ...(group ? { group: group.id } : {}) };
  }
  const { entityIds: _ids, ...rest } = entry;
  return { ...rest, entityId: primary, ...(list ? { entityIds: list } : {}) } as AnyOfCondition;
}

export function supportsAnyOf(entry: Condition): entry is AnyOfCondition {
  if (entry.type === "kill") return entry.family === undefined;
  return anyOfKind(entry) !== undefined;
}

export function AnyOfFields({ entry, field, onChange }: { entry: AnyOfCondition; field: string; onChange: (entry: AnyOfCondition) => void }) {
  const [adding, setAdding] = useState(false);
  const release = useReleaseArt();
  const { lang, itemNames, iconUrls, uploadedIconIds, editLocale: locale } = useEditor();
  const { feedback } = useFieldIssues(field);
  const kind = anyOfKind(entry)!;
  const pickerKind = kind === "entity" ? "entity" : "item";
  const primary = primaryOf(entry);
  const alternatives = conditionTargets(entry).slice(1);
  const group = "group" in entry ? itemFamily(entry.group) : undefined;
  const families = kind === "entity" ? [] : familiesFor(kind);
  const describe = (id: string) => describeResource(pickerKind, id, { lang, itemNames, locale }, iconUrls, release, uploadedIconIds);
  const chooseFamily = (id: string) => {
    const family = itemFamily(id);
    if (!family) {
      onChange(withTargets(entry, primary, []));
      return;
    }
    const head = family.members.includes(primary) ? primary : family.members[0];
    onChange(withTargets(entry, head, [...family.members], { id: family.id, tag: kind === "item" ? family.tag : undefined }));
  };
  return <div className="field any-of-fields">
    {families.length > 0 && <label className="field">{uiText("同源家族")}
      <select value={group?.id ?? ""} onChange={event => chooseFamily(event.target.value)}>
        <option value="">{alternatives.length ? uiText("自定义备选") : uiText("不使用")}</option>
        {families.map(family => <option key={family.id} value={family.id}>{family.name[locale]}</option>)}
      </select>
    </label>}
    <span>{uiText("备选目标（任意一种都计入同一进度）")}</span>
    <div className="any-of-chips">
      {alternatives.map(id => {
        const resource = describe(id);
        return <span key={id} className="any-of-chip" title={id}>
          <ResourceArt icon={resource.icon} entityId={pickerKind === "entity" ? resource.id : undefined} label={resource[locale]} />
          <span>{resource[locale] || id}</span>
          <button type="button" className="ghost" aria-label={uiText("移除")}
            onClick={() => onChange(withTargets(entry, primary, alternatives.filter(other => other !== id)))}>×</button>
        </span>;
      })}
      {alternatives.length < MAX_ALTERNATIVES &&
        <button type="button" className="ghost" onClick={() => setAdding(true)}>+ {uiText("添加备选")}</button>}
    </div>
    {group?.tag && kind === "item" && <small className="hint">{uiText("游戏内同时按物品标签匹配：")}{group.tag}</small>}
    {feedback}
    {adding && <ResourcePicker target={{ kind: pickerKind, id: primary }} onClose={() => setAdding(false)}
      onCommit={id => {
        setAdding(false);
        if (id && id !== primary && !alternatives.includes(id)) onChange(withTargets(entry, primary, [...alternatives, id]));
      }} />}
  </div>;
}
