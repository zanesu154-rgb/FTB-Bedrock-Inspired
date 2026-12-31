import { readFileSync } from "node:fs";
import { blockScript, relatedScript } from "../../src/export/mcaddon";

// Execute the actual exported runtime with Bedrock dependencies supplied by the test.
export function loadRuntime<T>(path: string, exports: string[], dependencies: Record<string, unknown>, transform = (source: string) => relatedScript(source, false)): T {
  if (path === "ui/chest.js") {
    const helpers = loadRuntime<Record<string, unknown>>("progress/store.js",
      ["chapterForScope", "cooldownRemainingMs", "createProgressSnapshot", "forgetProgressRevision", "progressRevision", "questVisibility", "requiredQuest", "rollAllRepeatables", "rollRepeatable"], { world: dependencies.world });
    if (dependencies.recordFor && !dependencies.createProgressSnapshot) {
      const create = helpers.createProgressSnapshot as (...args: unknown[]) => unknown;
      const recordFor = dependencies.recordFor;
      helpers.createProgressSnapshot = (scope: unknown, campaign: unknown) => create(scope, campaign, recordFor);
    }
    const slots = loadRuntime<Record<string, unknown>>("ui/chestSlots.js", ["modalStatusSlot"], {});
    dependencies = { system: { currentTick: 0 }, modalStart: 0, pinStatus: () => undefined, pinnedQuests: () => [], JOURNAL_SLOT_DEBUG: false, JOURNAL_WIDE: {}, ...helpers, ...slots, ...dependencies };
  }
  if (["ui/chest.js", "main.js"].includes(path)) {
    const nothing = () => undefined;
    dependencies = { isEditing: () => false, mayEdit: () => false, openEditor: nothing, drawCodes: nothing, newCodes: nothing, pressCodes: nothing, decorateDetail: nothing, titledRow: (text: string) => text, titledPin: nothing, aimedQuest: nothing, takeAimedQuest: nothing, bookHeld: nothing, bookPutAway: nothing, useWhileSneaking: nothing,
      describeBook: nothing, forgetBookUse: nothing, openSearch: nothing, tellBookUse: nothing, ...dependencies };
  }
  if (["ui/chest.js", "ui/chestDetail.js"].includes(path)) {
    const lottery = loadRuntime<Record<string, unknown>>("ui/lottery.js",
      ["LOTTERY_SUB", "LOTTERY_SPIN_TICKS", "LOTTERY_RARITIES", "lotteryBigWin", "lotteryDistance", "lotteryFrame", "lotteryTag"], {});
    dependencies = { ...lottery, ...dependencies };
  }
  if (["ui/chest.js", "main.js", "conditions/pollCore.js"].includes(path)) {
    // Pure any-of helpers from the conditions module; tests can still override them.
    const anyOf = loadRuntime<Record<string, unknown>>("conditions/index.js", ["collectCount", "itemEventKeys", "eventPlace"], {});
    dependencies = { ...anyOf, ...dependencies };
  }
  const source = blockScript(transform(readFileSync(new URL(`../../public/template/Quests_BP/scripts/${path}`, import.meta.url), "utf8")), "blocks" in dependencies)
    .replace(/^import .*;$/gm, "").replace(/^export /gm, "");
  return new Function(...Object.keys(dependencies), `${source}\nreturn { ${exports.join(", ")} };`)(
    ...Object.values(dependencies),
  ) as T;
}

export class ItemStack {
  nameTag?: string;
  constructor(public typeId: string, public amount: number) {}
}

export function mockContainer(size: number) {
  const items: (ItemStack | undefined)[] = [];
  return {
    size,
    getItem: (index: number) => items[index],
    setItem: (index: number, item?: ItemStack) => { items[index] = item; },
  };
}
