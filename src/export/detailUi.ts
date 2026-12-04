import type { Quest } from "../schema/quest";
import type { LangPack } from "../schema/lang";
import type { UiControl } from "./jsonUi";
import { GENERATED_VANILLA_NAMES } from "../skin/vanilla-icons.generated";
import { VANILLA_ICONS } from "../skin/vanilla-icons";

export const DETAIL_SLOTS = 31;
export const DETAIL_LIMIT = 6;
export const DESCRIPTION_LIMIT = 240;
export const CHEST_UI_WARNING_BYTES = 1024 * 1024;
export const detailMarker = (id: string) => `|detail:${id}|panel:01|`;
const collection = "container_items";
const hover = { binding_type: "collection", binding_collection_name: collection, binding_name: "#hover_text" };
const details = { binding_type: "collection_details", binding_collection_name: collection, binding_condition: "once" };
export const hasTag = (tag: string) => `(not ((#hover_text - '${tag}') = #hover_text))`;
const view = (source_property_name: string, target_property_name = "#visible") => ({
  binding_type: "view", source_property_name, target_property_name,
});
const box = (x: number, y: number, w: number | string, h: number | string): UiControl => ({
  anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [w, h],
});
const image = (texture: string, alpha = 1): UiControl => ({
  ...box(0, 0, "100%", "100%"), type: "image", texture: `textures/tzgq/${texture}`, alpha,
});
const label = (text: string, x: number, y: number, w: number, h = 14): UiControl => ({
  ...box(x, y, w, h), type: "label", text, localize: true, layer: 3,
});
function gate(marker: string, slot: number, control: UiControl): UiControl {
  return { ...control, collection_index: slot, bindings: [details, hover, view(hasTag(marker))] };
}
function button(text: string, slot: number, x: number, y: number, width: number, marker?: string): UiControl {
  const control: UiControl = {
    ...box(x, y, width, 16), type: "collection_panel", collection_name: collection, layer: 6,
    controls: [
      { face: image("start_hover", 0.35) },
      { caption: { ...label(`tzgq.ui.${text}`, 1, 2, width - 2), text_alignment: "center" } },
      { press: {
        ...box(0, 0, width, 16), type: "button", collection_index: slot, layer: 5,
        bindings: [details], consume_hover_events: true, sound_name: "random.click", hover_control: "highlight",
        button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
          from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
        })),
        controls: [{ highlight: image("start_hover", 0.25) }],
      } },
    ],
  };
  return marker ? gate(marker, slot, control) : control;
}
const states = ["locked", "active", "claimable", "complete"];
const rewards = ["locked", "reward", "pending", "claimed"];

export function questDetailUi(quest: Quest, id: string, d: number): UiControl {
  const prefix = `tzgq.detail.${id}`;
  return gate(detailMarker(id), 0, {
    type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer: 60,
    controls: [
      { shield: image("chest_panel_shade", 0.7) },
      { body: {
        type: "collection_panel", collection_name: collection, size: [320, 230], layer: 2,
        controls: [
          { frame: image("start_canvas") },
          { heading: { ...label(quest.titleKey, 12, 6, 274), color: [0.16, 0.16, 0.16] } },
          { close: button("close", d, 280, 3, 36, "|enabled|") },
          ...states.map(state => ({ [`state_${state}`]: gate(`|${state}|`, d + 4, label(`tzgq.ui.${state}`, 14, 28, 290)) })),
          { description: { ...label(quest.descriptionKey, 14, 44, 292, 45), allow_clipping: false } },
          { goals: { ...label("tzgq.ui.detail_goals", 14, 89, 144), color: [0.05, 0.9, 0.9] } },
          { rewards: { ...label("tzgq.ui.detail_rewards", 163, 89, 144), color: [1, 0.65, 0.06] } },
          ...quest.conditions.slice(0, DETAIL_LIMIT).flatMap((condition, i) => {
            const y = 104 + i * 17;
            const slot = d + 5 + i;
            const progress = "(#hover_text - '§f' - '§o' - '§r' - '|done|' - '|pending|')";
            return [
              { [`condition_${i}`]: label(`${prefix}.condition.${i}`, 14, y, 79) },
              { [`count_${i}`]: {
                ...label("#text", 92, y, 53), localize: false, collection_index: slot,
                bindings: [details, hover, view(progress, "#text"), view(`(not ${hasTag("|pending|")})`)],
              } },
              { [`done_${i}`]: gate("|done|", slot, {
                ...box(142, y, 12, 12), type: "image", texture: "textures/tzgq/start_badge_complete", layer: 4,
              }) },
              { [`pending_${i}`]: gate("|pending|", slot, label("tzgq.ui.pending", 95, y, 64)) },
              ...(condition.type === "checkmark" || condition.type === "collect" && condition.consume
                ? [{ [`submit_${i}`]: button(condition.type === "checkmark" ? "confirm" : "submit", d + 17 + i, 124, y - 2, 34, "|enabled|") }]
                : []),
            ];
          }),
          ...quest.rewards.slice(0, DETAIL_LIMIT).flatMap((reward, i) => {
            const y = 104 + i * 17;
            const texture = reward.type === "item" ? VANILLA_ICONS[reward.itemId] : VANILLA_ICONS["minecraft:experience_bottle"];
            return [
              ...(texture ? [{ [`reward_icon_${i}`]: { ...box(163, y, 12, 12), type: "image", texture, layer: 3 } }] : []),
              { [`reward_${i}`]: label(`${prefix}.reward.${i}`, 177, y, 76) },
              ...rewards.map(state => ({ [`reward_${i}_${state}`]: gate(`|${state}|`, d + 11 + i, label(`tzgq.ui.${state}`, 254, y, 54)) })),
              { [`claim_${i}`]: button("claim", d + 23 + i, 254, y - 2, 54, "|enabled|") },
            ];
          }),
          { inspect: button("inspect", d + 1, 14, 208, 80, "|enabled|") },
          { back: button("back", d, 226, 208, 80, "|enabled|") },
          { confirmation: gate("|confirm|", d + 4, {
            type: "collection_panel", collection_name: collection, size: ["100%", "100%"], layer: 12,
            controls: [
              { dim: image("chest_panel_shade", 0.75) },
              { dialog: {
                type: "collection_panel", collection_name: collection, size: [210, 84], layer: 1,
                controls: [
                  { frame: image("start_canvas") },
                  ...["claim", "consume"].map(kind => ({ [kind]: gate(`|${kind}|`, d + 4, label(`tzgq.ui.${kind}_prompt`, 12, 35, 186)) })),
                  { accept: button("confirm", d + 29, 12, 61, 85) },
                  { cancel: button("back", d + 30, 110, 61, 85) },
                ],
              } },
            ],
          }) },
        ],
      } },
    ],
  });
}

