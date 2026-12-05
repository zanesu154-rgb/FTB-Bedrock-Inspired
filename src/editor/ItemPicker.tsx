import { useFieldIssues } from "./forms/FieldIssues";
import { useId, useMemo, useState } from "react";
import { detailName, vanillaItemNameIds } from "../export/detailUi";
import { useEditor } from "../store/editorStore";
import { uiText } from "../ui/siteLanguage";
import { isItemIdentifier } from "./mainPack";

export function ItemPicker({ value, onCommit, field }: { value: string; field?: string; onCommit: (id: string) => void }) {
  const locale = useEditor(state => state.editLocale);
  const imported = useEditor(state => state.itemNames);
  const id = useId();
  const { attributes, feedback } = useFieldIssues(field);
  const [query, setQuery] = useState<string | null>(null);
  const items = useMemo(() => [...new Set([...vanillaItemNameIds, ...Object.keys(imported)])].map(key => ({
    key, label: detailName(key, "item", imported)?.[locale === "zh_CN" ? 1 : 0] ?? key.split(":").at(-1)!.replaceAll("_", " "),
  })).sort((a, b) => a.label.localeCompare(b.label, locale === "zh_CN" ? "zh-CN" : "en")), [imported, locale]);
  const needle = query?.trim().toLocaleLowerCase() ?? "";
  const matches = items.filter(item => item.label.toLocaleLowerCase().includes(needle) || item.key.includes(needle)).slice(0, 16);
  const choose = (key: string) => { onCommit(key); setQuery(null); };
  return <div className="field item-picker" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setQuery(null);
  }}>
    <label htmlFor={id}>{uiText("物品")}</label>
    <input {...attributes} id={id} value={query ?? (items.find(item => item.key === value)?.label ?? value.split(":").at(-1))}
      placeholder={uiText("搜索物品名称或标识符")} autoComplete="off" onFocus={() => setQuery("")}
      onChange={event => setQuery(event.target.value)} onKeyDown={event => {
        if (event.key === "Escape") { event.stopPropagation(); setQuery(null); }
        if (event.key === "Enter" && query !== null) {
          event.preventDefault();
          if (!query.trim()) choose("");
          else if (matches.length === 1) choose(matches[0].key);
          else if (isItemIdentifier(query.trim())) choose(query.trim());
        }
      }} />
    {feedback}
    {query !== null && <div className="item-picker-results">
      {matches.map(item => <button type="button" key={item.key} onClick={() => choose(item.key)}>{item.label}</button>)}
      {isItemIdentifier(query.trim()) && !items.some(item => item.key === query.trim()) &&
        <button type="button" onClick={() => choose(query.trim())}>{uiText("使用输入的标识符")}</button>}
      {!matches.length && !isItemIdentifier(query.trim()) && <small>{uiText("没有匹配的物品")}</small>}
    </div>}
    <code>{value}</code>
  </div>;
}
