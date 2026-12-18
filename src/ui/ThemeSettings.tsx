import { useLayoutEffect, useState } from "react";
import { contrastRatio, minimumTextContrast } from "./contrast";
import { uiText } from "../i18n/messages";

type Theme = "system" | "dark" | "light";
type Color = "text" | "accent";
type Preferences = { theme: Theme } & Partial<Record<Color, string>>;

const storageKey = "btb.editorTheme";
const themes = { system: "ui.system", dark: "ui.dark", light: "ui.light" } as const;
const colors = [
  { key: "text", label: "ui.mainText", presets: ["#ffffff", "#e6e8ee", "#122017"] },
  { key: "accent", label: "ui.accent", presets: ["#4ade80", "#15803d", "#166534"] },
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
  useLayoutEffect(() => {
    if (window.name !== "btb-tour-demo") return;
    const reset = (event: Event) => {
      if ((event as CustomEvent).detail === "theme") setPreferences(readPreferences());
    };
    window.addEventListener("btb:tour-reset", reset);
    return () => window.removeEventListener("btb:tour-reset", reset);
  }, []);
  const [palette, setPalette] = useState({ text: "#ffffff", accent: "#4ade80", surfaces: ["#0f1115"] });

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
      // Production CSS can shorten #rrggbb to #rgb. Color inputs and contrast checks need six digits.
      const readColor = (name: string) => css.getPropertyValue(name).trim()
        .replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, "#$1$1$2$2$3$3");
      setPalette({
        text: readColor("--default-text"),
        accent: readColor("--default-accent"),
        surfaces: ["--bg", "--panel", "--panel-2", "--accent-2"].map(readColor),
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
      if (window.name !== "btb-tour-demo") localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // The in-memory choice still applies when browser storage is unavailable.
    }
  }

  return <section className="theme-settings" aria-label={uiText("ui.editorTheme")}>
    <label>{uiText("ui.editorTheme")}
      <select data-tour="theme" value={preferences.theme} onChange={event => update({ theme: event.target.value as Theme })}>
        {Object.entries(themes).map(([key, label]) => <option key={key} value={key}>{uiText(label)}</option>)}
      </select>
    </label>
    <fieldset>
      <legend>{uiText("ui.customColors")}</legend>
      {colors.map(({ key, label, presets }) => {
        const value = preferences[key];
        const ratio = value === undefined ? undefined : Math.min(...palette.surfaces.map(surface => contrastRatio(value, surface)));
        return <div key={key} className="theme-color">
          <label>{uiText(label)}<input type="color" value={value ?? palette[key]} onChange={event => update({ [key]: event.target.value })} /></label>
          <div className="theme-swatches">
            {presets.map(preset => <button key={preset} type="button" aria-label={`${uiText(label)} ${preset}`} title={preset}
              aria-pressed={value === preset} style={{ "--swatch": preset } as React.CSSProperties}
              onClick={() => update({ [key]: preset })} />)}
            <button type="button" className="ghost" disabled={value === undefined} onClick={() => update({ [key]: undefined })}>{uiText("ui.reset")}</button>
          </div>
          {ratio !== undefined && ratio < minimumTextContrast &&
            <small role="status">{uiText("ui.contrastRatio1IsBelow451").replace("{ratio}", ratio.toFixed(2))}</small>}
        </div>;
      })}
    </fieldset>
  </section>;
}
