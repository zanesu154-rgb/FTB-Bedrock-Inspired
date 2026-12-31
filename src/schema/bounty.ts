import type { Bounty, BountyBoard, BountyWood, Quest, QuestConfig } from "./quest";

export const BOUNTY_CAMPAIGN = "$bounty";
const BOUNTY_CHAPTER = "bounty";
/** Marker at the start of slot 0 while any board is open; `bountyPage` names the board. */
export const BOUNTY_PAGE = "|bounty_board:";
export const bountyPage = (index: number) => `${BOUNTY_PAGE}${index}|`;
/** Root control of a board. The first one keeps the name it had when a project had a single board. */
export const boardControl = (name: "tzgq_bounty_board" | "tzgq_journal_board", index: number) => index ? `${name}_${index}` : name;
export const BOARD_LIMIT = 8;
export const BOUNTY_SLOT_LIMIT = 8;
export const BOUNTY_DETAIL_LIMIT = 64;
export const BOUNTY_ACTION_SLOTS = 30;
export const BOUNTY_METADATA_SLOTS = BOUNTY_SLOT_LIMIT * 2;

const defaultWood = { common: "oak", uncommon: "bamboo", rare: "warped", epic: "mangrove", legend: "crimson" } as const;

export function bountyWood(bounty: Bounty): BountyWood {
  return bounty.sign ?? defaultWood[bounty.rarity ?? "common"];
}

export function bountyUrgency(bounty: Bounty) {
  return bounty.noDeath || bounty.wanted ? "red" : bounty.timeLimitMinutes ? "orange" : "none";
}

export function bountyQuest(bounty: Bounty): Quest {
  return {
    id: bounty.id, chapterId: BOUNTY_CHAPTER, pageId: BOUNTY_CHAPTER, x: 40, y: 40,
    titleKey: bounty.titleKey, descriptionKey: bounty.descriptionKey, icon: bounty.icon,
    shape: "square", deps: [], conditions: bounty.conditions, rewards: bounty.rewards,
    ...(bounty.recipes ? { recipes: bounty.recipes } : {}),
    ...(bounty.structures ? { structures: bounty.structures } : {}),
    ...(bounty.toast ? { toast: bounty.toast } : {}),
  };
}

export function boardSlots(board: BountyBoard) {
  return board.slots + (board.reputation?.unlocks.reduce((total, entry) => total + (entry.slots ?? 0), 0) ?? 0);
}

export function bountyArtConfig(config: QuestConfig): QuestConfig {
  const boards = config.bounties;
  if (!boards?.length) return config;
  return {
    ...config, campaigns: [...config.campaigns, {
      id: BOUNTY_CAMPAIGN, progressMode: "solo", titleKey: boards[0].titleKey,
      quests: boards.flatMap(board => board.pools.flatMap(pool => pool.bounties.map(bountyQuest))),
      chapters: boards.map((board, index) => ({ id: index ? `${BOUNTY_CHAPTER}_${index}` : BOUNTY_CHAPTER, titleKey: board.titleKey, icon: board.icon, order: index + 1,
        pages: [{ id: BOUNTY_CHAPTER, width: 350, height: 200 }] })),
    }],
  };
}

export const bountyDetailId = (id: string) => `bty_${id}`;

export const bountyToastId = (sequence: number) => `b${String(sequence).padStart(4, "0")}`;

/** Rarity names on journal paper. The chat colours used elsewhere are too light to read there. */
export const rarityInk = {
  common: "#5F5548", uncommon: "#7C7400", rare: "#1A7F86", epic: "#9B2FA0", legend: "#A8580B",
} as const;

/** Bookmark colours, matching the chat colours of each rarity. */
export const rarityRibbon = { common: "#FFFFFF", uncommon: "#FFFF55", rare: "#55FFFF", epic: "#FF55FF", legend: "#FFAA00" } as const;

export function boardRarities(board: BountyBoard) {
  const used = new Set(board.pools.flatMap(pool => pool.bounties.map(b => b.rarity ?? "common")));
  return (["common", "uncommon", "rare", "epic", "legend"] as const).filter(r => used.has(r));
}
