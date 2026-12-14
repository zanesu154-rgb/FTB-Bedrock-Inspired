import { message } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import baseline from "../i18n/legacyNames.json";
import type { EventWhen } from "../schema/quest";

export function whenIsActive(when: EventWhen | undefined): boolean {
  return Boolean(when && (when.dimension || when.biome?.length || when.height || when.area || when.time));
}

export function whenFieldCount(when: EventWhen | undefined): number {
  if (!when) return 0;
  return [when.dimension, when.biome?.length, when.height, when.area, when.time].filter(Boolean).length;
}

export function withWhen(text: string, when: EventWhen | undefined, locale: SiteLocale, name: (id: string, kind: "dimension" | "biome") => string): string {
  if (!whenIsActive(when) || !when) return text;
  const labelFor = (key: string) => message(locale, "game.when." + key);
  const zh = locale === "zh_CN";
  const parts: string[] = [];
  const dimension = when.dimension ?? when.area?.dimensionId;
  if (dimension && (zh || dimension !== when.area?.dimensionId)) {
    const label = name(dimension, "dimension");
    parts.push(zh ? label : message(locale, "game.when.in", { label }));
  }
  if (when.biome?.length) {
    const labels = when.biome.map(id => name(id, "biome"));
    parts.push(labels.join(labelFor("or")));
  }
  const location = parts.join(baseline.possessive);
  const bounds: string[] = [];
  if (when.height) {
    const { min, max } = when.height;
    if (min !== undefined && max !== undefined) bounds.push(zh ? `${min} ≤ Y ≤ ${max}` : `Y ${min}–${max}`);
    else if (min !== undefined) bounds.push(`Y ≥ ${min}`);
    else if (max !== undefined) bounds.push(`Y ≤ ${max}`);
  }
  if (when.area) {
    const min = when.area.min.join(", ");
    const max = when.area.max.join(", ");
    bounds.push(zh ? `${baseline.coordinates}(${min})${baseline.to}(${max})` : `${name(when.area.dimensionId, "dimension")} ${min}${labelFor("to")}${max}`);
  }
  if (!zh) {
    if (when.time) bounds.push(labelFor(when.time));
    return [text, ...parts, ...bounds].join(" · ");
  }
  const time = when.time ? labelFor(when.time) : "";
  const region = bounds.length ? `${bounds.join(baseline.and)}${baseline.area}` : "";
  const place = [location, region].filter(Boolean).join(baseline.regionJoin);
  if (place) return `${time}${baseline.at}${place}${text}`;
  return time ? `${baseline.at}${time}${text}` : text;
}
