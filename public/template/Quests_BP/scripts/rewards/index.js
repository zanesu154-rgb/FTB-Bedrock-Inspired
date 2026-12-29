import { playQuestSound } from "../ui/toast.js";
import { ItemStack } from "@minecraft/server";
import { inventory } from "../conditions/index.js";
import { layouts } from "../generated/layout.js";
import { transact } from "../progress/store.js";
// @edit-begin
import { originalOf } from "../edit/store.js";
// @edit-end
// @score-begin
import { addScore } from "../bounty/index.js";
// @score-end

// @bundle-begin
function bundleStack(itemId) {
  // Only skip unavailable item types. Inventory and spawn errors must still
  // reach the normal pending-receipt path to prevent replaying a partial grant.
  try {
    return new ItemStack(itemId);
  } catch (error) {
    console.warn(`[TZGQ] Skipping bundle item ${itemId}: ${error}`);
  }
}

// @bundle-end
function giveItemSafely(player, itemId, count/*@bundle*/, overflow/*@end*/) {
  const container = inventory(player);
  const template = /*@bundle*/overflow ? bundleStack(itemId) : /*@end*/new ItemStack(itemId);
// @bundle-begin
  if (!template) return;
// @bundle-end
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
// @bundle-begin
    if (overflow) {
      overflow.dropped += dropped;
      return;
    }
// @bundle-end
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

function grantLeaf(player, reward/*@bundle*/, overflow/*@end*/) {
// @bundle-begin
  if (reward.type === "bundle") {
    const totals = { dropped: 0 };
    for (const item of reward.items) {
      grantLeaf(player, { type: "item", itemId: item.itemId, count: item.count }, totals);
    }
    if (totals.dropped && player.isValid !== false) {
      player.sendMessage?.({ translate: "tzgq.ui.overflow_dropped", with: [String(totals.dropped)] });
    }
    // The enclosing choice/pool receipt and reward_got belong to the bundle.
    return;
  }
// @bundle-end
  if (reward.type === "item") {
    if (typeof reward.count === "number") {
      giveItemSafely(player, reward.itemId, reward.count/*@bundle*/, overflow/*@end*/);
      return;
    }
    const [min, max, extra] = reward.count.split("-").map(Number);
    if (extra !== undefined || !Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 1 || max < min) {
      throw Error(`Invalid item reward count: ${reward.count}`);
    }
    const actualCount = min === max ? min : min + Math.floor(Math.random() * (max - min + 1));
    giveItemSafely(player, reward.itemId, actualCount/*@bundle*/, overflow/*@end*/);
    return actualCount;
  } else if (reward.type === "xp" && reward.unit === "points") player.addExperience(reward.amount);
  else if (reward.type === "xp" && reward.unit === "levels") player.addLevels(reward.amount);
// @score-begin
  else if (reward.type === "scoreboard") addScore(player, reward.objective, reward.amount);
// @score-end
  else if (reward.type === "command") {
    const tag = `tzgq_cmd_${Math.random().toString(36).slice(2, 10)}`;
    const cmd = reward.command.replace(/^\//, "");
    player.addTag(tag);
    try {
      return player.dimension.runCommand(`execute as @a[tag=${tag}] at @s run ${cmd}`);
    } finally {
      try { player.removeTag(tag); } catch {}
    }
  } else if (reward.type === "loot_table") {
    const loc = player.location;
    return player.dimension.runCommand(`loot spawn ${loc.x} ${loc.y} ${loc.z} loot "${reward.table}"`);
  } else throw Error(`Unknown reward: ${reward.type}`);
}

function markClaimedAt(quest, record) {
  if (quest.rewards.every(entry => Object.hasOwn(record.rewards, entry.id) && record.rewards[entry.id]?.state === "claimed")) {
    record.claimedAt = Date.now();
  }
}

function notifyGot(player, campaign, quest, reward, subIndex, subKind, actualCount) {
  if (player.isValid === false) return;
  const rewardIndex = /*@edit*/(quest.edited ? originalOf(quest) : /*@end*/quest/*@edit*/)/*@end*/.rewards.findIndex(entry => entry.id === reward.id);
  if (rewardIndex < 0) return;
  const detailId = quest.detailId ?? ((typeof layouts !== "undefined" && layouts?.[campaign?.id]?.[quest.chapterId]?.[quest.pageId]?.details?.[quest.id]) || quest.id);
  const key = `tzgq.detail.${detailId}.reward.${rewardIndex}.${subKind}.${subIndex}`;
  const received = actualCount === undefined ? { translate: key }
    : { translate: `${key}.received`, with: [String(actualCount)] };
  player.sendMessage?.({
    translate: "tzgq.ui.reward_got",
    with: { rawtext: [received] },
  });
}

// Commands commit before execution to prevent replay. A failed command must
// keep that receipt without emitting a success sound.
function rewardGranted(player, campaign, batch) {
  if (batch) batch.granted++;
  else if (campaign.sounds?.rewardClaimed) playQuestSound(player, campaign.sounds.rewardClaimed);
}

export function finishRewardBatch(player, campaign, batch) {
  if (batch.attempted && batch.attempted === batch.granted) rewardGranted(player, campaign);
}

export function claim(player, campaign, scope, quest, reward, snapshot, batch) {
  if (campaign.missingAddons?.(quest.chapterId)?.length) return "unavailable"; // @addons
  return transact(scope, campaign, quest, (record, save) => {
    if (!record.complete) return "unavailable";
    if (Object.hasOwn(record.rewards, reward.id)) return record.rewards[reward.id].state;
    if (reward.type === "choice") return "unavailable";
    if (batch) batch.attempted++;

    const recipient = { player: player.id, at: Date.now() };
    const logError = error => console.warn(`[TZGQ] Reward ${campaign.id}/${scope.id}/${quest.id}/${reward.id} for ${player.id}: ${error}`);

    if (reward.type === "command" || reward.type === "loot_table") {
      record.rewards[reward.id] = { state: "claimed", ...recipient };
      markClaimedAt(quest, record);
      save();
      try {
        if (grantLeaf(player, reward)?.successCount !== 0) rewardGranted(player, campaign, batch);
      } catch (error) {
        logError(error);
      }
      return "success";
    }

    if (reward.type === "random") {
      const pick = pickWeighted(reward.pool);
      const sub = reward.pool[pick].reward;
      record.rewards[reward.id] = { state: "pending", ...recipient, pick };
      save();
      let actualCount;
      if (sub.type === "command" || sub.type === "loot_table") {
        record.rewards[reward.id] = { state: "claimed", ...recipient, pick };
        markClaimedAt(quest, record);
        save();
        try {
          if (grantLeaf(player, sub)?.successCount !== 0) rewardGranted(player, campaign, batch);
        } catch (error) {
          logError(error);
        }
      } else {
        try {
          actualCount = grantLeaf(player, sub);
        } catch (error) {
          logError(error);
          return "pending";
        }
        record.rewards[reward.id] = { state: "claimed", ...recipient, pick };
        markClaimedAt(quest, record);
        save();
        rewardGranted(player, campaign, batch);
      }
      notifyGot(player, campaign, quest, reward, pick, "pool", actualCount);
      return "success";
    }

    if (reward.type !== "item" && reward.type !== "xp"/*@score*/ && reward.type !== "scoreboard"/*@end*/) {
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
    rewardGranted(player, campaign, batch);
    return "success";
  }, snapshot);
}

export function claimChoice(player, campaign, scope, quest, reward, optionIndex, snapshot) {
  if (campaign.missingAddons?.(quest.chapterId)?.length) return "unavailable"; // @addons
  return transact(scope, campaign, quest, (record, save) => {
    if (!record.complete) return "unavailable";
    if (Object.hasOwn(record.rewards, reward.id)) return record.rewards[reward.id].state;
    if (reward.type !== "choice" || !Number.isSafeInteger(optionIndex) || optionIndex < 0 || optionIndex >= reward.options.length) {
      return "unavailable";
    }

    const recipient = { player: player.id, at: Date.now() };
    const logError = error => console.warn(`[TZGQ] Choice reward ${campaign.id}/${scope.id}/${quest.id}/${reward.id}[${optionIndex}] for ${player.id}: ${error}`);
    const sub = reward.options[optionIndex];

    record.rewards[reward.id] = { state: "pending", ...recipient, choice: optionIndex };
    save();
    let actualCount;
    if (sub.type === "command" || sub.type === "loot_table") {
      record.rewards[reward.id] = { state: "claimed", ...recipient, choice: optionIndex };
      markClaimedAt(quest, record);
      save();
      try {
        if (grantLeaf(player, sub)?.successCount !== 0) rewardGranted(player, campaign);
      } catch (error) {
        logError(error);
      }
    } else {
      try {
        actualCount = grantLeaf(player, sub);
      } catch (error) {
        logError(error);
        return "pending";
      }
      record.rewards[reward.id] = { state: "claimed", ...recipient, choice: optionIndex };
      markClaimedAt(quest, record);
      save();
      rewardGranted(player, campaign);
    }
    notifyGot(player, campaign, quest, reward, optionIndex, "option", actualCount);
    return "success";
  }, snapshot);
}

export function autoClaim(player, campaign, scope, quest, snapshot) {
  if (campaign.missingAddons?.(quest?.chapterId)?.length) return 0; // @addons
  if (!quest?.autoClaim || !quest.rewards?.length || !player?.isValid) return 0;
  let claimed = 0;
  const batch = { attempted: 0, granted: 0 };
  for (const reward of quest.rewards) {
    if (!player.isValid) break;
    if (reward.type === "choice") continue;
    const record = snapshot.record(quest.id);
    if (Object.hasOwn(record.rewards, reward.id)) continue;
    let result;
    try {
      result = claim(player, campaign, scope, quest, reward, snapshot, batch);
    } catch (error) {
      console.warn(`[TZGQ] Auto-claim ${campaign.id}/${scope.id}/${quest.id}/${reward.id} for ${player.id}: ${error}`);
      break;
    }
    if (result === "success") claimed++;
    else break;
  }
  finishRewardBatch(player, campaign, batch);
  if (claimed > 0 && player.isValid) {
    player.sendMessage({ translate: "tzgq.ui.auto_claimed", with: { rawtext: [{ translate: quest.titleKey }] } });
  }
  return claimed;
}

