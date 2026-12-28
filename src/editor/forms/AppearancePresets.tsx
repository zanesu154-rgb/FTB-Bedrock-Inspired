import { MiddleSelect } from "../../ui/MiddleSelect";
import { useState } from "react";
import type { Quest } from "../../schema/quest";
import { questShape } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import type { AppearancePreset } from "../../store/db";
import { uiText } from "../../ui/siteLanguage";
import { frameSize } from "../geometry";

const builtIn = [
  { name: "ui.standard", shape: "circle", frameSize: 34 },
  { name: "ui.milestone", shape: "diamond", frameSize: 44 },
  { name: "ui.small", shape: "square", frameSize: 26 },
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
    <label className="field">{uiText("ui.preset")}
      <MiddleSelect value={chosen} onChange={event => { setChosen(event.target.value); setRenaming(null); }}>
        {presets.map((preset, i) => <option key={i} value={i}>{i < builtIn.length ? uiText(preset.name) : preset.name} · {preset.frameSize}</option>)}
      </MiddleSelect>
      <small className="field-hint">{uiText("ui.preset.both")}</small>
    </label>
    <div className="quest-actions">
      <button type="button" className="ghost" onClick={() => apply(selected)}>{uiText("ui.applyPreset")}</button>
      {quest && <button type="button" className="ghost" onClick={() => { setRenaming(-1); setName(""); }}>{uiText("ui.saveAsPreset")}</button>}
      {index >= 0 && custom[index] && <>
        <button type="button" className="ghost" onClick={() => { setRenaming(index); setName(custom[index].name); }}>{uiText("ui.rename")}</button>
        <button type="button" className="danger" onClick={() => { update(custom.filter((_, i) => i !== index)); setChosen("0"); setRenaming(null); }}>{uiText("ui.deletePreset")}</button>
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
    }}><label className="field">{uiText("ui.presetName")}<input autoFocus required value={name} onChange={event => setName(event.target.value)} /></label>
      <button className="ghost">{uiText("ui.confirm")}</button>
      <button type="button" className="ghost" onClick={() => setRenaming(null)}>{uiText("ui.cancel")}</button>
    </form>}
  </div>;
}
