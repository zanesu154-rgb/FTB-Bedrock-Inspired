export default {
  schemaVersion: 1,
  campaigns: [{
    id: "trail", titleKey: "tzgq.campaign.trail.title", progressMode: "solo",
    chapters: [
      { id: "start", titleKey: "tzgq.campaign.trail.start", icon: "book", order: 1,
        pages: [{ id: "route", width: 158, height: 120 }] },
      { id: "beyond", titleKey: "tzgq.campaign.trail.beyond", icon: "portal", order: 2,
        pages: [{ id: "expedition", width: 158, height: 120 }] }
    ],
    quests: [
      { id: "ready", chapterId: "start", pageId: "route", x: 36, y: 60,
        titleKey: "tzgq.campaign.trail.ready", descriptionKey: "tzgq.campaign.trail.ready_desc",
        icon: "book", shape: "milestone", deps: [], conditions: [{ id: "confirm", type: "checkmark" }], rewards: [] },
      { id: "supplies", chapterId: "start", pageId: "route", x: 112, y: 30,
        titleKey: "tzgq.campaign.trail.supplies", descriptionKey: "tzgq.campaign.trail.supplies_desc",
        icon: "wood", deps: ["ready"],
        conditions: [{ id: "planks", type: "collect", itemId: "minecraft:oak_planks", count: 4, consume: true }],
        rewards: [{ id: "torches", type: "item", itemId: "minecraft:torch", count: 8 }] },
      { id: "hunter", chapterId: "start", pageId: "route", x: 112, y: 91,
        titleKey: "tzgq.campaign.trail.hunter", descriptionKey: "tzgq.campaign.trail.hunter_desc",
        icon: "sword", deps: ["ready"],
        conditions: [{ id: "zombies", type: "kill", entityId: "minecraft:zombie", count: 2 }],
        rewards: [{ id: "xp", type: "xp", unit: "points", amount: 12 }] },
      { id: "nether", chapterId: "beyond", pageId: "expedition", x: 36, y: 60,
        titleKey: "tzgq.campaign.trail.nether", descriptionKey: "tzgq.campaign.trail.nether_desc",
        icon: "portal", deps: ["supplies", "hunter"], depMode: "any",
        conditions: [{ id: "visit", type: "reach_dimension", dimensionId: "minecraft:nether" }], rewards: [] },
      { id: "wastes", chapterId: "beyond", pageId: "expedition", x: 112, y: 60,
        titleKey: "tzgq.campaign.trail.wastes", descriptionKey: "tzgq.campaign.trail.wastes_desc",
        icon: "fire", deps: ["nether"],
        conditions: [{ id: "visit", type: "reach_biome", dimensionId: "minecraft:nether", biomeId: "minecraft:hell" },
          { id: "stone", type: "collect", itemId: "minecraft:netherrack", count: 4 }],
        rewards: [{ id: "xp", type: "xp", unit: "levels", amount: 1 }] }
    ]
  }, {
    id: "rangers", titleKey: "tzgq.campaign.rangers.title", progressMode: "team",
    chapters: [
      { id: "camp", titleKey: "tzgq.campaign.rangers.camp", icon: "book", order: 1,
        pages: [{ id: "briefing", width: 158, height: 120 }] }
    ],
    quests: [
      { id: "brief", chapterId: "camp", pageId: "briefing", x: 36, y: 60,
        titleKey: "tzgq.campaign.rangers.brief", descriptionKey: "tzgq.campaign.rangers.brief_desc",
        icon: "book", deps: [],
        conditions: [{ id: "confirm", type: "checkmark" }], rewards: [] },
      { id: "lighting", chapterId: "camp", pageId: "briefing", x: 112, y: 60,
        titleKey: "tzgq.campaign.rangers.lighting", descriptionKey: "tzgq.campaign.rangers.lighting_desc",
        icon: "wood", deps: ["brief"],
        conditions: [{ id: "coal", type: "collect", itemId: "minecraft:coal", count: 2 }],
        rewards: [{ id: "torches", type: "item", itemId: "minecraft:torch", count: 8 }] }
    ]
  }]
};
