import type { EventWhen } from "../schema/quest";

export function whenIsActive(when: EventWhen | undefined): boolean {
  return Boolean(when && (when.dimension || when.biome?.length || when.height || when.area || when.time));
}

export function whenFieldCount(when: EventWhen | undefined): number {
  if (!when) return 0;
  return [when.dimension, when.biome?.length, when.height, when.area, when.time].filter(Boolean).length;
}

export function withWhen(text: string, when: EventWhen | undefined, locale: "en_US" | "zh_CN", name: (id: string, kind: "dimension" | "biome") => string): string {
  if (!whenIsActive(when) || !when) return text;
  const zh = locale === "zh_CN";
  const parts: string[] = [];
  const dimension = when.dimension ?? when.area?.dimensionId;
  if (dimension && (zh || dimension !== when.area?.dimensionId)) {
    const label = name(dimension, "dimension");
    parts.push(zh ? label : `In the ${label}`);
  }
  if (when.biome?.length) {
    const labels = when.biome.map(id => name(id, "biome"));
    parts.push(labels.join(zh ? "或" : " or "));
  }
  const location = parts.join("的");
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
    bounds.push(zh ? `坐标 (${min}) 至 (${max})` : `${name(when.area.dimensionId, "dimension")} ${min} to ${max}`);
  }
  if (!zh) {
    if (when.time) bounds.push(when.time === "day" ? "Day" : "Night");
    return [text, ...parts, ...bounds].join(" · ");
  }
  const time = when.time === "day" ? "白天" : when.time === "night" ? "夜晚" : "";
  const region = bounds.length ? `${bounds.join(" 且 ")} 区域内` : "";
  const place = [location, region].filter(Boolean).join("的 ");
  if (place) return `${time}在${place}${text}`;
  return time ? `在${time}${text}` : text;
}
