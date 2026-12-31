import { MiddleSelect } from "../../ui/MiddleSelect";
import { catalogLocale } from "../../i18n/registry";
import { useState } from "react";
import { anyOfKind, conditionTargets, MAX_ALTERNATIVES, withTargets, type AnyOfCondition } from "../../schema/anyOf";
import { familiesFor, itemFamily } from "../../skin/itemFamilies";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { useReleaseArt } from "../releaseArt";
import { ResourceArt, ResourcePicker } from "../ResourcePicker";
import { describeResource, targetFamilies, targetRestriction } from "../resourceCatalog";
import { useFieldIssues } from "./FieldIssues";

function primaryOf(entry: AnyOfCondition): string {
  return entry.type === "collect" || entry.type === "use_item" || entry.type === "enchanted_item" ? entry.itemId ?? ""
    : entry.type === "break_block" || entry.type === "place_block" || entry.type === "nearby_block" || entry.type === "nearby_energy" || entry.type === "active_multiblock" ? entry.blockId ?? ""
    : entry.entityId ?? "";
}

export function AnyOfFields({ entry, field, onChange }: { entry: AnyOfCondition; field: string; onChange: (entry: AnyOfCondition) => void }) {
  const [adding, setAdding] = useState(false);
  const release = useReleaseArt();
  const { lang, itemNames, iconUrls, importedResources, uploadedIconIds, locale, siteLocale } = useEditor();
  const { feedback } = useFieldIssues(field);
  const kind = anyOfKind(entry)!;
  const pickerKind = kind === "entity" ? "entity" : "item";
  const primary = primaryOf(entry);
  const max = entry.type === "tame" || entry.type === "breed" || entry.type === "nearby_energy" || entry.type === "active_multiblock" ? 7 : MAX_ALTERNATIVES;
  const alternatives = conditionTargets(entry).slice(1);
  const group = "group" in entry ? itemFamily(entry.group) : undefined;
  const families = kind === "entity" ? [] : targetFamilies(entry.type, familiesFor(kind), importedResources, release);
  const describe = (id: string) => describeResource(pickerKind, id, { lang, itemNames, locale }, iconUrls, release, uploadedIconIds);
  const chooseFamily = (id: string) => {
    const family = families.find(candidate => candidate.id === id);
    if (!family) {
      onChange(withTargets(entry, primary, []));
      return;
    }
    const head = family.members.includes(primary) ? primary : family.members[0];
    onChange(withTargets(entry, head, [...family.members], { id: family.id, tag: kind === "item" ? family.tag : undefined }));
  };
  return <div className="field any-of-fields">
    {families.length > 0 && <label className="field">{uiText("ui.itemFamily")}
      <MiddleSelect value={group?.id ?? ""} onChange={event => chooseFamily(event.target.value)}>
        <option value="">{alternatives.length ? uiText("ui.customAlternatives") : uiText("ui.none2")}</option>
        {families.map(family => <option key={family.id} value={family.id}>{family.name[siteLocale] ?? family.name[catalogLocale(locale)]}</option>)}
      </MiddleSelect>
    </label>}
    <span>{uiText("ui.alternativesAnyOfThemCountsTowardTheSame")}</span>
    <div className="any-of-chips">
      {alternatives.map(id => {
        const resource = describe(id);
        return <span key={id} className="any-of-chip" title={id}>
          <ResourceArt icon={resource.icon} entityId={pickerKind === "entity" ? resource.id : undefined} label={resource[catalogLocale(locale)]} />
          <span>{resource[catalogLocale(locale)] || id}</span>
          <button type="button" className="ghost" aria-label={uiText("ui.remove")}
            onClick={() => onChange(withTargets(entry, primary, alternatives.filter(other => other !== id)))}>×</button>
        </span>;
      })}
      {alternatives.length < max &&
        <button type="button" className="ghost" onClick={() => setAdding(true)}>+ {uiText("ui.addAlternative")}</button>}
    </div>
    {group?.tag && kind === "item" && <small className="hint">{uiText("ui.inGameItemsWithThisTagAlsoCount")}{group.tag}</small>}
    {feedback}
    {adding && <ResourcePicker target={{ ...targetRestriction(entry.type), kind: pickerKind, id: primary, alternatives: [], selectionLimit: max - alternatives.length }}
      onClose={() => setAdding(false)} onCommit={(id, _count, selected = []) => {
        const added = [id, ...selected].filter(other => other !== primary && !alternatives.includes(other));
        if (added.length) onChange(withTargets(entry, primary, [...alternatives, ...added]));
      }} />}
  </div>;
}
