// Slot data and action selection are derived from the authoritative quest record.
export function detailSlots(quest, record, state, pending, itemCount = () => 0) {
  const slots = Array.from({ length: 37 }, () => undefined);
  const data = (index, text) => { slots[index] = { text }; };
  const button = (index, kind, entry) => {
    slots[index] = { text: "|enabled|", action: { kind, entry } };
  };
  data(4, `|${state}|${pending ? `confirm|${pending.kind}|` : ""}`);
  quest.conditions.forEach((entry, i) => {
    const saved = Object.hasOwn(record.conditions, entry.id) ? record.conditions[entry.id] : { count: 0 };
    const consumes = entry.type === "collect" && entry.consume;
    const target = entry.count ?? 1;
    const count = consumes && !saved.done && !saved.intent ? Math.min(target, itemCount(entry.itemId)) : saved.count;
    const ready = state === "active" && !saved.done && !saved.intent &&
      (entry.type === "checkmark" || consumes && count >= target);
    data(5 + i, saved.intent ? "|pending|" : saved.done ? "|done|" : ready ? "|ready|" : "|incomplete|");
    data(31 + i, `${count}/${target}`);
    if (!pending && ready) button(17 + i, entry.type === "checkmark" ? "checkmark" : "consume", entry);
  });
  quest.rewards.forEach((entry, i) => {
    const saved = Object.hasOwn(record.rewards, entry.id) ? record.rewards[entry.id] : undefined;
    const status = saved?.state ?? (record.complete ? "available" : state === "locked" ? "locked" : "reward");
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

export function detailAction(action, pending, revision) {
  if (action.kind === "cancel") return {};
  if (action.kind === "confirm") return { execute: pending?.revision === revision ? pending : undefined };
  if (action.kind === "claim" || action.kind === "consume") return { pending: { ...action, revision } };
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
