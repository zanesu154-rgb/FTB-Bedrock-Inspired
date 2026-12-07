import { createProgressSnapshot, conditionState, markCondition, transact, unlocked } from "../progress/store.js";

export function inventory(player) {
  const container = player.getComponent("minecraft:inventory")?.container;
  if (!container) throw Error("Player inventory is unavailable");
  return container;
}

export function inspect(player, campaign, scope, dimensionsOnly = false, firstQuest, snapshot = createProgressSnapshot(scope, campaign)) {
  let counts;
  let biome;
  let queriedBiome = false;
  const queue = firstQuest ? [firstQuest] : [...campaign.quests];
  for (let index = 0; index < queue.length; index++) {
    const quest = queue[index];
    const completed = transact(scope, campaign, quest, (record, save) => {
      if (record.complete || !unlocked(scope, campaign, quest, snapshot)) return false;
      let changed = false;
      for (const condition of quest.conditions) {
        if (conditionState(record, condition.id).done) continue;
        let matches = false;
        if (condition.type === "reach_dimension") matches = player.dimension.id === condition.dimensionId;
        if (!dimensionsOnly && condition.type === "reach_biome" &&
          (!condition.dimensionId || player.dimension.id === condition.dimensionId)) {
          if (!queriedBiome) {
            queriedBiome = true;
            try {
              biome = player.dimension.getBiome(player.location)?.id;
            } catch {
              // Unloaded positions can be checked again on the next interaction.
            }
          }
          matches = biome === condition.biomeId;
        }
        if (!dimensionsOnly && condition.type === "collect" && !condition.consume) {
          if (!counts) {
            counts = new Map();
            const container = inventory(player);
            for (let slot = 0; slot < container.size; slot++) {
              const item = container.getItem(slot);
              if (item) counts.set(item.typeId, (counts.get(item.typeId) ?? 0) + item.amount);
            }
          }
          matches = (counts.get(condition.itemId) ?? 0) >= condition.count;
        }
        if (matches) {
          markCondition(record, quest, condition, condition.count ?? 1);
          changed = true;
        }
      }
      if (changed) save();
      return record.complete;
    }, snapshot);
    if (completed) queue.push(...(campaign.successors.get(quest.id) ?? []));
  }
}

export function creditKill(campaign, scope, entityId) {
  const snapshot = createProgressSnapshot(scope, campaign);
  const eligible = (campaign.kills.get(entityId) ?? []).filter(({ quest }) => unlocked(scope, campaign, quest, snapshot));
  for (const { quest, condition } of eligible) {
    transact(scope, campaign, quest, (record, save) => {
      const current = conditionState(record, condition.id);
      if (record.complete || current.done || !unlocked(scope, campaign, quest, snapshot)) return;
      markCondition(record, quest, condition, current.count + 1);
      save();
    }, snapshot);
  }
}

export function submit(player, campaign, scope, quest, condition, snapshot = createProgressSnapshot(scope, campaign)) {
  return transact(scope, campaign, quest, (record, save) => {
    const current = conditionState(record, condition.id);
    if (record.complete || current.done || !unlocked(scope, campaign, quest, snapshot)) return "unavailable";
    if (current.intent) return "pending";
    if (condition.type === "checkmark") {
      markCondition(record, quest, condition, 1);
      save();
      return "success";
    }
    if (condition.type !== "collect" || !condition.consume) return "unavailable";
    const container = inventory(player);
    const changes = [];
    let remaining = condition.count;
    for (let slot = 0; slot < container.size && remaining > 0; slot++) {
      const before = container.getItem(slot);
      if (before?.typeId !== condition.itemId) continue;
      const taken = Math.min(before.amount, remaining);
      const after = taken < before.amount ? before.clone() : undefined;
      if (after) after.amount -= taken;
      changes.push({ slot, before, after });
      remaining -= taken;
    }
    if (remaining) return "missing";
    record.conditions[condition.id] = {
      ...current, intent: { state: "pending", player: player.id, at: Date.now() }
    };
    save();
    const attempted = [];
    try {
      for (const change of changes) {
        attempted.push(change);
        container.setItem(change.slot, change.after);
      }
    } catch (error) {
      let restored = true;
      for (const change of attempted.reverse()) {
        try {
          container.setItem(change.slot, change.before);
        } catch {
          restored = false;
        }
      }
      console.warn(`[TZGQ] Submit ${campaign.id}/${scope.id}/${quest.id}/${condition.id}: ${error}`);
      if (!restored) return "pending";
      record.conditions[condition.id] = current;
      save();
      return "failed";
    }
    markCondition(record, quest, condition, condition.count);
    save();
    return "success";
  }, snapshot);
}
