// Mirrored by the web preview's statusBadge.ts.
const statusCode = { locked: "l", active: "a", claimable: "q", complete: "c" };
export function nodeStatusSlot(shape, state, adornment) {
  if (adornment === "hourglass") return `h|textures/tzgq/start_frame_${shape}_locked|hourglass|`;
  const code = adornment === "cooldown" ? "t" : adornment === "ready" ? "r" : state === "active" ? "n" : statusCode[state];
  return `${code}|textures/tzgq/start_frame_${shape}_${state}${adornment ? `_${adornment}` : ""}`;
}

export function modalStatusSlot(state, compact) {
  const code = compact && (state === "locked" || state === "active") ? "n" : statusCode[state];
  return `${code}|${state}|`;
}

// Slot 0 switches the active page; the remaining slots match layout.js.
// sidebar: { campaign, current, collapsed(groupId, byDefault), seen(chapterId) } (docs/spec/chapter-sidebar.md §6).
export function chestSlots(layout, quests, stateForQuest, dependencyState, chapterStatus = () => ({}), requiredQuest = () => true, visibilityForQuest = () => "visible", isComplete, isCooldown = () => false, isReady = () => false, sidebar = {}, isHourglass = () => false/*@links*/, linkVisibility = () => "visible"/*@end*/) {
  const states = new Map();
  const visibilities = new Map();
  // The campaign tag shows the campaign's shared sidebar (one per campaign, not one per page).
  const slots = [{ text: "page:" + layout.token.split("/").at(-1) + (sidebar.campaign ? `|camp:${sidebar.campaign}|` : "") }];
  let canClaimAll = false;
  const claimableChapters = new Set();
  const statuses = new Map();
  const statusOf = id => {
    if (!statuses.has(id)) statuses.set(id, chapterStatus(id));
    return statuses.get(id);
  };
  const rows = sidebarRows(layout.actions, statusOf, sidebar);
  for (const quest of quests.values()) {
    const state = stateForQuest(quest);
    const visibility = visibilityForQuest(quest);
    states.set(quest.id, state);
    visibilities.set(quest.id, visibility);
    if (quest.chapterId === sidebar.current && !quest.excludeFromClaimAll &&
        state === "claimable" && visibility === "visible") canClaimAll = true;
    if (state === "claimable" && visibility === "visible" && requiredQuest(quest)) claimableChapters.add(quest.chapterId);
  }
// @links-begin
  // From here on only this page counts, where a linked quest can be hidden on its own.
  for (const id of Object.keys(layout.links ?? {})) visibilities.set(id, linkVisibility(quests.get(id)));
// @links-end
  for (const action of layout.actions) {
    if (action.kind === "claim_all" && !canClaimAll) {
      slots.push({ text: "|batch_disabled|" });
      continue;
    }
    let text;
    if (action.kind === "quest") {
      const quest = quests.get(action.id);
      const visibility = visibilities.get(action.id) ?? "visible";
      if (visibility === "hidden") {
        slots.push({ text: "n|textures/tzgq/start_concealed_hidden" });
        continue;
      }
      if (visibility === "secret") {
        slots.push({ text: `n|textures/tzgq/start_concealed_secret_${/*@links*/layout.links?.[action.id]?.shape ?? /*@end*/quest.shape ?? "normal"}` });
        continue;
      }
      const state = states.get(action.id);
      // _ready: the items to submit are in the inventory; the frame stays active, a badge shows.
      const adornment = state === "complete" && isCooldown(quest) ? "cooldown" : state === "active" && isReady(quest) ? "ready" : state === "locked" && isHourglass(quest) ? "hourglass" : undefined;
      text = nodeStatusSlot(/*@links*/layout.links?.[action.id]?.shape ?? /*@end*/quest.shape ?? "normal", state, adornment);
    }
    if (action.kind === "group") {
      const entry = rows.get(action);
      slots.push(entry ? { action, text: entry.row + (entry.collapsed ? "|group_closed|" : "|group_open|") } : { text: "|group_hidden|" });
      continue;
    }
    if (action.kind === "chapter") {
      const status = statusOf(action.id);
      const entry = rows.get(action);
      if (!entry) {
        slots.push({ text: status.locked && status.hidden ? "|chapter_hidden|" : "|chapter_collapsed|" });
        continue;
      }
      const marks = (action.id === sidebar.current ? "|cur|" : "") + (!status.locked && sidebar.seen && !sidebar.seen(action.id) ? "|new|" : "");
// @addons-begin
      if (status.missing?.length) {
        // A pack name must not be able to introduce sidebar markers or formatting.
        const names = status.missing.join("\u3001").replace(/[|§\r\n]/g, " ");
        // Keep a fixed-width prefix for JSON UI even past sidebar row 99.
        slots.push({ text: entry.row.padEnd(7, "_") + "|chapter_locked||missing|" + names });
        continue;
      }
// @addons-end
      if (status.locked) {
        slots.push({ text: entry.row + marks + "|chapter_locked|" });
        continue;
      }
      text = entry.row + marks + (claimableChapters.has(action.id) ? "|chapter_claimable|" : "") + (status.complete ? "|chapter_done|" : "") + (status.progress ?? "");
    }
    slots.push({ action, text });
  }
  const completed = isComplete ?? (id => states.get(id) === "complete" || states.get(id) === "claimable");
  for (const { from, to, texture/*decor*/, decorative/*end*/ } of layout.edges) {
    if (visibilities.get(from) === "hidden" || visibilities.get(to) === "hidden"/*@edit*/ || quests.get(to)?.edited?.gone.includes(from)/*@end*/) {
      slots.push({ text: "textures/tzgq/edge_hidden" });
      continue;
    }
    const edgeState = /*decor*/decorative ? (completed(from) ? "complete" : "locked") : /*end*/dependencyState(completed(from) ? "complete" : states.get(from), completed(to) ? "complete" : states.get(to));
    slots.push({ text: `textures/tzgq/${texture}_${edgeState}` });
  }
  return slots;
}

/**
 * Row each visible sidebar entry lands on (`|y:NN|`). Hidden chapters take no row; a folded group keeps its
 * header and hides its chapters; a group whose chapters are all hidden disappears with them.
 */
function sidebarRows(actions, chapterStatus, sidebar) {
  const rows = new Map();
  let row = 0;
  const shown = action => { const status = chapterStatus(action.id); return !(status.locked && status.hidden); };
  for (let index = 0; index < actions.length; index++) {
    const action = actions[index];
    if (action.kind === "group") {
      const members = [];
      for (let next = index + 1; next < actions.length && actions[next].kind === "chapter" && actions[next].group === action.id; next++) members.push(actions[next]);
      const visible = members.filter(shown);
      if (!visible.length) {
        index += members.length;
        continue;
      }
      const collapsed = sidebar.collapsed ? sidebar.collapsed(action.id, action.collapsed === true) : action.collapsed === true;
      rows.set(action, { row: rowTag(row++), collapsed });
      if (!collapsed) for (const member of visible) rows.set(member, { row: rowTag(row++) });
      index += members.length;
      continue;
    }
    if (action.kind === "chapter" && shown(action)) rows.set(action, { row: rowTag(row++) });
  }
  return rows;
}

const rowTag = row => `|y:${String(row).padStart(2, "0")}|`;
