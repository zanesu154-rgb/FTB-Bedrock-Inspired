import { useState } from "react";
import { message } from "../../i18n/messages";
import { ENCHANTS, enchantFits, enchantGroups, enchantIds, enchantKey, enchantLevel, enchantTargets, MAX_ENCHANTS, type EnchantTarget } from "../../schema/enchant";
import type { Condition } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { MiddleSelect } from "../../ui/MiddleSelect";
import { Modal } from "../../ui/Modal";
import { uiText } from "../../ui/siteLanguage";
import { useFieldIssues } from "./FieldIssues";

type Entry = Extract<Condition, { type: "enchanted_item" }>;
type Props = { entry: Entry; onChange: (entry: Entry) => void };

const NUMERALS = 10;
const roman = (level: number) => level <= NUMERALS ? enchantLevel({ id: "", level }) : String(level);

/** Which gear counts: a kind of it, or items the author chooses. */
export function EnchantedItemFields({ entry, onChange }: Props) {
  return <label className="field">{uiText("ui.enchanted.item")}
    <MiddleSelect data-enchant-target value={entry.itemId === undefined ? entry.target : "item"} onChange={event => {
      const { itemId: _id, itemIds: _ids, itemTag: _tag, group: _group, ...rest } = entry;
      const kind = event.target.value;
      onChange(kind === "item" ? { ...rest, target: "any", itemId: "minecraft:diamond_sword" } : { ...rest, target: kind as EnchantTarget });
    }}>
      {enchantTargets.map(kind => <option key={kind} value={kind}>{uiText("ui.enchanted." + kind)}</option>)}
      <option value="item">{uiText("ui.enchanted.specific")}</option>
    </MiddleSelect>
  </label>;
}

export function EnchantmentFields({ entry, field, onChange }: Props & { field: string }) {
  const [adding, setAdding] = useState(false);
  const { feedback } = useFieldIssues(field);
  const { enchantments } = entry;
  const save = (next: Entry["enchantments"]) => {
    const { match, ...rest } = entry;
    onChange({ ...rest, enchantments: next, ...(match && next.length > 1 ? { match } : {}) });
  };
  return <div className="field enchant-fields"><span>{uiText("ui.enchanted.enchantments")}</span>
    {enchantments.map(need => {
      const name = uiText(enchantKey(need.id));
      const max = Math.max(ENCHANTS[need.id]?.max ?? 1, need.level);
      return <div key={need.id} className="enchant-row" data-enchant={need.id}>
        <span>{name}</span>
        {max > 1 ? <MiddleSelect aria-label={`${name}: ${uiText("ui.enchanted.minimum")}`} value={need.level}
          onChange={event => save(enchantments.map(other => other === need ? { ...need, level: Number(event.target.value) } : other))}>
          {Array.from({ length: Math.min(max, 20) }, (_, i) => i + 1).concat(max > 20 ? max : []).map(level =>
            <option key={level} value={level}>{roman(level)}{level < max ? "+" : ""}</option>)}
        </MiddleSelect> : <span />}
        <button type="button" className="ghost" aria-label={`${uiText("ui.remove")}: ${name}`} onClick={() => save(enchantments.filter(other => other !== need))}>×</button>
      </div>;
    })}
    {!enchantments.length && <small className="hint">{uiText("ui.enchanted.anyHint")}</small>}
    {enchantments.length < MAX_ENCHANTS && <button type="button" className="ghost" data-add-enchant onClick={() => setAdding(true)}>+ {uiText("ui.enchanted.add")}</button>}
    {feedback}
    {enchantments.length > 1 && <div className="segments stored-kinds" role="group" aria-label={uiText("ui.enchanted.match")}>
      {[undefined, "any" as const].map(match => <button key={match ?? "all"} type="button" data-enchant-match={match ?? "all"} aria-pressed={entry.match === match}
        onClick={() => { const { match: _old, ...rest } = entry; onChange(match ? { ...rest, match } : rest); }}>{uiText(match ? "ui.enchanted.matchAny" : "ui.enchanted.matchAll")}</button>)}
    </div>}
    {adding && <EnchantDialog entry={entry} onClose={() => setAdding(false)} onPick={id => { save([...enchantments, { id, level: 1 }]); setAdding(false); }} />}
  </div>;
}

/** The game's enchantments in groups. Those that go on the chosen gear come first. */
function EnchantDialog({ entry, onPick, onClose }: { entry: Entry; onPick: (id: string) => void; onClose: () => void }) {
  const locale = useEditor(state => state.siteLocale);
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const rows = enchantIds.filter(id => !entry.enchantments.some(need => need.id === id)).map(id => ({
    id, name: message(locale, enchantKey(id)), english: message("en_US", enchantKey(id)), fits: enchantFits(id, entry), group: ENCHANTS[id].group,
  })).filter(({ name, english }) => !wanted || name.toLowerCase().includes(wanted) || english.toLowerCase().includes(wanted));
  const sections = [
    ...enchantGroups.map(group => ({ key: group as string, rows: rows.filter(row => row.fits && row.group === group) })),
    { key: "other", rows: rows.filter(row => !row.fits) },
  ].filter(section => section.rows.length);
  return <Modal title={uiText("ui.enchanted.add")} onClose={onClose} onSubmit={() => { if (wanted && rows.length) onPick(sections[0].rows[0].id); }} footer={null}>
    <div className="content-choices">
      <input type="search" data-enchant-search value={query} placeholder={uiText("ui.enchanted.search")} aria-label={uiText("ui.enchanted.search")} onChange={event => setQuery(event.target.value)} />
      {sections.map(section => <section key={section.key}>
        <h4>{uiText("ui.enchanted.group." + section.key)}</h4>
        <div>{section.rows.map(({ id, name, english }) => <button key={id} type="button" data-pick-enchant={id} onClick={() => onPick(id)}>
          <span>{name}</span>{english !== name && <small>{english}</small>}</button>)}</div>
      </section>)}
      {!rows.length && <p>{uiText("ui.enchanted.none")}</p>}
    </div>
  </Modal>;
}
