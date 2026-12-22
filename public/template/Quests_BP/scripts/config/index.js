import config from "./quests_config.js";
export const bountyDefinitions = config.bounties ?? [];

if (config.schemaVersion !== 1 && config.schemaVersion !== 2) {
  throw Error(`Unsupported quests_config schemaVersion: ${config.schemaVersion}`);
}

const POLL_TYPES = new Set(["reach_height", "reach_area", "has_tag", "scoreboard"]);

export function indexCampaignEvents(quests, campaign) {
  const events = new Map();
  const kills = new Map();
  const killFamilies = new Set();
  const pollConditions = [];
  const scriptEvents = [];
  let hasCollect = false;
  let hasSubmit = false;
  const add = (key, entry) => {
    if (!events.has(key)) events.set(key, []);
    events.get(key).push(entry);
  };
  for (const quest of quests) {
    const chapter = campaign?.chapters?.find(entry => entry.id === quest.chapterId);
    const mode = quest.lockedProgress ?? chapter?.lockedProgress ?? campaign?.lockedProgress ?? "complete";
    for (const condition of quest.conditions) {
      const entry = { quest, condition, mode };
      const ids = Array.isArray(condition.ids) && condition.ids.length ? condition.ids : undefined;
// @breed-begin
      if (condition.type === "breed") {
        for (const id of ids ?? [condition.entityId ?? "*"]) add(`breed:${id}`, entry);
        continue;
      }
// @breed-end
// @tame-begin
      if (condition.type === "tame") {
        for (const id of ids ?? [condition.entityId ?? "*"]) add(`tame:${id}`, entry);
        continue;
      }
// @tame-end
      if (condition.type === "kill") {
        if (condition.entityId) {
          for (const entityId of ids ?? [condition.entityId]) {
            add(`kill:${entityId}`, entry);
            if (!kills.has(entityId)) kills.set(entityId, []);
            kills.get(entityId).push(entry);
          }
        } else if (condition.family) {
          add(`kill_family:${condition.family}`, entry);
          killFamilies.add(condition.family);
        }
      } else if (condition.type === "break_block" || condition.type === "place_block") {
        for (const blockId of ids ?? [condition.blockId]) add(`${condition.type}:${blockId}`, entry);
      } else if (condition.type === "interact_entity") {
        for (const entityId of ids ?? [condition.entityId]) add(`interact_entity:${entityId}`, entry);
      } else if (condition.type === "use_item") {
        for (const itemId of ids ?? [condition.itemId]) add(`use_item:${itemId}`, entry);
        if (condition.itemTag) add(`use_item:#${condition.itemTag}`, entry);
      } else if (condition.type === "script_event") {
        add(`script_event:${condition.eventId}`, entry);
        scriptEvents.push(entry);
      } else if (POLL_TYPES.has(condition.type)) {
        pollConditions.push(entry);
      } else if (condition.type === "collect" && !condition.consume) {
        hasCollect = true;
        pollConditions.push(entry);
      } else if (condition.type === "collect" && condition.consume) {
        hasSubmit = true;
      }
    }
  }
  return { events, kills, killFamilies, pollConditions, scriptEvents, hasCollect, hasSubmit };
}

export const campaigns = new Map();
for (const campaign of config.campaigns) {
  const questsById = new Map();
  const successors = new Map();
  for (const quest of campaign.quests) {
    questsById.set(quest.id, quest);
    for (const dependency of quest.deps) {
      if (!successors.has(dependency)) successors.set(dependency, []);
      successors.get(dependency).push(quest);
    }
  }
  const { events, kills, killFamilies, pollConditions, scriptEvents, hasCollect, hasSubmit } = indexCampaignEvents(campaign.quests, campaign);
  campaigns.set(campaign.id, {
    ...campaign, sounds: config.sounds, questsById, events, kills, killFamilies, pollConditions, scriptEvents, hasCollect, hasSubmit, successors,
    chapters: [...campaign.chapters].sort((left, right) => left.order - right.order)
  });
}
