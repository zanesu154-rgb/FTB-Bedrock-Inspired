import { useState, type PointerEvent } from "react";
import type { SiteLocale } from "../../i18n/registry";
import type { LangPack } from "../../schema/lang";
import { parseItemRewardCount, type LeafReward } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";
import { ResourceField } from "../ResourcePicker";
import { IconField } from "./Appearance";
import { Field, projectField } from "./Field";
import { useEditor } from "../../store/editorStore";
import { leafRewardSummary } from "./summaries";

type Bundle = Extract<LeafReward, { type: "bundle" }>;
type Item = Bundle["items"][number];

export function ItemRewardFields({ item, field, advanced, onChange }: {
  item: Item; field: string; advanced: boolean; onChange: (item: Item) => void;
}) {
  return <>
    <ResourceField advanced={advanced} target={{ kind: "item", id: item.itemId, count: item.count, allowCountRange: true }}
      field={`${field}.itemId`} onCommit={(id, count) => onChange({ itemId: id, count: count ?? item.count })} />
    <Field field={`${field}.count`} label={uiText("ui.count")} value={String(item.count)}
      hint={uiText("ui.enterAFixedQuantityOrARangeFor")}
      validate={value => parseItemRewardCount(value) === undefined ? uiText("ui.enterAFixedQuantityOrARangeFor") : undefined}
      onCommit={value => onChange({ itemId: item.itemId, count: parseItemRewardCount(value)! })} />
  </>;
}

export function BundleFields({ entry, fieldPrefix, advanced, locale, lang, setLang, onChange }: {
  entry: Bundle; fieldPrefix: string; advanced: boolean; locale: SiteLocale; lang: LangPack;
  setLang: (locale: SiteLocale, key: string, value: string | undefined) => void;
  onChange: (entry: Bundle) => void;
}) {
  const [over, setOver] = useState<number>();
  const { items } = entry;
  const update = (next: Item[]) => onChange({ ...entry, items: next });
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= items.length) return;
    const next = items.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    update(next);
  };
  function destination(event: PointerEvent<HTMLButtonElement>) {
    const row = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-bundle-row]");
    if (row && row.parentElement === event.currentTarget.closest(".bundle-fields")) {
      return Number(row.getAttribute("data-bundle-row"));
    }
  }
  const siteLocale = useEditor(state => state.siteLocale);
  const icon = (id: string) => onChange({ ...entry, icon: id.trim() || undefined });
  return <div className="bundle-fields">
    <p className="entry-summary">{leafRewardSummary(entry, { locale: siteLocale, projectLocale: locale, lang })}</p>
    <Field field={`${fieldPrefix}.textKey`} label={uiText("ui.name")} labelExtra="*"
      {...projectField(lang, locale, entry.textKey)}
      onCommit={value => setLang(locale, entry.textKey, value.trim() || undefined)} />
    <IconField field={`${fieldPrefix}.icon`} value={entry.icon || items[0]?.itemId || ""} onCommit={icon} />
    <button type="button" className="ghost" disabled={!entry.icon} onClick={() => icon("")}>{uiText("ui.bundle.first")}</button>
    {items.map((item, index) => <div key={index} data-bundle-row={index} data-drag-over={over === index || undefined}>
      <div className="bundle-actions">
        <button type="button" className="ghost bundle-grip" aria-label={uiText("ui.bundle.drag")} title={uiText("ui.bundle.drag")}
          onPointerDown={event => {
            if (event.button === 0 && event.isPrimary) event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={event => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) setOver(destination(event));
          }}
          onLostPointerCapture={() => setOver(undefined)}
          onPointerUp={event => {
            if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
            move(index, destination(event) ?? index);
          }}>☰ {index + 1}</button>
        <button type="button" className="ghost" aria-label={uiText("ui.moveUp")} disabled={!index} onClick={() => move(index, index - 1)}>↑</button>
        <button type="button" className="ghost" aria-label={uiText("ui.moveDown")} disabled={index === items.length - 1} onClick={() => move(index, index + 1)}>↓</button>
        <button type="button" className="danger" disabled={items.length <= 2} onClick={() => update(items.filter((_, i) => i !== index))}>{uiText("ui.delete")}</button>
      </div>
      <ItemRewardFields item={item} field={`${fieldPrefix}.items.${index}`} advanced={advanced}
        onChange={next => update(items.map((old, i) => i === index ? next : old))} />
    </div>)}
    {items.length < 8 && <button type="button" className="ghost" onClick={() => update([...items, { itemId: "", count: 1 }])}>+ {uiText("ui.bundle.add")}</button>}
  </div>;
}
