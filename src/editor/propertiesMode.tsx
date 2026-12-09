import { useSyncExternalStore } from "react";
import { uiText } from "../ui/siteLanguage";

/** Properties panel layout on wide screens (spec §4.8): a fixed column or a drawer from the right. */
export type PropertiesMode = "docked" | "drawer";

const KEY = "tzgq.propertiesMode";
const PIN_KEY = "tzgq.propertiesDrawerPinned";
const EVENT = "tzgq:properties-mode";
const subscribe = (listener: () => void) => {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
};
const readMode = (): PropertiesMode => localStorage.getItem(KEY) === "drawer" ? "drawer" : "docked";
const readPinned = () => localStorage.getItem(PIN_KEY) === "true";

export function usePropertiesMode() {
  return useSyncExternalStore(subscribe, readMode, () => "docked" as const);
}

export function useDrawerPinned() {
  return useSyncExternalStore(subscribe, readPinned, () => false);
}

export function setPropertiesMode(mode: PropertiesMode) {
  if (mode === "drawer") localStorage.setItem(KEY, "drawer");
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

export function setDrawerPinned(pinned: boolean) {
  if (pinned) localStorage.setItem(PIN_KEY, "true");
  else localStorage.removeItem(PIN_KEY);
  window.dispatchEvent(new Event(EVENT));
}

export function PropertiesModeToggle() {
  const mode = usePropertiesMode();
  return <div className="properties-mode" role="group" aria-label={uiText("属性面板")}>
    <span>{uiText("属性面板")}</span>
    <div className="segments">
      <button type="button" aria-pressed={mode === "docked"} onClick={() => setPropertiesMode("docked")}>{uiText("固定栏")}</button>
      <button type="button" aria-pressed={mode === "drawer"} onClick={() => setPropertiesMode("drawer")}>{uiText("抽屉")}</button>
    </div>
  </div>;
}
