import { message } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import baseline from "../i18n/legacyNames.json";
import type { EventWhen } from "../schema/quest";

export function whenIsActive(when: EventWhen | undefined): boolean {
  return Boolean(when && (when.dimension || when.biome?.length || when.height || when.area || when.time || when.held || when.onBlock));
}

export function whenFieldCount(when: EventWhen | undefined): number {
  if (!when) return 0;
  return [when.dimension, when.biome?.length, when.height, when.area, when.time, when.held, when.onBlock].filter(Boolean).length;
}

export function withWhen(
  text: string, when: EventWhen | undefined, locale: SiteLocale,
  name: (id: string, kind: "dimension" | "biome" | "item") => string,
  use?: { item: string; n: number }): string {
  if (!whenIsActive(when) || !when) return text;
  const labelFor = (key: string) => message(locale, "game.when." + key);
  const zh = locale === "zh_CN";
  if (when.held) {
    const held = when.held;
    const items = (held.itemIds ?? []).map(id => name(id, "item"));
    if (held.itemTag) items.push("#" + held.itemTag);
    if (held.empty) items.push(message(locale, "ui.tool.empty"));
    const tool = items.join(labelFor("or"));
    text = zh && held.empty && items.length === 1 ? tool + text : message(locale, "ui.tool.using", { action: text, tool });
  }
  if (when.onBlock) {
    const blocks = when.onBlock.blockIds.map(id => name(id, "item")).join(labelFor("or"));
    if (when.onBlock.sneaking && use) {
      text = message(locale, blocks ? "ui.tool.targetSneak" : "ui.tool.useSneak", { ...use, blocks });
    } else if (blocks) {
      // Author-provided actions keep their own wording and count.
      text = message(locale, when.onBlock.sneaking ? "ui.tool.customSneak" : "ui.tool.target", { action: text, blocks });
    }
  }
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
