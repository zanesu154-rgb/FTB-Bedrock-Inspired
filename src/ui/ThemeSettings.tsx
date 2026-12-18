import { MiddleSelect } from "./MiddleSelect";
import { useLayoutEffect, useState } from "react";
import { contrastRatio, minimumTextContrast } from "./contrast";
import { uiText } from "../i18n/messages";

type Theme = "system" | "dark" | "light";
type Color = "text" | "accent";
type Scheme = Exclude<Theme, "system">;
type Overrides = Partial<Record<Color, string>>;
type Preferences = { theme: Theme; font?: "standard" | "pixel"; light: Overrides; dark: Overrides };

const storageKey = "btb.editorTheme";
const themes = { system: "ui.system", dark: "ui.dark", light: "ui.light" } as const;
const colors = [
  { key: "text", label: "ui.mainText", presets: ["#ffffff", "#e6e8ee", "#122017"] },
  { key: "accent", label: "ui.accent", presets: ["#4ade80", "#15803d", "#166534"] },
] as const;

function readPalette(scheme: Scheme) {
  document.documentElement.dataset.theme = scheme;
  const css = getComputedStyle(document.documentElement);
  // Production CSS may shorten #rrggbb to #rgb.
  const read = (name: string) => css.getPropertyValue(name).trim()
    .replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i, "#$1$1$2$2$3$3");
  return {
    scheme, text: read("--default-text"), accent: read("--default-accent"),
    surfaces: ["--bg", "--panel", "--panel-2", "--overlay", "--input", "--accent-2"].map(read),
  };
}

function readable(value: string, surfaces: string[]) {
  return surfaces.every(surface => contrastRatio(value, surface) >= minimumTextContrast);
}

function save(next: Preferences) {
  try {
    if (window.name !== "btb-tour-demo") localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    // Keep the in-memory choice when storage is unavailable.
  }
}

function readPreferences(): Preferences {
  const next: Preferences = { theme: "system", light: {}, dark: {} };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (saved?.theme === "dark" || saved?.theme === "light") next.theme = saved.theme;
    if (saved?.font === "pixel" || saved?.font === "standard") next.font = saved.font;
    const legacy = saved?.text !== undefined || saved?.accent !== undefined;
    for (const scheme of ["light", "dark"] as const) {
      // Only legacy colors are discarded. New settings can be paused and edited.
      const surfaces = legacy ? readPalette(scheme).surfaces : [];
      for (const { key } of colors) {
        const value = (legacy ? saved : saved?.[scheme])?.[key];
        if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) && readable(value, surfaces)) {
          next[scheme][key] = value;
        }
      }
    }
    if (legacy) save(next);
  } catch {
    // Use defaults for invalid JSON or unavailable storage.
  }
  return next;
}

export function ThemeSettings() {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  useLayoutEffect(() => {
    setPreferences(readPreferences());
    if (window.name !== "btb-tour-demo") return;
    const reset = (event: Event) => {
      if ((event as CustomEvent).detail === "theme") setPreferences(readPreferences());
    };
    window.addEventListener("btb:tour-reset", reset);
    return () => window.removeEventListener("btb:tour-reset", reset);
  }, []);
  const [palette, setPalette] = useState<ReturnType<typeof readPalette> | null>(null);

  useLayoutEffect(() => {
    if (!preferences) return;
    const { theme, light, dark } = preferences;
    const root = document.documentElement;
    root.dataset.font = preferences.font ?? "standard";
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    function apply() {
      const scheme = theme === "system" ? system.matches ? "dark" : "light" : theme;
      const current = readPalette(scheme);
      const overrides = scheme === "light" ? light : dark;
      for (const { key } of colors) {
        const value = overrides[key];
        if (value && readable(value, current.surfaces)) root.style.setProperty(`--custom-${key}`, value);
        else root.style.removeProperty(`--custom-${key}`);
      }
      setPalette(current);
    }
    apply();
    if (preferences.theme !== "system") return;
    system.addEventListener("change", apply);
    return () => system.removeEventListener("change", apply);
  }, [preferences]);

  if (!preferences || !palette) return null;
  const overrides = preferences[palette.scheme];
  const update = (changes: Partial<Preferences>) => {
    const next = { ...preferences, ...changes };
    setPreferences(next);
    save(next);
  };
  const setColor = (key: Color, value?: string) =>
    update({ [palette.scheme]: { ...overrides, [key]: value } });

  return <section className="theme-settings" aria-label={uiText("ui.editorTheme")}>
    <label>{uiText("ui.editorTheme")}
      <MiddleSelect data-tour="theme" value={preferences.theme} onChange={event => update({ theme: event.target.value as Theme })}>
        {Object.entries(themes).map(([key, label]) => <option key={key} value={key}>{uiText(label)}</option>)}
      </MiddleSelect>
    </label>
    <label>{uiText("ui.interfaceFont")}
      <MiddleSelect value={preferences.font ?? "standard"} onChange={event => update({ font: event.target.value === "pixel" ? "pixel" : "standard" })}>
        <option value="standard">{uiText("ui.standardFont")}</option>
        <option value="pixel">{uiText("ui.pixelFont")}</option>
      </MiddleSelect>
    </label>
    <fieldset>
      <legend>{uiText("ui.customColors")}</legend>
      {colors.map(({ key, label, presets }) => {
        const value = overrides[key];
        return <div key={key} className="theme-color">
          <label>{uiText(label)}<input type="color" value={value ?? palette[key]} onChange={event => setColor(key, event.target.value)} /></label>
          <div className="theme-swatches">
            {presets.map(preset => <button key={preset} type="button" aria-label={`${uiText(label)} ${preset}`} title={preset}
              aria-pressed={value === preset} style={{ "--swatch": preset } as React.CSSProperties}
              onClick={() => setColor(key, preset)} />)}
            <button type="button" className="ghost" disabled={value === undefined} onClick={() => setColor(key)}>{uiText("ui.reset")}</button>
          </div>
          {value && !readable(value, palette.surfaces) &&
            <small role="status">{uiText("ui.themeColorPaused")}</small>}
        </div>;
      })}
    </fieldset>
  </section>;
}
