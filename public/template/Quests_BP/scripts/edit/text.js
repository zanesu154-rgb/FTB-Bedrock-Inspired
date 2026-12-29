import { BlockTypes, EntityTypes, ItemTypes } from "@minecraft/server";
import { layouts } from "../generated/layout.js";
import { ui } from "../ui/session.js";
import { goalEditing, goalFields, originalOf } from "./store.js";

// Goals and rewards in words, as raw messages. The slots of the book need plain texts instead (display.js).
export const KINDS = { itemId: "item", blockId: "block", entityId: "entity" };
export const TYPES = { item: ItemTypes, block: BlockTypes, entity: EntityTypes };

export const say = value => ({ text: value });
export const join = (...parts) => ({ rawtext: parts.flat().map(part => typeof part === "string" ? say(part) : part) });
const translated = (key, ...parts) => ({ translate: key, with: { rawtext: parts.map(part => typeof part === "string" ? say(part) : part) } });

/** The language key of a name, or undefined. */
export function nameKey(kind, id) {
  try {
    return TYPES[kind].get(id)?.localizationKey ?? ItemTypes.get(id)?.localizationKey;
  } catch {
    return undefined;
  }
}

export function nameOf(kind, id) {
  if (!id) return say("?");
  const key = nameKey(kind, id);
  return key ? { translate: key } : say(id);
}

/** What the pack says about this goal or reward: { original, index, key }, or undefined for a new one. */
export function lineOf(campaign, quest, part, entry) {
  const list = originalOf(quest)[part];
  const index = list.findIndex(other => other.id === entry.id);
  const id = layouts[campaign.id]?.[quest.chapterId]?.[quest.pageId]?.details?.[quest.id] ?? quest.id;
  return index < 0 ? undefined : { original: list[index], index, key: `tzgq.detail.${id}.${part === "conditions" ? "condition" : "reward"}.${index}` };
}
export const unchanged = (line, entry) => !!line && JSON.stringify(line.original) === JSON.stringify(entry);

/**
 * A goal or reward in words, the ones of the pack exactly as the book says them.
 * Buttons cannot show colors, so every line also comes without them ("….plain").
 */
export function sentence(campaign, quest, part, entry, plain = "") {
  const line = lineOf(campaign, quest, part, entry);
  if (unchanged(line, entry)) return { translate: line.key + plain };
  if (part === "conditions") {
    if (entry.type === "checkmark") return ui("checkmark");
    const field = goalFields[entry.type];
    if (goalEditing(entry) === "all") return translated(`tzgq.ui.${entry.type}${plain}`, nameOf(KINDS[field], entry[field]), String(entry.count));
    return line ? join({ translate: line.key + plain }, ` → ${entry.count}`) : say(entry.type);
  }
  if (entry.type === "item") return translated("tzgq.ui.item" + plain, nameOf("item", entry.itemId), String(entry.count));
  if (entry.type === "xp") return translated("tzgq.ui." + entry.unit + plain, "", String(entry.amount));
  return line ? { translate: line.key + plain } : say(entry.type);
}
