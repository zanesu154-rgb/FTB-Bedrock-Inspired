import { MAX_SEQUENCE_FRAMES } from "../export/iconSequence";
import { isResourceId } from "../schema/quest";

export function parseQuestIcons(text: string, known: ReadonlySet<string>) {
  const parts = text.split(",").map(id => id.trim());
  const invalid = parts.findIndex(id => !id || (!known.has(id) && !isResourceId(id)));
  if (invalid >= 0) return { error: { index: invalid + 1, id: parts[invalid] } } as const;
  const ids = [...new Set(parts)];
  const [icon, ...rest] = ids.slice(0, MAX_SEQUENCE_FRAMES);
  return { patch: { icon, iconIds: rest.length ? rest : undefined }, truncated: ids.length > MAX_SEQUENCE_FRAMES };
}
