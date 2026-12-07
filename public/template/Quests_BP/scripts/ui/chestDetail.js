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

// Slot data and action selection are derived from the authoritative quest record.
export function detailSlots(quest, record, state, pending, itemCount = () => 0, cooldownMs = 0, scoreOf = () => undefined) {
  const slots = Array.from({ length: 37 }, () => undefined);
  const data = (index, text) => { slots[index] = { text }; };
  const button = (index, kind, entry) => {
    slots[index] = { text: "|enabled|", action: { kind, entry } };
  };
  if (cooldownMs > 0 && !pending) {
    data(4, "|cooldown|");
    data(2, formatCooldown(cooldownMs));
  } else {
    data(4, `|${state}|${pending ? `confirm|${pending.kind}|` : ""}`);
  }
  quest.conditions.forEach((entry, i) => {
    const saved = Object.hasOwn(record.conditions, entry.id) ? record.conditions[entry.id] : { count: 0 };
    const consumes = entry.type === "collect" && entry.consume;
    const target = entry.count ?? 1;
    const count = consumes && !saved.done && !saved.intent ? Math.min(target, itemCount(entry.itemId)) : saved.count;
    const ready = state === "active" && !saved.done && !saved.intent &&
      (entry.type === "checkmark" || consumes && count >= target);
    data(5 + i, saved.intent ? "|pending|" : saved.done ? "|done|" : ready ? "|ready|" : "|incomplete|");
    if (entry.type === "scoreboard") {
      const score = scoreOf(entry.objective);
      data(31 + i, `${typeof score === "number" && Number.isFinite(score) ? score : "—"}/${entry.min}`);
    } else {
      data(31 + i, `${count}/${target}`);
    }
    if (!pending && ready) button(17 + i, entry.type === "checkmark" ? "checkmark" : "consume", entry);
  });
  quest.rewards.forEach((entry, i) => {
    const saved = Object.hasOwn(record.rewards, entry.id) ? record.rewards[entry.id] : undefined;
    const retryable = saved?.state === "pending" && (entry.type === "item" || entry.type === "random");
    const status = retryable ? "available" : saved?.state ?? (record.complete ? "available" : state === "locked" ? "locked" : "reward");
    data(11 + i, `|${status}|`);
    if (!pending && status === "available") button(23 + i, "claim", entry);
  });
  if (pending) {
    button(29, "confirm");
    button(30, "cancel");
  } else {
    button(0, "back");
    button(1, "inspect");
  }
  return slots;
}

export function detailAction(action, pending, revision, cycle = 0) {
  if (action.kind === "cancel") return {};
  if (action.kind === "confirm") {
    return { execute: pending?.revision === revision && (pending?.cycle ?? 0) === cycle ? pending : undefined };
  }
  if (action.kind === "claim" || action.kind === "consume") return { pending: { ...action, revision, cycle } };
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
