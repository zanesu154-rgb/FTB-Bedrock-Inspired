export const DETAIL_MARKER = "|detail:5a18e901|panel:01|";
const CLAIMED_PROPERTY = "tzgq:detail_prototype_claimed";
export const SLOTS = { data: 16, claim: 17, back: 18 };

export function isPrototypeTask(view, action) {
  return view.campaign?.id === "trail" && view.chapter?.id === "start" &&
    view.page?.id === "route" && action.kind === "quest" && action.id === "ready";
}

function detailData(view) {
  return view.prototypeClaimed ? "|progress:4/10|claimed|" : "|progress:3/10|ready|";
}

export function writeDetail(view, ItemStack, buttonType) {
  view.prototypeClaimed = view.player.getDynamicProperty(CLAIMED_PROPERTY) === true;
  const data = new ItemStack(buttonType, 1);
  data.nameTag = detailData(view);
  put(view.container, SLOTS.data, data);
  put(view.container, SLOTS.claim, view.prototypeClaimed ? undefined : new ItemStack(buttonType, 2));
  put(view.container, SLOTS.back, new ItemStack(buttonType, 2));
  const marker = new ItemStack("minecraft:stone", 1);
  marker.nameTag = view.prototypePage.nameTag + DETAIL_MARKER;
  put(view.container, 0, marker);
}

export function leaveDetail(view) {
  if (!view.prototypePage) return;
  view.container.setItem(0, view.prototypePage);
  for (const slot of Object.values(SLOTS)) view.container.setItem(slot);
  view.prototypePage = undefined;
}

export function pollDetail(view, ItemStack, buttonType, clearButtons) {
  if (!view.prototypePage) return false;
  const clicked = slot => {
    const stack = view.container.getItem(slot);
    return stack?.typeId !== buttonType || stack.amount !== 2;
  };
  if (clicked(SLOTS.back)) {
    clearButtons(view.player);
    leaveDetail(view);
    return true;
  }
  if (!view.prototypeClaimed && clicked(SLOTS.claim)) {
    clearButtons(view.player);
    // This probe changes the display state only. It cannot grant items or XP.
    view.player.setDynamicProperty(CLAIMED_PROPERTY, true);
    writeDetail(view, ItemStack, buttonType);
    return true;
  }
  let changed = false;
  for (const [slot, entry] of view.slots.entries()) {
    if (!entry.action || !clicked(slot)) continue;
    if (!changed) clearButtons(view.player);
    changed = true;
    const stack = new ItemStack(buttonType, 2);
    if (entry.text) stack.nameTag = entry.text;
    view.container.setItem(slot, stack);
  }
  const data = view.container.getItem(SLOTS.data);
  if (data?.typeId !== buttonType || data.amount !== 1 ||
      data.nameTag !== detailData(view)) {
    if (!changed) clearButtons(view.player);
    writeDetail(view, ItemStack, buttonType);
  }
  return true;
}

function put(container, slot, next) {
  const previous = container.getItem(slot);
  if (previous?.typeId !== next?.typeId || previous?.amount !== next?.amount || previous?.nameTag !== next?.nameTag) {
    container.setItem(slot, next);
  }
}
