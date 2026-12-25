import { RELATED_FLAGS, RELATED_KEYS, RELATED_SLOTS, relatedNeedKey, relatedNeeds, relatedSetup, type RelatedSetup } from "../schema/related";
import type { LangPack } from "../schema/lang";
import type { QuestConfig, Quest } from "../schema/quest";
import type { SiteLocale } from "../i18n/registry";
import { message } from "../i18n/messages";
import type { UiBinding, UiControl } from "./jsonUi";
import { NORMALIZED_HOVER } from "./statusBadge";
import { subtractAll } from "./uiExpression";

type Group = Record<string, UiControl>;
/** What one quest's section can show; rows it can never fill are not exported. */
export type RelatedRows = { rows: number; hint: boolean; /** Both groups are listed, so a row further down can be a heading. */ second: boolean };
export const RELATED_ICON = "textures/tzgq/related_";

/** The section's slots follow every other slot of the detail. */
export const relatedStart = (detailStart: number, detailSlots: number) => detailStart + detailSlots - RELATED_SLOTS;

const ROW = 12;
const EXTRA = 10;
const collection = "container_items";
const details = { binding_type: "collection_details", binding_collection_name: collection, binding_condition: "once" };
const hover = { binding_type: "collection", binding_collection_name: collection, binding_name: "#hover_text" };
const view = (source_property_name: string, target_property_name = "#visible"): UiBinding => ({ binding_type: "view", source_property_name, target_property_name });
const has = (tag: string) => `(not ((#hover_text - '${tag}') = #hover_text))`;
// The first letter names the state, as on the nodes of the graph.
export const RELATED_TEXTURE = `('${RELATED_ICON}' + ('%.1s' * ${NORMALIZED_HOVER}))`;
// The language key follows a flag field of a fixed width, so the script decides which quest a row names.
const rowText = subtractAll(NORMALIZED_HOVER, `('%.${RELATED_FLAGS}s' * ${NORMALIZED_HOVER})`);

const place = (x: number, y: number, width: number | string, height: number | string, layer = 1): UiControl => ({
  anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [width, height], layer,
});
/** Gated controls need a collection panel as their direct parent. */
const panel = (size: NonNullable<UiControl["size"]>, controls: Group[]): UiControl => ({
  ...place(0, 0, size[0], size[1]), type: "collection_panel", collection_name: collection, controls,
});
const when = (slot: number, condition: string, control: UiControl): UiControl => ({
  ...control, collection_index: slot, bindings: [details, hover, view(condition)],
});

const styles = {
  dark: { highlight: "textures/tzgq/start_hover", alpha: 0.25,
    text: [1, 1, 1], heading: [0.05, 0.9, 0.9], need: [1, 0.83, 0.35], shadow: true },
  paper: { highlight: "textures/tzgq/journal/journal_highlight", alpha: 0.5,
    text: [0.2, 0.15, 0.11], heading: [168 / 255, 106 / 255, 0], need: [168 / 255, 106 / 255, 0], shadow: false },
} as const;

/** One panel per row, for a vertical stack. Unused rows take no height. */
export function relatedControls(start: number, { rows, hint, second }: RelatedRows, width: number, style: keyof typeof styles): Group[] {
  const look = styles[style];
  const label = (text: string, x: number, y: number, color: readonly number[]): UiControl => ({
    // One line: a longer name ends in "...".
    ...place(x, y, width - x, 10, 3), type: "label", text, localize: true, color: [...color] as [number, number, number], shadow: look.shadow, text_alignment: "left",
  });
  const bound = (slot: number, tag: string, control: UiControl): UiControl => ({
    ...control, collection_index: slot, bindings: [hover, view(rowText, "#text"), view(has(tag))],
  });
  const press = (y: number, height: number): UiControl => ({
    ...place(0, y, "100%", height, 6), type: "button", consume_hover_events: true, sound_name: "random.click", hover_control: "highlight",
    button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
      from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
    })),
    controls: [{ highlight: { ...place(0, 0, "100%", "100%"), type: "image", texture: look.highlight, alpha: look.alpha, keep_ratio: false } }],
  });
  return Array.from({ length: rows }, (_, index): Group => {
    const slot = start + index;
    const leaf: Group[] = index ? [
      { related_state: { ...place(1, 1, 9, 9, 2), type: "image", texture: RELATED_ICON + "n", collection_index: slot,
        bindings: [hover, view(RELATED_TEXTURE, "#texture"), view(has("|"))] } },
      { related_name: bound(slot, "|name|", label("#text", 13, 1, look.text)) },
      ...(hint ? [{ related_secret: when(slot, has("|need|"), label("???", 13, 1, look.text)) }] : []),
      { press: when(slot, has("|press|"), press(0, ROW)) },
    ] : [];
    return { ["related_" + index]: panel([width, "100%cm"], [
      // Clicking takes the row's item for a moment, so its height may not depend on that item: an empty slot
      // still counts as shown, and the row above asks for the second line as well.
      { line: when(slot, "((#hover_text - '|blank|') = #hover_text)", panel(["100%", ROW], [
        ...(!index || second && index > 1 && index < rows - 1 ? [{ related_heading: bound(slot, "|head|", label("#text", 0, 1, look.heading)) }] : []),
        ...leaf,
      ])) },
      ...(hint && index ? [
        { tall: when(slot, has("|need|"), { ...place(0, 0, "100%", ROW + EXTRA), type: "panel" }) },
        { tall_above: when(slot - 1, has("|nneed|"), { ...place(0, 0, "100%", ROW + EXTRA), type: "panel" }) },
        { related_need: bound(slot, "|need|", label("#text", 13, ROW - 1, look.need)) },
        { press_need: when(slot, has("|need|"), press(ROW, EXTRA)) },
      ] : []),
    ]) };
  });
}

export type RelatedSetups = { campaignId: string; quest: Quest; setup: RelatedSetup }[];
export const relatedSetups = (config: QuestConfig, lang: LangPack): RelatedSetups => config.campaigns.flatMap(campaign => campaign.quests.flatMap(quest => {
  const setup = relatedSetup(campaign, quest, lang);
  return setup ? [{ campaignId: campaign.id, quest, setup }] : [];
}));

/** Section texts for one language; quest titles come from the same strings. */
export function addRelatedLanguage(strings: Record<string, string>, config: QuestConfig, setups: RelatedSetups, locale: SiteLocale) {
  if (!setups.length) return;
  strings[RELATED_KEYS.deps] = message(locale, "ui.related.deps");
  strings[RELATED_KEYS.secret] = "???";
  strings[RELATED_KEYS.quests] = message(locale, "ui.related");
  for (const { campaignId, quest, setup } of setups) {
    const campaign = config.campaigns.find(entry => entry.id === campaignId)!;
    for (const id of relatedNeeds(campaign, quest, setup)) {
      const title = campaign.quests.find(entry => entry.id === id)!.titleKey;
      strings[relatedNeedKey(campaignId, id)] = message(locale, "ui.related.need", { name: strings[title] ?? id });
    }
  }
}
