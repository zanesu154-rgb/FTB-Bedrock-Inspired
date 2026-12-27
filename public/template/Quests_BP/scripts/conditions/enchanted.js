// Installed only for books containing enchanted_item (docs/spec/enchanted-item-condition.md).
// Looks at the inventory, the worn armor and the offhand. Nothing is taken or changed.
import { system, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { activeBountyCampaign } from "../bounty/index.js";
import { completeCondition, inventory, itemMatches } from "./index.js";
import { conditionState, createProgressSnapshot, rollRepeatable, scopeFor } from "../progress/store.js";

const PERIOD = 20;
const WORN = ["Head", "Chest", "Legs", "Feet", "Offhand"];
const SLOTS = {
  weapon: ["Sword", "Axe", "Bow", "Crossbow", "Spear", "MeleeSpear"],
  armor: ["ArmorHead", "ArmorTorso", "ArmorLegs", "ArmorFeet"],
  tool: ["Pickaxe", "Shovel", "Axe", "Hoe", "Shears", "FishingRod"],
};
// In game the enchantment slots did not identify swords and armor, so item tags and names count as well.
const TAGS = {
  weapon: ["sword", "axe", "spear", "trident"],
  armor: ["armor"],
  tool: ["pickaxe", "shovel", "axe", "hoe", "shears"],
};
const NAMES = {
  weapon: /[:_](?:sword|axe|bow|crossbow|trident|spear|mace)$/,
  armor: /[:_](?:helmet|chestplate|leggings|boots)$/,
  tool: /[:_](?:pickaxe|shovel|axe|hoe|shears|fishing_rod)$/,
};
const BOOK = "minecraft:enchanted_book";

function indexEnchanted(campaign) {
  return campaign.quests.flatMap(quest => quest.conditions
    .filter(condition => condition.type === "enchanted_item")
    .map(condition => ({ quest, condition })));
}

const plain = slot => String(slot).toLowerCase().replace(/[^a-z]/g, "");

function isKind({ stack, slots }, kind) {
  if (NAMES[kind].test(stack.typeId) || slots.some(slot => SLOTS[kind].some(known => plain(known) === plain(slot)))) return true;
  try {
    return TAGS[kind].some(name => stack.hasTag("minecraft:is_" + name));
  } catch {
    return false;
  }
}

/** Enchantment names come with or without their namespace. */
const full = id => id.includes(":") ? id : "minecraft:" + id;

function readItem(stack) {
  if (!stack) return [];
  try {
    const component = stack.getComponent("minecraft:enchantable");
    const levels = new Map(component?.getEnchantments().map(({ type, level }) => [full(typeof type === "string" ? type : type.id), level]));
    if (!levels.size) return [];
    let slots = [];
    try { slots = [...component.slots ?? []]; } catch { /* Tags and names are left. */ }
    return [{ stack, levels, slots }];
  } catch {
    return [];
  }
}

function enchantedItems(player) {
  const found = [];
  const container = inventory(player);
  for (let slot = 0; slot < container.size; slot++) found.push(...readItem(container.getItem(slot)));
  const equipment = player.getComponent("minecraft:equippable");
  for (const slot of WORN) {
    try { found.push(...readItem(equipment?.getEquipment(slot))); } catch { /* This slot cannot be read now. */ }
  }
  return found;
}

function rightKind(item, condition) {
  const { stack } = item;
  if (condition.itemId) return itemMatches(condition, stack);
  // A book holds an enchantment; it is not enchanted gear.
  if (stack.typeId === BOOK) return false;
  return !SLOTS[condition.target] || isKind(item, condition.target);
}

function rightEnchantments({ levels }, { enchantments, match }) {
  if (!enchantments?.length) return true;
  const has = need => (levels.get(need.id) ?? 0) >= need.level;
  return match === "any" ? enchantments.some(has) : enchantments.every(has);
}

export function countEnchanted(items, condition) {
  return items.filter(item => rightKind(item, condition) && rightEnchantments(item, condition)).length;
}

export function startEnchanted(pollEligibility) {
  const books = [...campaigns.values()].map(campaign => ({ campaign, entries: indexEnchanted(campaign) }))
    .filter(book => book.entries.length);
  const pending = new Map();
  let nextRound = 0;

  function process(player) {
    const active = activeBountyCampaign(player);
    const list = active ? [...books, { ...active, entries: indexEnchanted(active.campaign) }] : books;
    let items;
    for (const { campaign, entries, scope: bountyScope } of list) {
      if (!entries.length) continue;
      const scope = bountyScope ?? scopeFor(player, campaign);
      if (!scope) continue;
      const snapshot = createProgressSnapshot(scope, campaign);
      for (const { quest, condition } of entries) {
        if (campaign.missingAddons?.(quest.chapterId)?.length) continue; // @addons
        rollRepeatable(scope, campaign, quest, snapshot);
        const record = snapshot.record(quest.id);
        if (record.complete || conditionState(record, condition.id).done ||
            pollEligibility(scope, campaign, quest, snapshot) === "skip") continue;
        // One look at the player's items serves all conditions.
        items ??= enchantedItems(player);
        if (countEnchanted(items, condition) >= condition.count) completeCondition(player, campaign, scope, quest, condition, snapshot);
      }
    }
  }

  system.runInterval(() => {
    const tick = system.currentTick;
    if (tick >= nextRound) {
      nextRound = tick + PERIOD;
      for (const player of world.getAllPlayers()) pending.set(player.id, player);
    }
    // One player per tick.
    const job = pending.entries().next().value;
    if (!job) return;
    pending.delete(job[0]);
    try {
      if (job[1].isValid) process(job[1]);
    } catch (error) {
      console.warn(`[TZGQ] Enchanted item poll: ${error}`);
    }
  }, 1);
}
