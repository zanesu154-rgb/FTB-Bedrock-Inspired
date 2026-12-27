import { useState } from "react";
import { contentId, contentTitle, knownContents, packContents, type StoredResource } from "../../schema/energy";
import { contentName } from "../../export/detailUi";
import { message } from "../../i18n/messages";
import { useEditor } from "../../store/editorStore";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";

/** Picks a liquid or gas by name. One that is not in the list can be typed (docs/spec/liquid-gas-condition.md). */
export function ContentDialog({ resource, value, onSave, onClose }: {
  resource: StoredResource; value?: string; onSave: (content: string | undefined) => void; onClose: () => void;
}) {
  const { siteLocale, importedResources } = useEditor();
  const [query, setQuery] = useState("");
  const names = [...new Set([...knownContents[resource], ...packContents(resource, importedResources), ...(value ? [value] : [])])]
    .map(id => ({ id, name: contentName(resource, id, siteLocale) }));
  const wanted = query.trim().toLowerCase();
  const typed = contentId(query, resource);
  // English names are what players see in the game, so they are found in every language.
  const shown = names.filter(({ id, name }) => !wanted || name.toLowerCase().includes(wanted) || contentTitle(id).toLowerCase().includes(wanted) || typed && id.includes(typed));
  const own = typed && !names.some(({ id, name }) => id === typed || name.toLowerCase() === wanted) ? typed : undefined;
  const pick = (content: string | undefined) => { onSave(content); onClose(); };
  const option = (id: string | undefined, name: string, note?: string) => <button key={id ?? ""} type="button" data-content={id ?? "any"} aria-pressed={value === id} onClick={() => pick(id)}>
    <span>{name}</span>{note && note !== name && <small>{note}</small>}</button>;
  return <Modal title={uiText(`ui.storage.pick.${resource}`)} onClose={onClose} onSubmit={() => {
    const only = own ?? (wanted && shown.length === 1 ? shown[0].id : undefined);
    if (only) pick(only);
  }} footer={null}>
    <div className="content-choices">
      <input type="search" data-content-search value={query} maxLength={64} placeholder={uiText("ui.storage.search")} aria-label={uiText("ui.storage.search")} onChange={event => setQuery(event.target.value)} />
      <div>
        {!wanted && option(undefined, uiText(`ui.storage.any.${resource}`))}
        {shown.map(({ id, name }) => option(id, name, contentName(resource, id, "en_US")))}
        {own && option(own, message(siteLocale, "ui.storage.use", { name: contentTitle(own) }))}
      </div>
      {!shown.length && !own && <p>{uiText("ui.storage.english")}</p>}
    </div>
  </Modal>;
}
