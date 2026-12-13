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

export function Field({ label, value, onCommit, hint, placeholder, field, debounce, autoFocus, multiline }: { label: string; value: string; hint?: string; placeholder?: string; field?: string; debounce?: number; autoFocus?: boolean; multiline?: boolean; onCommit: (value: string) => void }) {
  const { attributes, feedback } = useFieldIssues(field);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  useEffect(() => () => clearTimeout(timer.current), [value]);
  const help = Object.keys(fieldHelp).find(key => uiText(key) === label);
  const commonProps = {
    autoFocus,
    ...attributes,
    "data-tour": field?.endsWith(".pool.0.weight") ? "weight" : undefined,
    "aria-label": label,
    placeholder,
    defaultValue: value,
    key: debounce === undefined ? value : undefined,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (debounce === undefined) return;
      const next = event.currentTarget.value;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { if (next !== value) commit.current(next); }, debounce);
    },
    onBlur: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      clearTimeout(timer.current);
      if (event.currentTarget.value !== value) onCommit(event.currentTarget.value);
    },
  };
  return (
    <label className="field">{label}
      {multiline ? (
        <textarea rows={4} {...commonProps}
          ref={element => { if (element && document.activeElement !== element) element.value = value; }} />
      ) : (
        <input {...commonProps}
          ref={element => { if (element && document.activeElement !== element) element.value = value; }}
          onKeyDown={event => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.blur();
          }} />
      )}
      {feedback}
      {(hint || help) && <small className="field-hint">{hint ?? uiText(fieldHelp[help!])}</small>}
    </label>
  );
}

