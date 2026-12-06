import config from "./quests_config.js";

if (config.schemaVersion !== 1 && config.schemaVersion !== 2) {
  throw Error(`Unsupported quests_config schemaVersion: ${config.schemaVersion}`);
}

export const campaigns = new Map();
for (const campaign of config.campaigns) {
  const questsById = new Map();
  const kills = new Map();
  const successors = new Map();
  for (const quest of campaign.quests) {
    questsById.set(quest.id, quest);
    for (const dependency of quest.deps) {
      if (!successors.has(dependency)) successors.set(dependency, []);
      successors.get(dependency).push(quest);
    }
    for (const condition of quest.conditions.filter(condition => condition.type === "kill")) {
      if (!kills.has(condition.entityId)) kills.set(condition.entityId, []);
      kills.get(condition.entityId).push({ quest, condition });
    }
  }
  campaigns.set(campaign.id, {
    ...campaign, questsById, kills, successors,
    chapters: [...campaign.chapters].sort((left, right) => left.order - right.order)
  });
}
