import { catalogLocale } from "../../i18n/registry";
import { useState } from "react";
import { anyOfKind, conditionTargets } from "../../schema/anyOf";
import { familiesContaining, itemFamily, type ItemFamily } from "../../skin/itemFamilies";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { useReleaseArt } from "../releaseArt";
import { ResourceArt, ResourcePicker } from "../ResourcePicker";
import { describeResource, targetFamilies, targetRestriction } from "../resourceCatalog";
import { withTargets, type AnyOfCondition } from "../../schema/anyOf";

type Draft = { family?: ItemFamily; members: string[] };

function primaryOf(entry: AnyOfCondition) {
  return entry.type === "collect" || entry.type === "use_item" || entry.type === "enchanted_item" ? entry.itemId ?? ""
    : entry.type === "break_block" || entry.type === "place_block" || entry.type === "nearby_block" || entry.type === "nearby_energy" || entry.type === "active_multiblock" ? entry.blockId ?? "" : entry.entityId ?? "";
}

/** Applies a draft: keeps the current primary id when it is still a member. */
export function applyFamilyDraft(entry: AnyOfCondition, draft: Draft): AnyOfCondition {
  const current = primaryOf(entry);
  const primary = draft.members.includes(current) ? current : draft.members[0] ?? current;
  const kind = anyOfKind(entry);
  return withTargets(entry, primary, draft.members, draft.family && { id: draft.family.id, tag: kind === "item" ? draft.family.tag : undefined });
}

/**
 * "Convert to item family" (FTB's tag filter): choose a built-in family that contains the item,
 * preview its members, then confirm. Entries that are already any-of open on the preview.
 */
export function FamilyDialog({ entry, onCommit, onClose }: { entry: AnyOfCondition; onCommit: (entry: AnyOfCondition) => void; onClose: () => void }) {
  const kind = anyOfKind(entry)!;
  const release = useReleaseArt();
  const site = useEditor(state => state.siteLocale);
  const { lang, itemNames, iconUrls, importedResources, uploadedIconIds, locale } = useEditor();
  const primary = primaryOf(entry);
  const targets = conditionTargets(entry);
  const current = "group" in entry ? itemFamily(entry.group) : undefined;
  const [draft, setDraft] = useState<Draft | undefined>(() => targets.length > 1 ? { family: current, members: targets } : undefined);
  const [adding, setAdding] = useState(false);
  const pickerKind = kind === "entity" ? "entity" : "item";
  const families = kind === "entity" ? [] : targetFamilies(entry.type, familiesContaining(primary, kind), importedResources, release);
  const describe = (id: string) => describeResource(pickerKind, id, { lang, itemNames, locale }, iconUrls, release, uploadedIconIds);
  const self = describe(primary);
  if (!draft) {
    return <Modal title={uiText("ui.convertToItemFamily2")} onClose={onClose} onSubmit={() => {}} footer={null}>
      <div className="family-choices">
        {families.map(family => <button key={family.id} type="button" onClick={() => setDraft({ family, members: [...family.members] })}>
          <ResourceArt icon={describe(family.members[0]).icon} label={family.name[site] ?? family.name[catalogLocale(locale)]} />
          <span>{family.name[site] ?? family.name[catalogLocale(locale)]}</span>
          <small>{uiText("ui.nKinds").replace("{n}", String(family.members.length))}{family.tag && kind === "item" ? ` · #${family.tag}` : ""}</small>
        </button>)}
        {!families.length && <p>{uiText("ui.nameIsNotInAnyBuiltInFamily").replace("{name}", self[catalogLocale(locale)] || primary)}</p>}
        <button type="button" className="ghost" onClick={() => setDraft({ members: targets })}>{uiText("ui.customAlternatives2")}</button>
      </div>
    </Modal>;
  }
  const title = draft.family ? draft.family.name[site] ?? draft.family.name[catalogLocale(locale)] : uiText("ui.customAlternatives");
  const remove = (id: string) => setDraft({ members: draft.members.filter(member => member !== id) });
  return <Modal title={uiText("ui.validItemsForName").replace("{name}", title)} onClose={onClose}
    onSubmit={() => { onCommit(applyFamilyDraft(entry, draft)); onClose(); }}
    footer={<>
      <button type="button" className="ghost" onClick={() => setDraft(undefined)}>{uiText("ui.back")}</button>
      <button className="primary" disabled={draft.members.length < 1}>{uiText("ui.ok")}</button>
    </>}>
    <div className="family-preview" role="list">
      {draft.members.map(id => {
        const resource = describe(id);
        const name = resource[catalogLocale(locale)] || id;
        return <span key={id} role="listitem" className="family-member" title={`${name}\n${id}`}>
          <ResourceArt icon={resource.icon} entityId={pickerKind === "entity" ? id : undefined} label={name} />
          {draft.members.length > 1 && <button type="button" aria-label={`${uiText("ui.remove")} ${name}`} onClick={() => remove(id)}>×</button>}
        </span>;
      })}
      <button type="button" className="family-add" aria-label={uiText("ui.addAlternative")} onClick={() => setAdding(true)}>+</button>
    </div>
    {draft.family?.tag && kind === "item" && <small className="hint">{uiText("ui.inGameItemsWithThisTagAlsoCount")}{draft.family.tag}</small>}
    {draft.family && <small className="hint">{uiText("ui.addingOrRemovingMembersTurnsThisIntoCustom")}</small>}
    {adding && <ResourcePicker target={{ ...targetRestriction(entry.type), kind: pickerKind, id: primary }} onClose={() => setAdding(false)} onCommit={id => {
      setAdding(false);
      if (id && !draft.members.includes(id)) setDraft({ members: [...draft.members, id] });
    }} />}
  </Modal>;
}