const entityNames: Record<string, [string, string]> = {
  "minecraft:zombie": ["Zombie", "僵尸"],
  "minecraft:skeleton": ["Skeleton", "骷髅"],
  "minecraft:creeper": ["Creeper", "苦力怕"],
};
const biomeNames: Record<string, [string, string]> = {
  "minecraft:hell": ["Nether Wastes", "下界荒地"],
  "minecraft:nether_wastes": ["Nether Wastes", "下界荒地"],
  "minecraft:plains": ["Plains", "平原"],
  "minecraft:forest": ["Forest", "森林"],
};
const itemNames: Record<string, [string, string]> = {
  "minecraft:oak_planks": ["Oak Planks", "橡木木板"],
  "minecraft:torch": ["Torch", "火把"],
  "minecraft:coal": ["Coal", "煤炭"],
  "minecraft:netherrack": ["Netherrack", "下界岩"],
  "minecraft:book": ["Book", "书"],
};
const dimensionNames: Record<string, [string, string]> = {
  "minecraft:overworld": ["Overworld", "主世界"],
  "minecraft:nether": ["Nether", "下界"],
  "minecraft:the_end": ["The End", "末地"],
};

export function detailName(id: string, type: string) {
  const category = type === "collect" || type === "item" ? "item" : type === "kill" ? "entity" :
    type === "reach_biome" ? "biome" : "dimension";
  const generated = GENERATED_VANILLA_NAMES[`${category}/${id}`];
  if (generated) return [generated.en_US, generated.zh_CN];
  if (type === "collect" || type === "item") return VANILLA_ICONS[id] ? itemNames[id] : undefined;
  if (type === "kill") return entityNames[id];
  if (type === "reach_biome") return biomeNames[id];
  return dimensionNames[id];
}

export function detailLanguage(quests: { id: string; quest: Quest }[], lang: LangPack): LangPack {
  const result: LangPack = { en_US: { ...lang.en_US }, zh_CN: { ...lang.zh_CN } };
  for (const [index, locale] of (["en_US", "zh_CN"] as const).entries()) {
    const strings = result[locale];
    function format(key: string, args: string[]) {
      return (strings[key] ?? result.en_US[key] ?? key).replace(/%(\d+)/g, (match, n) => args[Number(n) - 1] ?? match);
    }
    for (const { id, quest } of quests) {
      const prefix = `tzgq.detail.${id}`;
      quest.conditions.forEach((entry, i) => {
        const target = "itemId" in entry ? entry.itemId : "entityId" in entry ? entry.entityId :
          "biomeId" in entry ? entry.biomeId : "dimensionId" in entry ? entry.dimensionId : "";
        const count = String("count" in entry ? entry.count : 1);
        strings[`${prefix}.condition.${i}`] = entry.textKey ? format(entry.textKey, [count]) :
          format(`tzgq.ui.${entry.type}`, [detailName(target, entry.type)?.[index] ?? target, count]);
      });
      quest.rewards.forEach((entry, i) => {
        const count = String(entry.type === "item" ? entry.count : entry.amount);
        strings[`${prefix}.reward.${i}`] = entry.textKey ? format(entry.textKey, [count]) :
          format(`tzgq.ui.${entry.type === "item" ? "item" : entry.unit}`,
            [entry.type === "item" ? detailName(entry.itemId, "item")?.[index] ?? entry.itemId : "", count]);
      });
    }
  }
  return result;
}
