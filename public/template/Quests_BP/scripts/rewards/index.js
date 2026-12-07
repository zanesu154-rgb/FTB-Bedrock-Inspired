import { ItemStack } from "@minecraft/server";
import { inventory } from "../conditions/index.js";
import { transact } from "../progress/store.js";

function giveItemSafely(player, itemId, count) {
  const container = inventory(player);
  const template = new ItemStack(itemId);
  const maxStack = template.maxAmount ?? 64;
  let remaining = count;
  const empty = [];
  for (let slot = 0; slot < container.size && remaining > 0; slot++) {
    const previous = container.getItem(slot);
    if (!previous) {
      empty.push(slot);
      continue;
    }
    if (!previous.isStackableWith?.(template)) continue;
    const limit = previous.maxAmount ?? maxStack;
    const add = Math.min(remaining, limit - previous.amount);
    if (add <= 0) continue;
    previous.amount += add;
    container.setItem(slot, previous);
    remaining -= add;
  }
  for (const slot of empty) {
    if (remaining <= 0) break;
    const stack = typeof template.clone === "function" ? template.clone() : new ItemStack(itemId);
    stack.amount = Math.min(maxStack, remaining);
    container.setItem(slot, stack);
    remaining -= stack.amount;
  }
  if (remaining > 0) {
    const dropped = remaining;
    const loc = player.location;
    const dropPos = { x: loc.x, y: loc.y + 0.5, z: loc.z };
    while (remaining > 0) {
      const stack = typeof template.clone === "function" ? template.clone() : new ItemStack(itemId);
      stack.amount = Math.min(maxStack, remaining);
      player.dimension.spawnItem(stack, dropPos);
      remaining -= stack.amount;
    }
    if (player.isValid !== false) {
      player.sendMessage?.({ translate: "tzgq.ui.overflow_dropped", with: [String(dropped)] });
    }
  }
}

function pickWeighted(pool) {
  let total = 0;
  for (const entry of pool) total += entry.weight;
  let roll = Math.random() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= pool[i].weight;
    if (roll < 0) return i;
  }
  return pool.length - 1;
}

function grantLeaf(player, reward) {
  if (reward.type === "item") giveItemSafely(player, reward.itemId, reward.count);
  else if (reward.type === "xp" && reward.unit === "points") player.addExperience(reward.amount);
  else if (reward.type === "xp" && reward.unit === "levels") player.addLevels(reward.amount);
  else if (reward.type === "command") player.runCommand(reward.command);
  else if (reward.type === "loot_table") player.runCommand(`loot spawn ~ ~ ~ loot "${reward.table}"`);
  else throw Error(`Unknown reward: ${reward.type}`);
}

function markClaimedAt(quest, record) {
  if (quest.rewards.every(entry => Object.hasOwn(record.rewards, entry.id) && record.rewards[entry.id]?.state === "claimed")) {
    record.claimedAt = Date.now();
  }
}

function notifyGot(player, quest, reward, pick) {
  if (player.isValid === false) return;
  const rewardIndex = quest.rewards.findIndex(entry => entry.id === reward.id);
  if (rewardIndex < 0) return;
  player.sendMessage?.({
    translate: "tzgq.ui.reward_got",
    with: { rawtext: [{ translate: `tzgq.detail.${quest.id}.reward.${rewardIndex}.pool.${pick}` }] },
  });
}

export function claim(player, campaign, scope, quest, reward, snapshot) {
  return transact(scope, campaign, quest, (record, save) => {
    if (!record.complete) return "unavailable";
    const prev = Object.hasOwn(record.rewards, reward.id) ? record.rewards[reward.id] : undefined;
    if (prev?.state === "claimed") return "claimed";
    if (prev && prev.state !== "pending") return prev.state;

    const recipient = { player: player.id, at: Date.now() };
    const logError = error => console.warn(`[TZGQ] Reward ${campaign.id}/${scope.id}/${quest.id}/${reward.id} for ${player.id}: ${error}`);

    if (reward.type === "command" || reward.type === "loot_table") {
      record.rewards[reward.id] = { state: "claimed", ...recipient };
      markClaimedAt(quest, record);
      save();
      try {
        grantLeaf(player, reward);
      } catch (error) {
        logError(error);
      }
      return "success";
    }

    if (reward.type === "random") {
      const pick = Number.isSafeInteger(prev?.pick) && prev.pick >= 0 && prev.pick < reward.pool.length
        ? prev.pick : pickWeighted(reward.pool);
      const sub = reward.pool[pick].reward;
      record.rewards[reward.id] = { state: "pending", ...recipient, pick };
      save();
      if (sub.type === "command" || sub.type === "loot_table") {
        record.rewards[reward.id] = { state: "claimed", ...recipient, pick };
        markClaimedAt(quest, record);
        save();
        try {
          grantLeaf(player, sub);
        } catch (error) {
          logError(error);
        }
      } else {
        try {
          grantLeaf(player, sub);
        } catch (error) {
          logError(error);
          return "pending";
        }
        record.rewards[reward.id] = { state: "claimed", ...recipient, pick };
        markClaimedAt(quest, record);
        save();
      }
      notifyGot(player, quest, reward, pick);
      return "success";
    }

    if (reward.type !== "item" && reward.type !== "xp") {
      throw Error(`Unknown reward: ${reward.type}/${reward.id}`);
    }

    record.rewards[reward.id] = { state: "pending", ...recipient };
    save();
    try {
      grantLeaf(player, reward);
    } catch (error) {
      logError(error);
      return "pending";
    }
    record.rewards[reward.id] = { state: "claimed", ...recipient };
    markClaimedAt(quest, record);
    save();
    return "success";
  }, snapshot);
}

export function autoClaim(player, campaign, scope, quest, snapshot) {
  if (!quest?.autoClaim || !quest.rewards?.length || !player?.isValid) return 0;
  let claimed = 0;
  for (const reward of quest.rewards) {
    if (!player.isValid) break;
    const record = snapshot.record(quest.id);
    if (record.rewards[reward.id]?.state === "claimed") continue;
    let result;
    try {
      result = claim(player, campaign, scope, quest, reward, snapshot);
    } catch (error) {
      console.warn(`[TZGQ] Auto-claim ${campaign.id}/${scope.id}/${quest.id}/${reward.id} for ${player.id}: ${error}`);
      break;
    }
    if (result === "success") claimed++;
    else break;
  }
  if (claimed > 0 && player.isValid) {
    player.sendMessage({ translate: "tzgq.ui.auto_claimed", with: { rawtext: [{ translate: quest.titleKey }] } });
  }
  return claimed;
}

