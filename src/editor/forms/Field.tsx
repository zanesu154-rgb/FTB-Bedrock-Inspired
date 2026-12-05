import { useEffect, useRef } from "react";
import { useFieldIssues } from "./FieldIssues";
import { uiText } from "../../ui/siteLanguage";

const fieldHelp: Record<string, string> = {
  ID: "用于依赖和存档识别。", X: "节点中心的横向 GUI 坐标。", Y: "节点中心的纵向 GUI 坐标。",
  "物品": "填写物品标识符，例如 minecraft:torch。",
  "实体": "填写需要击败的实体标识符。",
  "维度": "填写目标维度的标识符。",
  "群系": "填写目标生物群系的标识符。",
  "数量": "填写目标数量或奖励数量。",
  "页面 ID": "用于识别此页及其依赖。",
  "章节名称": "显示在游戏的章节列表。",
  "重命名项目": "只用于本浏览器的项目列表。",
};

export function Caption({ text }: { text: string }) {
  return <small className="field-hint">{uiText(text)}</small>;
}

export function Field({ label, value, onCommit, hint, placeholder, field, debounce, commitOnEnter, autoFocus }: { label: string; value: string; hint?: string; placeholder?: string; field?: string; debounce?: number; commitOnEnter?: boolean; autoFocus?: boolean; onCommit: (value: string) => void }) {
  const { attributes, feedback } = useFieldIssues(field);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  useEffect(() => () => clearTimeout(timer.current), [value]);
  const help = Object.keys(fieldHelp).find(key => uiText(key) === label);
  return (
    <label className="field">{label}
      <input autoFocus={autoFocus} {...attributes} aria-label={label} placeholder={placeholder} defaultValue={value} key={debounce === undefined ? value : undefined}
        ref={element => { if (element && document.activeElement !== element) element.value = value; }}
        onChange={event => {
          if (debounce === undefined) return;
          const next = event.currentTarget.value;
          clearTimeout(timer.current);
          timer.current = setTimeout(() => { if (next !== value) commit.current(next); }, debounce);
        }}
        onKeyDown={commitOnEnter ? event => {
          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
        } : undefined}
        onBlur={event => {
          clearTimeout(timer.current);
          if (event.currentTarget.value !== value) onCommit(event.currentTarget.value);
        }} />
      {feedback}
      {(hint || help) && <small className="field-hint">{hint ?? uiText(fieldHelp[help!])}</small>}
    </label>
  );
}

