import { useState } from "react";
import type { Quest } from "../../schema/quest";
import { questShape } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import type { AppearancePreset } from "../../store/db";
import { uiText } from "../../ui/siteLanguage";
import { frameSize } from "../geometry";

const builtIn = [
  { name: "普通", shape: "circle", frameSize: 34 },
  { name: "里程碑", shape: "diamond", frameSize: 44 },
  { name: "小", shape: "square", frameSize: 26 },
] satisfies AppearancePreset[];

export function AppearancePresets({ quest }: { quest?: Quest }) {
  const custom = useEditor(state => state.appearancePresets);
  const update = useEditor(state => state.setAppearancePresets);
  const apply = useEditor(state => state.applyAppearancePreset);
  const [renaming, setRenaming] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState("0");
  const presets = [...builtIn, ...custom];
  const selected = presets[Number(chosen)] ?? builtIn[0];
  const index = Number(chosen) - builtIn.length;
  return <div className="appearance-presets">
    <label className="field">{uiText("预设")}
      <select value={chosen} onChange={event => { setChosen(event.target.value); setRenaming(null); }}>
        {presets.map((preset, i) => <option key={i} value={i}>{i < builtIn.length ? uiText(preset.name) : preset.name} · {preset.frameSize}</option>)}
      </select>
    </label>
    <div className="quest-actions">
      <button type="button" className="ghost" onClick={() => apply(selected)}>{uiText("应用预设")}</button>
      {quest && <button type="button" className="ghost" onClick={() => { setRenaming(-1); setName(""); }}>{uiText("另存为预设")}</button>}
      {index >= 0 && custom[index] && <>
        <button type="button" className="ghost" onClick={() => { setRenaming(index); setName(custom[index].name); }}>{uiText("重命名")}</button>
        <button type="button" className="danger" onClick={() => { update(custom.filter((_, i) => i !== index)); setChosen("0"); setRenaming(null); }}>{uiText("删除预设")}</button>
      </>}
    </div>
    {renaming !== null && <form onSubmit={event => {
      event.preventDefault();
      if (!name.trim()) return;
      if (renaming === -1 && quest) {
        update([...custom, { name: name.trim(), shape: questShape(quest), frameSize: frameSize(quest) }]);
        setChosen(String(presets.length));
      } else update(custom.map((preset, i) => i === renaming ? { ...preset, name: name.trim() } : preset));
      setRenaming(null);
    }}><label className="field">{uiText("预设名称")}<input autoFocus required value={name} onChange={event => setName(event.target.value)} /></label>
      <button className="ghost">{uiText("确认")}</button>
      <button type="button" className="ghost" onClick={() => setRenaming(null)}>{uiText("取消")}</button>
    </form>}
  </div>;
}
