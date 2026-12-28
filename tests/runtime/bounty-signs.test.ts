import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

const collect = { id: "a", type: "collect", itemId: "minecraft:iron_ingot", count: 8, consume: true };
const kill = { id: "b", type: "kill", count: 10 };

function setup(slot: Record<string, unknown>, conditions: object[], held = 0, offer: object = {}, more: object = {}) {
  const board = { state: { slots: [slot], nextRefresh: 6000 }, benefits: { slots: 1 }, tick: 0, reputation: 3 };
  const def = { id: "bounty", page: "", signs: true, slots: 1, maxActive: 1, metadataStart: 400, detailStart: 100, reroll: {}, ...more };
  const countInventory = vi.fn(() => new Map([["minecraft:iron_ingot", held]]));
  const { readyToSubmit, collectCount } = loadRuntime<{ readyToSubmit: unknown; collectCount: unknown }>("conditions/index.js", ["readyToSubmit", "collectCount"], {
    conditionState: (record: { conditions: Record<string, object> }, id: string) => record.conditions[id] ?? { count: 0, done: false },
  });
  const chest = loadRuntime<Record<"renderBountyBoard" | "pollBounty", (view: unknown, board?: unknown) => void>>("ui/chest.js", ["renderBountyBoard", "pollBounty"], {
    key: () => "prefs", ItemStack, bountyDefinitions: [def], bountyQuestId: () => "", formatCooldown: (ms: number) => `${ms / 1000}s`,
    readBountyBoard: () => board, countInventory, collectCount, readyToSubmit, activeBountyCampaign: () => undefined,
    bountyRerollStatus: () => ({ amount: 5, affordable: false, canReroll: false }),
    bountyOffer: (entry: unknown) => entry && ({ id: "hunt", ink: "dark", wood: "oak", urgency: "none", iconTexture: "textures/items/book", quest: { conditions }, ...offer }),
  });
  const view: { container: ReturnType<typeof mockContainer>; bounty?: object; [key: string]: unknown } =
    { container: mockContainer(500), player: { id: "p", getComponent: () => undefined }, bounty: { def } };
  chest.renderBountyBoard(view, board);
  const tag = (i: number) => view.container.getItem(i)?.nameTag;
  return { chest, view, board, tag, countInventory };
}

it.each([
  ["a timed offer", { state: "offered" }, [kill], 0, { timeLimitMinutes: 20 }, "|clock:30|", "1200s"],
  ["an ordinary offer", { state: "offered" }, [kill], 0, {}, "|plain|", undefined],
  ["kill progress", { state: "active", record: { conditions: { b: { count: 3 } } } }, [kill], 0, {}, "|plain|", "3/10"],
  ["items carried", { state: "active", record: { conditions: {} } }, [collect], 5, {}, "|plain|", "5/8"],
  ["several goals", { state: "active", record: { conditions: { b: { done: true } } } }, [collect, kill], 1, {}, "|plain|", "1/2"],
  ["everything carried", { state: "active", record: { conditions: {} } }, [collect], 9, {}, "|st:submit|", "tzgq.ui.bounty_hand_in"],
  ["time left", { state: "active", deadline: 200, record: { conditions: {} } }, [collect], 1, {}, "|clock:18|", "10s"],
  ["a finished bounty", { state: "ready", record: { conditions: {} } }, [kill], 0, {}, "|st:ready|", "tzgq.ui.bounty_claim_now"],
  ["time that ran out", { state: "failed", deadline: 0, record: { conditions: {} } }, [kill], 0, {}, "|st:failed|", "tzgq.ui.bounty_timed_out"],
  ["a death", { state: "failed", record: { conditions: {} } }, [kill], 0, {}, "|st:failed|", "tzgq.ui.bounty_lost"],
])("shows %s", (_, slot, conditions, held, offer, marker, text) => {
  const { tag } = setup({ instance: 1, bountyId: "hunt", ...slot }, conditions, held, offer);
  expect(tag(1)).toContain(marker);
  expect(tag(1)).toContain("|ink:dark|");
  expect(tag(400)).toBe(text && !text.startsWith("tzgq.") ? "§r" + text : text);
});

it("counts the inventory once until it changes, and keeps the price beside the refresh button", () => {
  const { chest, view, board, tag, countInventory } = setup({ instance: 1, bountyId: "hunt", state: "active", record: { conditions: {} } }, [collect], 2);
  chest.renderBountyBoard(view, board);
  expect(countInventory).toHaveBeenCalledTimes(1);
  expect(tag(19)).toBe("|disabled||need:5|");
});

it("leaves the board for the page behind it with the back button", () => {
  const { chest, view } = setup({ instance: 1, bountyId: "hunt", state: "offered" }, [kill]);
  view.chapter = { id: "chapter" };
  expect(view.container.getItem(30)).toBeTruthy();
  view.container.setItem(30, undefined);
  // The harness has no campaign to draw afterwards.
  expect(() => chest.pollBounty(view)).toThrow();
  expect(view.bounty).toBeUndefined();
});

it("tells the orders of the Blueprint skin their rarity and how many bounties are taken", () => {
  const { tag } = setup({ instance: 1, bountyId: "hunt", state: "active", record: { conditions: {} } }, [kill], 0, { rarity: "epic" }, { cards: true, maxActive: 2 });
  expect(tag(1)).toContain("|rar:epic|");
  expect(tag(30)).toBe("§r1/2");
  expect(tag(21)).toBeFalsy();
});
