// The items in the pictures of recipes. docs/spec/guide-book.md
import * as server from "@minecraft/server";

/** Stands for an item whose add-on is missing. */
const MISSING = "minecraft:barrier";
const DELIVERY = { "minecraft:potion": "consume", "minecraft:splash_potion": "thrownsplash", "minecraft:lingering_potion": "thrownlingering" };
const bare = id => id.replace(/^minecraft:/, "").replaceAll("_", "").toLowerCase();

/** A filled bottle, in versions of the game that can make one. */
function bottle({ id, potion }) {
  try {
    const { Potions } = server;
    const effect = Potions.getAllEffectTypes().find(type => bare(type.id) === bare(potion));
    const delivery = Potions.getAllDeliveryTypes().find(type => bare(type.id) === DELIVERY[id]);
    const stack = effect && delivery && Potions.resolve(effect, delivery);
    return stack?.typeId === id ? stack : undefined;
  } catch {
    return undefined;
  }
}

/** `item` is one turn of a slot: an item, its number and its names. Nothing leaves the slot empty. */
export function itemStack(item) {
  if (!item) return undefined;
  const filled = item.potion && bottle(item);
  let stack = filled;
  try { stack ??= new server.ItemStack(item.id); } catch { stack = new server.ItemStack(MISSING); }
  stack.amount = Math.min(item.count ?? 1, stack.maxAmount);
  // A bottle that could not be filled says at least what should be in it.
  const name = item.name ?? (filled ? undefined : item.bottle);
  if (name) stack.nameTag = "\u00a7r%" + name;
  return stack;
}
