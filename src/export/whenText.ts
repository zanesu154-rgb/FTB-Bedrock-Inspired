import type { EventWhen } from "../schema/quest";

export function whenIsActive(when: EventWhen | undefined): boolean {
  return Boolean(when && (when.dimension || when.biome?.length || when.height || when.area || when.time));
}

export function whenFieldCount(when: EventWhen | undefined): number {
  if (!when) return 0;
  return [when.dimension, when.biome?.length, when.height, when.area, when.time].filter(Boolean).length;
}

export function whenClause(when: EventWhen | undefined, locale: "en_US" | "zh_CN", name: (id: string, kind: "dimension" | "biome") => string): string {
  if (!whenIsActive(when) || !when) return "";
  const zh = locale === "zh_CN";
  const parts: string[] = [];
  const areaDimension = when.area?.dimensionId;
  if (when.dimension && when.dimension !== areaDimension) {
    const label = name(when.dimension, "dimension");
    parts.push(zh ? `在${label}` : `In the ${label}`);
  }
  if (when.biome?.length) {
    const labels = when.biome.map(id => name(id, "biome"));
    parts.push(zh ? labels.join("或") : labels.join(" or "));
  }
  if (when.height) {
    const { min, max } = when.height;
    if (min !== undefined && max !== undefined) parts.push(zh ? `Y ${min}～${max}` : `Y ${min}–${max}`);
    else if (min !== undefined) parts.push(`Y ≥ ${min}`);
    else if (max !== undefined) parts.push(`Y ≤ ${max}`);
  }
  if (when.area) {
    const label = name(when.area.dimensionId, "dimension");
    const min = when.area.min.join(", ");
    const max = when.area.max.join(", ");
    const body = zh ? `${label} ${min} 至 ${max}` : `${label} ${min} to ${max}`;
    parts.push(!when.dimension && zh ? `在${body}` : body);
  }
  if (when.time) parts.push(when.time === "day" ? (zh ? "白天" : "Day") : (zh ? "夜晚" : "Night"));
  return parts.join(" · ");
}
