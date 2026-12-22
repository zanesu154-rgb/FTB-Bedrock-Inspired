import { BlockTypes, EntityTypes, ItemTypes, world } from "@minecraft/server";

// Keep probe indexes per manifest. Only collapse the names presented to players.
function labels(packs) {
  return [...new Set(packs.map(pack => {
    const { name, version } = pack.addon ?? pack;
    return version ? name + " · " + version.join(".") : name;
  }))];
}

function registered({ kind, id }) {
  try {
    switch (kind) {
      case "item": return ItemTypes.get(id) !== undefined;
      case "block": return BlockTypes.get(id) !== undefined;
      case "entity": return EntityTypes.get(id) !== undefined;
      case "dimension": world.getDimension(id); return true;
      default: return false;
    }
  } catch {
    return false;
  }
}

// One registry lookup per (kind, ID) per world, shared across campaigns and bounties.
// Only missing pack names are needed on the hot paths, never the registries.
export function installAddonChecks(campaigns, config) {
  const available = [];
  const pending = [];
  function attach(owner, requirements) {
    if (!requirements) return;
    const missing = new Map();
    for (const [id, { packs, probes }] of Object.entries(requirements)) {
      if (!probes.length) continue;
      // Do not allow an early event to credit a chapter before worldLoad.
      missing.set(id, labels(packs));
      pending.push({ id, packs, probes, missing });
    }
    owner.missingAddons = id => missing.get(id) ?? available;
  }
  for (const campaign of campaigns.values()) {
    campaign.missingChapterPolicy = config.missingChapterPolicy ?? "satisfied";
    attach(campaign, campaign.chapterRequirements);
  }
  for (const board of config.bounties ?? []) attach(board, config.bountyRequirements);

  world.afterEvents.worldLoad.subscribe(() => {
    const cache = new Map();
    for (const { id, packs, probes, missing } of pending) {
      const absent = new Set();
      for (const probe of probes) {
        const key = probe.kind + ":" + probe.id;
        if (!cache.has(key)) cache.set(key, registered(probe));
        if (!cache.get(key)) for (const index of probe.packs) absent.add(index);
      }
      if (absent.size) missing.set(id, labels([...absent].map(index => packs[index])));
      else missing.delete(id);
    }
    pending.length = 0;
  });
}
