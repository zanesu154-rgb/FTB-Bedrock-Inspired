import { lotteryTag } from "./lottery.js";

/**
 * Progress numbers in the detail: 1000 and up as k (millions as m) with one decimal, cut rather
 * than rounded, so 1950/2000 reads 1.9k/2k and never looks finished early.
 */
export function compactCount(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) < 1000) return String(value);
  const [unit, size] = Math.abs(value) >= 1e6 ? ["m", 1e6] : ["k", 1e3];
  const tenths = Math.trunc(value / (size / 10));
  return `${tenths % 10 === 0 ? tenths / 10 : (tenths / 10).toFixed(1)}${unit}`;
}

export function formatCooldown(ms) {
  const total = Math.max(1, Math.ceil(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const parts = [];
  if (hours) parts.push(`${hours}h`);
  if (minutes || hours) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join(" ");
}

// Entries 7-12 use slots after the pin slot; the first six keep theirs. Mirrors entrySlot in src/export/detailUi.ts.
const ENTRY_RANGES = [5, 11, 17, 23, 31];
const entrySlot = (base, index) => index < 6 ? base + index : 39 + ENTRY_RANGES.indexOf(base) * 6 + index - 6;

// Slot data and action selection are derived from the authoritative quest record.
export function detailSlots(quest, record, state, pending, itemCount = () => 0, cooldownMs = 0, scoreOf = () => undefined, choiceIndex, nav, lottery, bounty, pin/*@journal*/, journal = false/*@end*//*@exclusive*/, route = ""/*@end*/) {
  const slots = Array.from({ length: quest.conditions.length > 6 || quest.rewards.length > 6 ? 69 : 39 }, () => undefined);
  const data = (index, text) => { slots[index] = { text }; };
  const button = (index, kind, entry, extra) => {
    slots[index] = { text: "|enabled|", action: { kind, entry, ...extra } };
  };
  const choiceReward = Number.isInteger(choiceIndex) ? quest.rewards[choiceIndex] : undefined;
  const inChoice = choiceReward?.type === "choice" && record.complete && !Object.hasOwn(record.rewards, choiceReward.id);
  const lotteryReward = lottery && quest.rewards[lottery.rewardIndex];
  const inLottery = lotteryReward?.type === "random";
  // Arrows show whenever the panel is idle: active with targets, dark without (docs/spec/ftb-parity.md §3).
  const showNav = !bounty && !pending && !inChoice && !inLottery;
  const showPrev = showNav && Boolean(nav?.prev?.targets?.length);
  const showNext = showNav && Boolean(nav?.next?.targets?.length);
  const navTags = showNav ? `${showPrev ? "|nav_prev|" : "|no_prev|"}${showNext ? "|nav_next|" : "|no_next|"}` : "";
  if (inLottery) {
    const status = rewardStatus(record, state, lotteryReward);
    data(4, lotteryTag(lottery.rewardIndex, lottery.position, lottery.sub ?? 0, lottery.phase, {
      canSpin: !pending && status === "available", rarity: lotteryReward.pool[lottery.position]?.reward?.rarity,
    }));
    // Rolling cells: frame and icon texture paths for the entries around the pointer (slots 17–22).
    if (lottery.phase !== "idle" && lottery.art?.length) {
      for (let k = -2; k <= 3; k++) data(19 + k, lottery.art[((lottery.position + k) % lottery.art.length + lottery.art.length) % lottery.art.length]);
    }
  } else if (inChoice) {
    data(4, `|choice:${choiceIndex}|`);
  } else if (cooldownMs > 0 && !pending) {
    data(4, `|cooldown|${navTags}`);
    data(2, formatCooldown(cooldownMs));
  } else {
    data(4, `|${state}|${pending ? `confirm|${pending.kind}|` : navTags}`/*@exclusive*/ + route/*@end*/);
  }
  if (showPrev) {
    slots[3] = { text: "|enabled|", action: { kind: "nav_prev", targets: nav.prev.targets } };
  }
  if (showNext) {
    slots[37] = { text: "|enabled|", action: { kind: "nav_next", targets: nav.next.targets } };
  }
  quest.conditions.forEach((entry, i) => {
    const saved = Object.hasOwn(record.conditions, entry.id) ? record.conditions[entry.id] : { count: 0 };
    const consumes = entry.type === "collect" && entry.consume;
    const target = entry.count ?? 1;
    // Collect conditions show what the player carries now, consumed or not.
    const count = entry.type === "collect" && !saved.done && !saved.intent ? Math.min(target, itemCount(entry.itemId, entry)) : saved.count;
    const ready = state === "active" && !saved.done && !saved.intent &&
      (entry.type === "checkmark" || consumes && count >= target);
    data(entrySlot(5, i), saved.intent ? "|pending|" : saved.done ? "|done|" : ready ? "|ready|" : "|incomplete|");
    if (entry.type === "scoreboard") {
      const score = scoreOf(entry.objective);
      data(entrySlot(31, i), `${typeof score === "number" && Number.isFinite(score) ? compactCount(score) : "—"}/${compactCount(entry.min)}`);
    } else {
      data(entrySlot(31, i), `${compactCount(count)}/${compactCount(target)}`);
    }
// @journal-begin
    if (journal) {
      const fraction = entry.type === "scoreboard" ? (scoreOf(entry.objective) ?? 0) / entry.min : count / target;
      const level = saved.done ? 60 : fraction > 0 ? fraction < 1 ? Math.min(57, Math.max(3, 3 * Math.round(20 * fraction))) : 60 : 0;
      // The first letter picks the picture of the bar, "a" to "u" (journalBar.ts).
      slots[entrySlot(5, i)].text = String.fromCharCode(97 + level / 3) + slots[entrySlot(5, i)].text;
      // Item names render as white italic (§f§o); §r resets the count to the label's ink.
      slots[entrySlot(31, i)].text = "§r" + slots[entrySlot(31, i)].text;
      if (saved.done) slots[entrySlot(5, i)].text += "|show_done|";
      else {
        slots[entrySlot(5, i)].text += "|show_bar||show_count||show_qty|";
        if (!pending && !inChoice && !inLottery && ready) slots[entrySlot(5, i)].text += "|show_action|";
      }
    }
// @journal-end
    if (!pending && !inChoice && !inLottery && ready) button(entrySlot(17, i), entry.type === "checkmark" ? "checkmark" : "consume", entry);
  });
  quest.rewards.forEach((entry, i) => {
    const saved = Object.hasOwn(record.rewards, entry.id) ? record.rewards[entry.id] : undefined;
    const status = rewardStatus(record, state, entry);
    data(entrySlot(11, i), `|${status}|`);
// @journal-begin
    if (journal) slots[entrySlot(11, i)].text += status === "available" ? "|show_claimable|" : status === "claimed" ? "|show_claimed|" : "|show_qty|";
// @journal-end
    if (pending || inChoice || inLottery) return;
    // The lottery panel opens in any state; only an available reward can be spun.
    if (entry.type === "random" && entry.animation !== false) button(entrySlot(23, i), "lottery_open", entry, { rewardIndex: i });
    else if (status !== "available") return;
    else if (entry.type === "choice") button(entrySlot(23, i), "choice_open", entry, { rewardIndex: i });
    else button(entrySlot(23, i), "claim", entry);
  });
  if (inLottery) {
    if (lottery.phase === "idle") {
      if (!pending && rewardStatus(record, state, lotteryReward) === "available") button(29, "lottery_spin", lotteryReward, { rewardIndex: lottery.rewardIndex });
      button(30, "lottery_back");
    } else if (lottery.phase === "spin") button(23, "lottery_skip");
    else button(24, "lottery_ok");
  } else if (inChoice) {
    choiceReward.options.forEach((_, k) => {
      button(23 + k, "choice_pick", choiceReward, {
        rewardIndex: choiceIndex,
        optionIndex: k,
        revision: record.revision,
        cycle: record.cycle ?? 0,
      });
    });
    button(30, "choice_cancel");
  } else if (pending) {
    button(29, "confirm");
    button(30, "cancel");
  } else {
    button(0, "back");
    if (!bounty) {
      // Slot 38 is shared by all three pin button states; a claimable quest is not yet finished.
      if (pin && (state === "active" || state === "claimable")) {
        slots[38] = { text: `|${pin}|`, action: { kind: pin } };
      }
      const batch = record.complete && quest.rewards.filter(reward =>
        reward.type !== "choice" && !Object.hasOwn(record.rewards, reward.id)).length >= 2;
      const kind = batch ? "claim_all_quest" : "inspect";
      button(1, kind);
      slots[1].text += kind + "|";
    }
    else if (bounty.state !== "offered" || bounty.canAccept) {
      const action = { offered: "accept", active: "abandon", ready: "claim", failed: "cancel_failed" }[bounty.state];
      if (action) slots[1] = { text: `|bty_${action}|enabled|`, action: { kind: `bounty_${action}` } };
    } else slots[4].text += "|bty_limit|";
    if (bounty) {
      const status = bounty.remainingMs > 0 ? "time" : bounty.state;
      slots[4].text += `|bty_status_${status}|`;
      if (status === "time") data(2, formatCooldown(bounty.remainingMs));
    }
  }
// @journal-begin
  if (journal) {
    const done = quest.conditions.filter(entry => record.conditions[entry.id]?.done).length;
    // Slot 0 is the back button. Slot 37 is the unused graph next-arrow slot in journal mode.
    data(37, `§r${done}/${quest.conditions.length}`);
    // The footer delegates to the same reward action (including choices and
    // lotteries), preserving the original revision checks and confirmations.
    if (state === "claimable" && slots[1]?.action?.kind === "inspect") {
      const index = quest.rewards.findIndex(entry => !Object.hasOwn(record.rewards, entry.id));
      const action = index >= 0 && slots[entrySlot(23, index)]?.action;
      if (action) slots[1] = { text: "|enabled|claim|", action };
      else slots[1] = undefined;
    } else if (slots[1]?.action?.kind === "inspect" &&
      (state !== "active" || quest.conditions.every(entry => record.conditions[entry.id]?.done))) {
      // Finished quests have nothing left to inspect. Claim replaces this slot while rewards remain.
      slots[1] = undefined;
    }
    quest.rewards.forEach((_, i) => {
      const slot = slots[entrySlot(23, i)];
      if (!slot?.text?.includes("|enabled|")) slots[entrySlot(23, i)] = { ...slot, text: `${slot?.text ?? ""}|show_hint|` };
    });
  }
// @journal-end
  return slots;
}

function rewardStatus(record, state, entry) {
  const saved = Object.hasOwn(record.rewards, entry.id) ? record.rewards[entry.id] : undefined;
  return saved?.state ?? (record.complete ? "available" : state === "locked" ? "locked" : "reward");
}

export function detailAction(action, pending, revision, cycle = 0) {
  if (action.kind === "cancel") return {};
  if (action.kind === "choice_open") return { choice: action.rewardIndex };
  if (action.kind === "choice_cancel") return {};
  if (action.kind === "choice_pick") {
    return { execute: action.revision === revision && (action.cycle ?? 0) === cycle ? action : undefined };
  }
  if (action.kind === "confirm") {
    return { execute: pending?.revision === revision && (pending?.cycle ?? 0) === cycle ? pending : undefined };
  }
  if (action.kind === "claim" || action.kind === "claim_all_quest" || action.kind === "consume") return { pending: { ...action, revision, cycle } };
  return { execute: action };
}

export function detailPageTag(pageTag, id) {
  return `${pageTag}|detail:${id}|panel:01||overlay|`;
}

export function resetDetail(view, restorePage) {
  const { start, slots } = view.detail;
  view.detail = undefined;
  slots.forEach((_, i) => view.container.setItem(start + i));
  restorePage(view);
}
