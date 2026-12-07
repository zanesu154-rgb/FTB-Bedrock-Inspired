import { ItemStack } from "@minecraft/server";
import { inventory } from "../conditions/index.js";
import { transact } from "../progress/store.js";

function planItems(player, reward) {
  const container = inventory(player);
  const item = new ItemStack(reward.itemId);
  const changes = [];
  let remaining = reward.count;
  const empty = [];
  for (let slot = 0; slot < container.size && remaining > 0; slot++) {
    const previous = container.getItem(slot);
    if (!previous) {
      empty.push(slot);
      continue;
    }
    if (!previous.isStackableWith(item)) continue;
    const amount = Math.min(remaining, previous.maxAmount - previous.amount);
    if (!amount) continue;
    previous.amount += amount;
    changes.push([slot, previous]);
    remaining -= amount;
  }
  for (const slot of empty) {
    if (!remaining) break;
    const stack = item.clone();
    stack.amount = Math.min(item.maxAmount, remaining);
    changes.push([slot, stack]);
    remaining -= stack.amount;
  }
  if (remaining) return;
  return () => {
    for (const [slot, stack] of changes) container.setItem(slot, stack);
  };
}

export function claim(player, campaign, scope, quest, reward, snapshot) {
  return transact(scope, campaign, quest, (record, save) => {
    if (!record.complete) return "unavailable";
    if (Object.hasOwn(record.rewards, reward.id)) return record.rewards[reward.id].state;
    let grant;
    if (reward.type === "item") grant = planItems(player, reward);
    else if (reward.type === "xp" && reward.unit === "points") grant = () => player.addExperience(reward.amount);
    else if (reward.type === "xp" && reward.unit === "levels") grant = () => player.addLevels(reward.amount);
    else throw Error(`Unknown reward: ${reward.type}/${reward.id}`);
    if (!grant) return "full";

    const recipient = { player: player.id, at: Date.now() };
    record.rewards[reward.id] = { state: "pending", ...recipient };
    save();
    try {
      grant();
    } catch (error) {
      console.warn(`[TZGQ] Reward ${campaign.id}/${scope.id}/${quest.id}/${reward.id} for ${player.id}: ${error}`);
      return "pending";
    }
    record.rewards[reward.id] = { state: "claimed", ...recipient };
    save();
    return "success";
  }, snapshot);
}
