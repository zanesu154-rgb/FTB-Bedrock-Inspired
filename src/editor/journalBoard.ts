import { BOUNTY_CAMPAIGN, boardRarities, bountyQuest, rarityInk, rarityRibbon } from "../schema/bounty";
import type { BountyBoard, QuestConfig } from "../schema/quest";

type Rarity = keyof typeof rarityInk;

/** Presents the authored bounties as a journal campaign, with one chapter per rarity, used or not. */
export function journalBoard(board: BountyBoard) {
  const offers = board.pools.flatMap(pool => pool.bounties);
  const used = boardRarities(board);
  const campaign: QuestConfig["campaigns"][number] = {
    id: BOUNTY_CAMPAIGN, titleKey: board.titleKey, progressMode: "solo",
    chapters: (Object.keys(rarityInk) as Rarity[]).map((rarity, order) => ({
      id: rarity, titleKey: "tzgq.ui.bounty_rarity_" + rarity, icon: board.icon, order, color: rarityRibbon[rarity],
      pages: [{ id: rarity, width: 350, height: 200 }],
    })),
    quests: offers.map(offer => ({ ...bountyQuest(offer), chapterId: offer.rarity ?? "common", pageId: offer.rarity ?? "common" })),
  };
  return {
    offers, campaign,
    view: {
      titleKey: board.titleKey,
      ribbons: used as readonly string[],
      ink: (rarity: string) => rarityInk[rarity as Rarity],
      note: (id: string) => {
        const offer = offers.find(entry => entry.id === id);
        if (!offer?.timeLimitMinutes && !offer?.noDeath) return undefined;
        return "tzgq.ui.bounty_extra_" + (offer.noDeath ? offer.timeLimitMinutes ? "both" : "no_death" : "timed");
      },
    },
  };
}
