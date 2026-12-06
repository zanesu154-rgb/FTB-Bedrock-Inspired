import { useLayoutEffect, useState } from "react";
import { contrastRatio, minimumTextContrast } from "./contrast";
import { uiText } from "./siteLanguage";

type Theme = "system" | "dark" | "light";
type Color = "text" | "accent";
type Preferences = { theme: Theme } & Partial<Record<Color, string>>;

const storageKey = "btb.editorTheme";
const themes = { system: "跟随系统", dark: "深色", light: "浅色" } as const;
const colors = [
  { key: "text", label: "主文字", presets: ["#e6e8ee", "#ffffff", "#172134"] },
  { key: "accent", label: "强调色", presets: ["#8eb6ff", "#2358a7", "#287451"] },
] as const;

function readPreferences(): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    return {
      theme: saved?.theme === "dark" || saved?.theme === "light" ? saved.theme : "system",
      text: typeof saved?.text === "string" && /^#[0-9a-f]{6}$/i.test(saved.text) ? saved.text : undefined,
      accent: typeof saved?.accent === "string" && /^#[0-9a-f]{6}$/i.test(saved.accent) ? saved.accent : undefined,
    };
  } catch {
    return { theme: "system" };
  }
}

export function ThemeSettings() {
  const [preferences, setPreferences] = useState(readPreferences);
  const [palette, setPalette] = useState({ text: "#e6e8ee", accent: "#8eb6ff", surfaces: ["#0b0d11"] });

  useLayoutEffect(() => {
    const root = document.documentElement;
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      root.dataset.theme = preferences.theme === "system" ? system.matches ? "dark" : "light" : preferences.theme;
      for (const { key } of colors) {
        const value = preferences[key];
        if (value) root.style.setProperty(`--custom-${key}`, value);
        else root.style.removeProperty(`--custom-${key}`);
      }
      const css = getComputedStyle(root);
      setPalette({
        text: css.getPropertyValue("--default-text").trim(),
        accent: css.getPropertyValue("--default-accent").trim(),
        surfaces: ["--bg", "--panel", "--panel-2", "--accent-2"].map(name => css.getPropertyValue(name).trim()),
      });
    }
    apply();
    if (preferences.theme !== "system") return;
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [preferences]);

  function update(changes: Partial<Preferences>) {
    const next = { ...preferences, ...changes };
    setPreferences(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The in-memory choice still applies when browser storage is unavailable.
    }
  }

  return <section className="theme-settings" aria-label={uiText("编辑器主题")}>
    <label>{uiText("编辑器主题")}
      <select value={preferences.theme} onChange={event => update({ theme: event.target.value as Theme })}>
        {Object.entries(themes).map(([key, label]) => <option key={key} value={key}>{uiText(label)}</option>)}
      </select>
    </label>
    <fieldset>
      <legend>{uiText("自选字色")}</legend>
      {colors.map(({ key, label, presets }) => {
        const value = preferences[key];
        const ratio = value === undefined ? undefined : Math.min(...palette.surfaces.map(surface => contrastRatio(value, surface)));
        return <div key={key} className="theme-color">
          <label>{uiText(label)}<input type="color" value={value ?? palette[key]} onChange={event => update({ [key]: event.target.value })} /></label>
          <div className="theme-swatches">
            {presets.map(preset => <button key={preset} type="button" aria-label={`${uiText(label)} ${preset}`} title={preset}
              aria-pressed={value === preset} style={{ "--swatch": preset } as React.CSSProperties}
              onClick={() => update({ [key]: preset })} />)}
            <button type="button" className="ghost" disabled={value === undefined} onClick={() => update({ [key]: undefined })}>{uiText("恢复默认")}</button>
          </div>
          {ratio !== undefined && ratio < minimumTextContrast &&
            <small role="status">{uiText("对比度 {ratio}:1，低于 4.5:1").replace("{ratio}", ratio.toFixed(2))}</small>}
        </div>;
      })}
    </fieldset>
  </section>;
}
