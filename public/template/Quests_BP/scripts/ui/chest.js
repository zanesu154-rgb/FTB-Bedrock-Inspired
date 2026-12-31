import { pinStatus, pinnedQuests, togglePin } from "./pins.js";
import { ItemStack, system, world } from "@minecraft/server";
import { bountyDefinitions, campaigns } from "../config/index.js";
import { chestTitle } from "../generated/chestTitles.js";
import { bookModals, layouts, modalStart } from "../generated/layout.js";
import { lotteryArt } from "../generated/lottery.js";
import { chapterForScope, cooldownRemainingMs, createProgressSnapshot, forgetProgressRevision, progressRevision, questVisibility, requiredQuest, rollAllRepeatables, rollRepeatable, key, read, scopeFor, stateFor, write } from "../progress/store.js";
import { collectCount, countInventory, inspect,/*@signs*/ readyToSubmit,/*@end*/ submit } from "../conditions/index.js";
import { claim, claimChoice, finishRewardBatch } from "../rewards/index.js";
import { detailAction, detailPageTag, detailSlots, formatCooldown, resetDetail } from "./chestDetail.js";
import { LOTTERY_SPIN_TICKS, lotteryBigWin, lotteryDistance, lotteryFrame } from "./lottery.js";
import { protectChestTitle } from "./chestTitleGuard.js";
import { chestSlots, modalStatusSlot } from "./chestSlots.js";
import { dependencyState } from "./graph.js";
import { aimedQuest, bookHeld, bookPutAway, takeAimedQuest, useWhileSneaking } from "./bookUse.js";
import { ui } from "./session.js";
// @blocks-begin
import { blocks, blockSlot } from "../generated/blocks.js";
// @blocks-end
// @journal-begin
import { JOURNAL_SLOT_DEBUG, JOURNAL_WIDE } from "../generated/settings.js";
// @journal-end
import { BOUNTY_CAMPAIGN, abandonBounty, acceptBounty, activeBountyCampaign, bountyAvailable, bountyOffer, bountyQuestId, bountyRerollStatus, /*@journal*/toggleBountyLock, /*@end*/finishBounty, readBountyBoard, rerollBounties } from "../bounty/index.js";
// @edit-begin
import { decorateDetail, titledPin, titledRow } from "../edit/display.js";
import { drawCodes, newCodes, pressCodes } from "../edit/codePage.js";
import { mayEdit } from "../edit/index.js";
import { isEditing, openEditor } from "../edit/window.js";
// @edit-end

const BOOK = "tzgq:quest_book";
const VIEW = "tzgq:quest_book_view";
const BUTTON = "tzgq:quest_book_button";
const PREFERENCE = key("book", "chest");
// Four campaigns with at most 24 pairs of 32-character IDs each fit under 8 KiB.
const MAX_RECENT_CAMPAIGNS = 4;
const MAX_SAVED_CHAPTERS = 24;
const views = new Map();

const inventory = entity => entity.getComponent("minecraft:inventory")?.container;
const held = player => /*@edit*/!isEditing(player.id) && /*@end*/inventory(player)?.getItem(player.selectedSlotIndex)?.typeId === BOOK;

function forget(playerId) {
  const view = views.get(playerId);
  views.delete(playerId);
  if (view?.entity.isValid) {
    inventory(view.entity)?.clearAll();
    view.entity.remove();
  }
}

export function invalidateQuestBook(playerId) {
  const player = views.get(playerId)?.player;
  if (player?.isValid) clearButtons(player);
  forget(playerId);
}

const preferenceId = id => typeof id === "string" && /^[a-z0-9_]{1,32}$/.test(id);

function readPreference(player) {
  try {
    const saved = read(player, PREFERENCE, {}, undefined, [1, 2]);
    if (saved.version === 2) return saved;
    const { campaign, chapter, page } = saved;
    return { version: 2, campaign, chapter, pages: chapter && page ? { [chapter]: page } : {} };
  } catch {
    return { version: 2, pages: {} };
  }
}

function recentCampaigns(saved) {
  if (Array.isArray(saved.recent)) return saved.recent;
  return Object.entries(saved.otherPages ?? {}).reverse().map(([campaign, pages]) => ({ campaign, pages }));
}

function campaignPreference(saved, campaign) {
  if (saved.campaign === campaign) return saved;
  const recent = recentCampaigns(saved).filter(entry => preferenceId(entry?.campaign));
  const restored = recent.find(entry => entry.campaign === campaign);
  const remaining = recent.filter(entry => entry.campaign !== campaign && entry.campaign !== saved.campaign);
  if (preferenceId(saved.campaign)) remaining.unshift({ campaign: saved.campaign, chapter: saved.chapter, pages: saved.pages });
  return { version: 2, campaign, chapter: restored?.chapter, pages: restored?.pages ?? {}, recent: remaining };
}

function savePreference(player, preference) {
  const compact = ({ campaign, chapter, pages }) => {
    const entries = Object.entries(pages ?? {}).filter(([id, page]) => preferenceId(id) && preferenceId(page));
    const latest = entries.find(([id]) => id === chapter);
    const others = entries.filter(([id]) => id !== chapter).slice(-(MAX_SAVED_CHAPTERS - Number(Boolean(latest))));
    return {
      campaign, chapter: preferenceId(chapter) ? chapter : undefined,
      pages: Object.fromEntries(latest ? [...others, latest] : others),
    };
  };
  try {
    const recent = recentCampaigns(preference).filter(entry => preferenceId(entry?.campaign))
      .slice(0, MAX_RECENT_CAMPAIGNS - 1).map(compact);
    write(player, PREFERENCE, { version: 2, ...compact(preference), recent });
  } catch {
    // Book navigation continues if the optional preference cannot be saved.
  }
}

// @links-begin
// Quests of other pages that this page shows as well (docs/spec/linked-quests.md): { questId: { shape, hide } }.
const linkOn = (campaign, chapter, page, id) => layouts[campaign.id][chapter.id][page.id].links?.[id];

function linkVisibility(campaign, link, quest, snapshot, page) {
  if (link.hide) {
    const owner = campaign.chapters.find(entry => entry.id === quest.chapterId);
    if (!owner || (owner.requires || snapshot.forcedChapter?.(owner.id)) && !snapshot.chapter(owner.id)) return "hidden";
    if (questVisibility(quest, snapshot, pageForQuest(campaign, quest)) === "hidden") return "hidden";
  }
  return questVisibility(quest, snapshot, page);
}

// @links-end
/** How a page shows one of its quests. */
function visibilityOn(campaign, chapter, page, quest, snapshot) {
// @links-begin
  const link = quest && linkOn(campaign, chapter, page, quest.id);
  if (link) return linkVisibility(campaign, link, quest, snapshot, page);
// @links-end
  return questVisibility(quest, snapshot, page);
}

// @skipPages-begin
// The generated details map indexes just this page's quests, including hidden ones.
function skipPage(campaign, chapter, page, snapshot) {
  if (!page.skipWhenEmpty) return false;
  const ids = Object.keys(layouts[campaign.id][chapter.id][page.id].details);
  return ids.length > 0 && ids.every(id => visibilityOn(campaign, chapter, page, campaign.questsById.get(id), snapshot) === "hidden");
}

function turnPage(view, kind, snapshot) {
  const { campaign, chapter, page } = view;
  const step = kind === "next" ? 1 : -1;
  for (let i = chapter.pages.indexOf(page) + step; chapter.pages[i]; i += step) {
    const candidate = chapter.pages[i];
    if (!skipPage(campaign, chapter, candidate, snapshot)) return candidate;
  }
}

// @skipPages-end
function rememberedPage(chapter, preference/*@skipPages*/, campaign, snapshot/*@end*/) {
// @skipPages-begin
  if (chapter.pages.some(page => page.skipWhenEmpty)) {
    const saved = chapter.pages.find(page => page.id === preference.pages?.[chapter.id]);
    if (saved && !skipPage(campaign, chapter, saved, snapshot)) return saved;
    return chapter.pages.find(page => !skipPage(campaign, chapter, page, snapshot)) ?? chapter.pages[0];
  }
// @skipPages-end
  return chapter.pages.find(entry => entry.id === preference.pages?.[chapter.id]) ?? chapter.pages[0];
}

function selectPage(player, preferredCampaign) {
  const saved = readPreference(player);
  const available = [...campaigns.values()].map(campaign => ({ campaign, scope: scopeFor(player, campaign) }))
    .filter(({ scope }) => scope);
  const chosen = available.find(({ campaign }) => campaign.id === (preferredCampaign ?? saved.campaign)) ?? available[0];
  if (!chosen) return;
  const { campaign } = chosen;
  const preference = campaignPreference(saved, campaign.id);
  const snapshot = createProgressSnapshot(chosen.scope, campaign);
  const unlocked = campaign.chapters.filter(entry => chapterForScope(chosen.scope, campaign, entry, snapshot));
  const chapter = unlocked.find(entry => entry.id === preference.chapter) ?? unlocked[0];
  if (!chapter) return { ...chosen, chapter: undefined, page: undefined };
  const page = rememberedPage(chapter, preference/*@skipPages*/, campaign, snapshot/*@end*/);
  return { ...chosen, chapter, page };
}

function populate(view, snapshot = snapshotFor(view)) {
  const { player, campaign, scope, chapter, page, container } = view;
  rollAllRepeatables(scope, campaign, campaign.quests, snapshot);
  inspect(player, campaign, scope, false, undefined, snapshot);
  markSeen(view, snapshot);
// @journal-begin
  const layout = layouts[campaign.id][chapter.id][page.id];
  if (layout.journal) {
    if (view.detail) resetDetail(view, () => {});
    if (view.journal?.flow) syncSlot(view.container, view.journal.start + 39);
    view.journal = { start: layout.detailStart, filter: "all", folded: new Set(), page: 0 };
    return refreshJournal(view, snapshot, true);
  }
// @journal-end
  refreshGraph(view, snapshot);
  syncSlot(container, 0, view.slots[0]);
  const preference = campaignPreference(readPreference(player), campaign.id);
  savePreference(player, { ...preference, chapter: chapter.id, pages: { ...preference.pages, [chapter.id]: page.id } });
}

// Sidebar memory per player and campaign: folded groups and chapters already opened (chapter-sidebar.md §2).
const SIDEBAR_VERSION = 1;

function sidebarState(view, snapshot) {
  if (view.sidebar?.campaign === view.campaign.id) return view.sidebar;
  const { player, campaign, scope } = view;
  let saved;
  try {
    saved = read(player, key("sidebar", campaign.id), undefined,
      value => value.collapsed && typeof value.collapsed === "object" && Array.isArray(value.seen));
  } catch {
    saved = undefined;
  }
  if (!Array.isArray(saved?.seen) || !saved.collapsed || typeof saved.collapsed !== "object") saved = undefined;
  // First visit with this feature: count every chapter already open as seen, so updates do not light them all up.
  const seen = new Set(saved ? saved.seen.filter(id => typeof id === "string")
    : (campaign.chapters ?? []).filter(chapter => chapterForScope(scope, campaign, chapter, snapshot)).map(chapter => chapter.id));
  view.sidebar = { campaign: campaign.id, collapsed: { ...(saved?.collapsed ?? {}) }, seen };
  if (!saved) saveSidebar(view);
  return view.sidebar;
}

function saveSidebar(view) {
  const { collapsed, seen } = view.sidebar;
  try {
    write(view.player, key("sidebar", view.campaign.id), { version: SIDEBAR_VERSION, collapsed, seen: [...seen] });
  } catch {
    // The sidebar still works this session if the memory cannot be saved.
  }
}

function markSeen(view, snapshot) {
  const sidebar = sidebarState(view, snapshot);
  if (sidebar.seen.has(view.chapter.id)) return;
  sidebar.seen.add(view.chapter.id);
  saveSidebar(view);
}

function groupCollapsed(sidebar, group, byDefault) {
  return Object.hasOwn(sidebar.collapsed, group) ? sidebar.collapsed[group] === true : byDefault;
}

function snapshotFor(view) {
  return createProgressSnapshot(view.scope, view.campaign);
}

function pageForQuest(campaign, quest) {
  return campaign.chapters?.find(entry => entry.id === quest.chapterId)?.pages?.find(entry => entry.id === quest.pageId);
}

function visibilityFor(view, quest, snapshot) {
  return questVisibility(quest, snapshot, pageForQuest(view.campaign, quest));
}

// @related-begin
// Quests listed in the details (docs/spec/related-quests.md). Mirrors src/schema/related.ts.
const RELATED_LIMIT = 4;
const RELATED_SLOTS = 6;
const relatedText = (flags, key = "") => flags.padEnd(96, "_") + key;

function relatedRows(view, quest, snapshot) {
  const { campaign, scope } = view;
  const setup = layouts[campaign.id][quest.chapterId][quest.pageId].sections?.[quest.id];
  if (!setup) return [];
  const complete = id => snapshot.complete(id);
  const visibility = target => {
    const chapter = campaign.chapters.find(entry => entry.id === target.chapterId);
    return chapter?.hiddenUntilUnlocked && !canUseChapter(view, chapter, snapshot) ? "hidden" : visibilityFor(view, target, snapshot);
  };
  const show = id => {
    const target = campaign.questsById.get(id);
    if (!target) return [];
    const shown = visibility(target);
    if (shown === "visible") {
      const state = stateFor(scope, campaign, target, undefined, snapshot);
      return [{ id, flags: (state === "claimable" ? "q" : state[0]) + "|name|", key: target.titleKey }];
    }
    if (shown === "hidden" && !setup.hidden) return [];
    // Names only a quest the player can already see, so nothing is given away.
    const need = setup.hidden === "hint" && (target.reveal?.quests ?? target.deps).map(id => campaign.questsById.get(id))
      .find(entry => entry && !complete(entry.id) && visibility(entry) === "visible");
    return [need ? { id: need.id, flags: "l|name|", key: `tzgq.rel.need.${campaign.id}.${need.id}` } : { flags: "l|name|", key: "tzgq.rel.secret" }];
  };
  const picks = (setup.quests ?? []).flatMap(show).slice(0, RELATED_LIMIT);
  const deps = setup.deps ? [...new Set(quest.deps)].sort((a, b) => complete(a) - complete(b)).flatMap(show).slice(0, RELATED_LIMIT - picks.length) : [];
  return [
    ...(deps.length ? [{ flags: "n|head|", key: "tzgq.rel.deps" }, ...deps] : []),
    ...(picks.length ? [{ flags: "n|head|", key: "tzgq.rel.quests" }, ...picks] : []),
  ];
}

/** Fills the last slots of the detail. While a dialog covers the page the rows stay but cannot be pressed. */
function fillRelated(view, snapshot) {
  const { detail } = view;
  // Quests without the section have no controls for these slots.
  const setup = layouts[view.campaign.id][detail.quest.chapterId][detail.quest.pageId].sections?.[detail.quest.id];
  if (!setup) return;
  const rows = relatedRows(view, detail.quest, snapshot);
  const idle = !detail.pending && !detail.lottery && !Number.isInteger(detail.choice);
  for (let i = 0; i < RELATED_SLOTS; i++) {
    const row = rows[i];
    const pressable = idle && row?.id !== undefined;
    detail.slots[detail.slots.length - RELATED_SLOTS + i] = row ? {
      text: relatedText(row.flags + (i || setup.below ? "" : "|side|") + (pressable ? "|press|" : ""), row.key),
      ...(pressable ? { action: { kind: "related_quest", id: row.id } } : {}),
    } : { text: "n|blank|" };
  }
}

// @related-end
// @journal-begin
// Keep in sync with journalUi.ts. The hover text prefix has a fixed width, so
// one row control can localize any title without knowing every quest ID.
const JOURNAL_FIRST_ROW = 17;
const JOURNAL_FLAG_WIDTH = 96;
const journalLabel = (flags, key) => flags.padEnd(JOURNAL_FLAG_WIDTH, "_") + key;
// Names in JOURNAL_WIDE (key → 2 or 3 lines) use a pre-wrapped key; |l2| marks
// a second line and |l3| a third. |n1| to |n3| give the line count, which caps
// the caption so longer languages cannot spill onto the next row.
const journalName = (flags, key) => {
  const lines = Object.hasOwn(JOURNAL_WIDE, key) ? JOURNAL_WIDE[key] : 1;
  return lines < 2 ? journalLabel(flags + "|n1|", key)
    : journalLabel(flags + "|n" + lines + "||l2|" + (lines > 2 ? "|l3|" : ""), "tzgq.jl." + key);
};
// Adds a flag to a labelled row without moving its key.
const journalFlag = (text, tag) =>
  (text.slice(0, JOURNAL_FLAG_WIDTH).replace(/_+$/, "") + tag).padEnd(JOURNAL_FLAG_WIDTH, "_") + text.slice(JOURNAL_FLAG_WIDTH);

function relatedQuests(view, snapshot) {
  const { campaign, detail } = view;
  const from = detail.quest;
  const links = layouts[campaign.id][from.chapterId][from.pageId].related?.[from.id];
  if (!links?.length) return;
  const ids = new Set();
  for (const quest of campaign.quests) {
    if (!links.includes("quest:" + quest.id) && !links.includes("chapter:" + quest.chapterId) &&
        !links.includes("page:" + quest.pageId)) continue;
    const chapter = campaign.chapters.find(ch => ch.id === quest.chapterId);
    if (canUseChapter(view, chapter, snapshot) && visibilityFor(view, quest, snapshot) !== "hidden") ids.add(quest.id);
  }
  return ids.size ? ids : undefined;
}

function journalRows(view, snapshot) {
  const { journal, campaign } = view;
  const rows = [];
  const accepts = state => journal.filter === "all" ||
    (journal.filter === "active" ? state === "active" : state === "complete" || state === "claimable");
  function group(id, title, entries, locked = false) {
    if (!entries.length && !locked) return;
    const closed = locked || journal.folded.has(id);
    const claimable = view.campaign.quests.some(quest => quest.chapterId === id && requiredQuest(quest) &&
      visibilityFor(view, quest, snapshot) === "visible" && stateFor(view.scope, view.campaign, quest, undefined, snapshot) === "claimable");
    rows.push({ text: journalName((locked ? "|group||closed||disabled|" : (closed ? "|group||closed|" : "|group||open|") + "|press|") +
      (claimable ? "|chapter_claimable|" : ""), title),
      action: locked ? undefined : { kind: "fold", id } });
    if (!closed) entries.forEach((entry, index) => rows.push({ ...entry, last: index === entries.length - 1 }));
  }

  const pins = pinnedQuests(view, snapshot).filter(({ quest, state }) =>
    (!journal.related || journal.related.has(quest.id)) && (!journal.scope || journal.scope === quest.chapterId) && accepts(state));
  const pinned = new Set(pins.map(({ quest }) => quest.id));
  group("@pins", "tzgq.ui.pinned", pins.map(({ quest, state }) => ({ quest, state })));
  for (const chapter of campaign.chapters) {
    if (journal.scope && chapter.id !== journal.scope) continue;
    const locked = !canUseChapter(view, chapter, snapshot);
    if (locked && chapter.hiddenUntilUnlocked) continue;
    const entries = [];
    // Layout.details preserves page order. An all-hidden page contributes no
    // rows, including when skipWhenEmpty is enabled.
    if (!locked) for (const page of chapter.pages) {
      const ids = Object.keys(layouts[campaign.id][chapter.id][page.id].details);
      for (const id of ids) {
        if (pinned.has(id) || journal.related && !journal.related.has(id)) continue;
        const quest = campaign.questsById.get(id);
// @links-begin
        // A linked quest gets one row in every other chapter that shows it, and none beside its own.
        const link = linkOn(campaign, chapter, page, id);
        if (link && (quest.chapterId === chapter.id || entries.some(entry => entry.quest === quest))) continue;
// @links-end
        const visibility = visibilityOn(campaign, chapter, page, quest, snapshot);
        if (visibility === "hidden") continue;
        const state = visibility === "secret" ? "locked" : stateFor(view.scope, campaign, quest, undefined, snapshot);
        if (accepts(state)) entries.push({ quest, state, secret: visibility === "secret"/*@links*/, at: link && { chapter, page }/*@end*/ });
      }
    }
    if (!locked || !journal.related) group(chapter.id, chapter.titleKey, entries, locked);
  }
  return rows;
}

function refreshJournal(view, snapshot, selectFirst = false) {
  const { campaign, journal, container } = view;
  const slots = [{ text: `|journal:${campaign.id}|` }];
  for (const id of ["all", "complete", "active"]) {
    slots.push({ text: id === journal.filter ? "|selected|" : "|filter|", action: { kind: "filter", id } });
  }
  for (let i = 0; i < 8; i++) {
    const chapter = campaign.chapters[i];
    const hidden = !chapter || (chapter.hiddenUntilUnlocked && !canUseChapter(view, chapter, snapshot));
    slots.push(hidden ? { text: "|hidden|" } : { text: chapter.id === journal.scope ? "|selected|" : "|ribbon|",
      action: { kind: "ribbon", id: chapter.id } });
  }
  // Unavailable series are still visible in the picker. Slot 12 gates the
  // highlight separately so slot 16 remains a plain localizable title key.
  const switchable = campaigns.size + bountyDefinitions.length >= 2;
  slots.push({ text: switchable ? "|enabled|" : "|disabled|" }, { text: "|enabled|", action: { kind: "close" } });
  const rows = journalRows(view, snapshot);
  const capacity = journal.start - JOURNAL_FIRST_ROW;
  const lastPage = Math.max(0, Math.ceil(rows.length / capacity) - 1);
  journal.page = Math.min(lastPage, Math.max(0, journal.page));
  for (const step of [-1, 1]) {
    const target = journal.page + step;
    slots.push(target >= 0 && target <= lastPage
      ? { text: "|enabled|", action: { kind: "sheet", id: target } } : { text: "|disabled|" });
  }
  const title = journal.related ? "tzgq.ui.journal_related" : campaign.chapters.find(chapter => chapter.id === journal.scope)?.titleKey ?? "tzgq.ui.journal_all_quests";
  slots.push(switchable ? { text: title, action: { kind: "modal_page", id: "|modal:campaign|" } } : { text: title });
  const page = rows.slice(journal.page * capacity, (journal.page + 1) * capacity);
  // Keep a selected row when narrowing the list, but never leave details
  // behind after a filter, fold or bookmark removes it.
  if (selectFirst && view.detail && !page.some(row => !row.secret && row.quest === view.detail.quest)) {
    resetDetail(view, () => {});
  }
// @links-begin
  const firstRow = selectFirst ? page.find(row => row.quest && !row.secret) : undefined;
// @links-end
  const selected = view.detail?.quest ?? (selectFirst ? page.find(row => row.quest && !row.secret)?.quest : undefined);
  for (const row of page) {
    const { quest, state, secret, last } = row;
    if (!quest) slots.push(row);
    else {
      const flags = `|leaf||${state}|${secret ? "|disabled|" : "|press|"}${!secret && selected === quest ? "|selected|" : ""}${last ? "|last|" : "|cont|"}`;
      slots.push({ text: secret ? journalLabel(flags + "|n1|", "???") : journalName(flags, quest.titleKey),
        action: secret ? undefined : { kind: "journalQuest", id: quest.id/*@links*/, at: row.at/*@end*/ } });
    }
  }
  // Gaps and extra lines are requested by both neighbours (|gn| before a
  // chapter, |ao| after an open chapter, |pl2|/|pl3| after a long name) and unused
  // rows hold |blank|, so the list keeps its shape while the game briefly takes
  // a clicked row's item.
  const used = slots.length;
  while (slots.length < journal.start) slots.push({ text: "|blank|" });
  const first = JOURNAL_FIRST_ROW;
  const has = (i, tag) => slots[i].text.includes(tag);
  for (let i = first; i < slots.length; i++) {
    const add = [];
    if (i + 1 < used && has(i + 1, "|group|")) add.push("|gn|");
    if (i > first && has(i - 1, "|open|")) add.push("|ao|");
    for (const n of ["2", "3"]) {
      if (i > first && has(i - 1, "|l" + n + "|")) add.push("|pl" + n + "|");
      if (has(i, "|l" + n + "|") && has(i, "|cont|")) add.push("|l" + n + "c|");
      if (has(i, "|l" + n + "|") && has(i, "|selected|")) add.push("|l" + n + "s|");
    }
    if (add.length) slots[i] = { ...slots[i], text: journalFlag(slots[i].text, add.join("")) };
  }
  for (let i = 1; i < Math.max(slots.length, view.slots.length); i++) syncSlot(container, i, slots[i]);
  view.slots = slots;
  if (!view.detail) {
    syncSlot(container, 0, slots[0]);
    if (selected) selectJournalQuest(view, selected.id, snapshot/*@links*/, firstRow?.at/*@end*/);
  }
}

function selectJournalQuest(view, id, snapshot/*@links*/, at/*@end*/) {
  const quest = view.campaign.questsById.get(id);
// @links-begin
  // Opened from a page that links to the quest: stay on that page, even while the quest's own chapter is locked.
  if (at) {
    if (!canUseChapter(view, at.chapter, snapshot) || visibilityOn(view.campaign, at.chapter, at.page, quest, snapshot) !== "visible") return;
    view.chapter = at.chapter;
    view.page = at.page;
    return showQuest(view, id, undefined, snapshot);
  }
// @links-end
  const chapter = view.campaign.chapters.find(entry => entry.id === quest?.chapterId);
  if (!chapter || !canUseChapter(view, chapter, snapshot) || visibilityFor(view, quest, snapshot) !== "visible") return;
  view.chapter = chapter;
  view.page = pageForQuest(view.campaign, quest);
  showQuest(view, id, undefined, snapshot);
}

// Mirror of src/editor/journalFlow.ts. Sixteen status tags share a read-only
// stack (at most 16 × 15 characters). Clicking a node only removes its button.
function flowNodeTag(index, visibility, status) {
  const n = index % 16;
  if (visibility === "hidden") return "";
  if (visibility === "secret") return "|q" + n + "|";
  const badge = status === "locked" ? "l" : status === "claimable" ? "r" : status === "complete" ? "c" : "";
  return "|n" + n + "||v" + n + "|" + (badge ? "|" + badge + n + "|" : "");
}

function flowNavigationTag(prev, next, ribbons) {
  return (prev ? "|prev|" : "") + (next ? "|next|" : "") + ribbons.map((ribbon, i) =>
    ribbon === "hidden" ? "" : (ribbon === "selected" ? "|s" : "|r") + i + "|").join("");
}

// The sheet temporarily owns the container, not the journal selection. Keep the
// book's chapter, page, detail and list filters intact until a node is chosen.
function showJournalFlow(view, chapter, page, snapshot) {
  const { campaign, container, journal } = view;
  const d = journal.start;
  const layout = layouts[campaign.id][chapter.id][page.id];
  const slots = [{ text: "|flow:" + layout.token.slice("TZGQ/v1/".length) + "|" }];
  const button = action => action ? { text: "|enabled|", action } : { text: "|disabled|" };
  const tags = [];
  layout.flow.forEach((id, i) => {
    const quest = campaign.questsById.get(id);
    const visibility = visibilityOn(campaign, chapter, page, quest, snapshot);
    const visible = visibility === "visible";
    const status = visible ? stateFor(view.scope, campaign, quest, undefined, snapshot) : undefined;
    slots[1 + i] = button(visible && { kind: "node", id });
    const group = i >> 4;
    tags[group] = (tags[group] ?? "") + flowNodeTag(i, visibility, status);
  });

  const index = chapter.pages.indexOf(page);
  const prev = chapter.pages[index - 1], next = chapter.pages[index + 1];
  slots[d] = button({ kind: "close" });
  slots[d + 1] = button(prev && { kind: "page", page: prev });
  slots[d + 2] = button(next && { kind: "page", page: next });
  const ribbons = campaign.chapters.slice(0, 8).map((target, i) => {
    const enabled = canUseChapter(view, target, snapshot);
    const ribbon = !enabled && target.hiddenUntilUnlocked ? "hidden" : chapter === target ? "selected" : "ribbon";
    slots[d + 3 + i] = button(enabled && { kind: "chapter", chapter: target });
    return ribbon;
  });
  tags.forEach((text, i) => { slots[d + 11 + i] = { text: text || "|blank|" }; });
  // The first modal slot is available while the flowchart owns input.
  slots[d + 39] = { text: flowNavigationTag(prev, next, ribbons) || "|blank|" };
  for (let i = 1; i < slots.length; i++) syncSlot(container, i, slots[i]);
  syncSlot(container, 0, slots[0]);
  journal.flow = { chapter, page, slots };
}

// @related-begin
/** Turns the list to a quest opened from another one. The bookmark, filter and folds change only when they hide it. */
function revealJournalQuest(view, quest, snapshot) {
  const { journal } = view;
  const row = () => journalRows(view, snapshot).findIndex(entry => entry.quest === quest && !entry.secret);
  if (row() < 0) {
    journal.filter = "all";
    journal.related = undefined;
    if (journal.scope) journal.scope = quest.chapterId;
    journal.folded.delete(quest.chapterId);
    journal.folded.delete("@pins");
  }
  journal.page = Math.floor(Math.max(0, row()) / (journal.start - JOURNAL_FIRST_ROW));
}
// @related-end

function closeJournalFlow(view, snapshot, quest) {
  const { journal } = view;
// @links-begin
  const { chapter: from, page: fromPage } = journal.flow;
  const at = quest && linkOn(view.campaign, from, fromPage, quest.id) && { chapter: from, page: fromPage };
// @links-end
  journal.flow = undefined;
  syncSlot(view.container, journal.start + 39);
  if (quest) {
    journal.filter = "all";
    journal.related = undefined;
    journal.scope = /*@links*/at ? at.chapter.id : /*@end*/quest.chapterId;
    journal.folded.delete(journal.scope);
    journal.folded.delete("@pins");
    selectJournalQuest(view, quest.id, snapshot/*@links*/, at/*@end*/);
    const row = journalRows(view, snapshot).findIndex(entry => entry.quest === quest);
    journal.page = Math.floor(Math.max(0, row) / (journal.start - JOURNAL_FIRST_ROW));
  }
  refreshJournal(view, snapshot);
  if (!quest) updateDetail(view, snapshot);
}

function pollJournalFlow(view) {
  const { chapter, page, slots } = view.journal.flow;
  const clicked = pressedSlot(view.container, slots, 0);
  if (clicked < 0 && !eligibilityDue(view)) return;
  if (clicked >= 0) clearButtons(view.player);
  const snapshot = snapshotFor(view);
  if (!checkEligibility(view, snapshot)) return forget(view.player.id);
  const action = slots[clicked]?.action;
  if (action?.kind === "close" || !canUseChapter(view, chapter, snapshot)) return closeJournalFlow(view, snapshot);
  if (action?.kind === "page") return showJournalFlow(view, chapter, action.page, snapshot);
  if (action?.kind === "chapter" && canUseChapter(view, action.chapter, snapshot)) {
    return showJournalFlow(view, action.chapter, action.chapter.pages[0], snapshot);
  }
  if (action?.kind === "node") {
    const quest = view.campaign.questsById.get(action.id);
    if (visibilityOn(view.campaign, chapter, page, quest, snapshot) === "visible") return closeJournalFlow(view, snapshot, quest);
  }
  showJournalFlow(view, chapter, page, snapshot);
}

function journalAction(view, action, snapshot) {
  const { journal, detail } = view;
  if (action.kind === "close") return forget(view.player.id);
  // A confirmation, picker or lottery owns input until dismissed.
  if (detail && (detail.pending || detail.lottery || Number.isInteger(detail.choice))) return;
  if (action.kind === "modal_page") return openModal(view, action.id);
  if (action.kind === "journalQuest") {
    selectJournalQuest(view, action.id, snapshot/*@links*/, action.at/*@end*/);
    refreshJournal(view, snapshot);
    return;
  }
  if (action.kind === "fold") {
    if (!journal.folded.delete(action.id)) journal.folded.add(action.id);
    return refreshJournal(view, snapshot, true);
  }
  if (action.kind === "filter" || action.kind === "ribbon") journal.related = undefined;
  if (action.kind === "filter") journal.filter = action.id;
  if (action.kind === "ribbon") {
    const chapter = view.campaign.chapters.find(entry => entry.id === action.id);
    if (!chapter || !canUseChapter(view, chapter, snapshot)) return;
    journal.scope = action.id === journal.scope ? undefined : action.id;
    journal.folded.delete(action.id);
  }
  journal.page = action.kind === "sheet" ? action.id : 0;
  refreshJournal(view, snapshot, true);
}
// @journal-end
function refreshGraph(view, snapshot = snapshotFor(view)) {
  const { campaign, scope, chapter, page, container } = view;
// @journal-begin
  if (view.journal) return refreshJournal(view, snapshot);
// @journal-end
  const slots = chestSlots(layouts[campaign.id][chapter.id][page.id], campaign.questsById,
    quest => stateFor(scope, campaign, quest, undefined, snapshot), dependencyState, id => {
      const chapter = campaign.chapters.find(entry => entry.id === id);
// @addons-begin
      const missing = campaign.missingAddons?.(id);
      if (missing?.length) return { locked: true, hidden: false, missing };
// @addons-end
      const locked = !chapterForScope(scope, campaign, chapter, snapshot);
      const progress = snapshot.progress(id);
      return { locked, hidden: chapter?.hiddenUntilUnlocked, complete: progress.total > 0 && progress.done >= progress.total,
        progress: progress.total ? `${progress.done}/${progress.total}` : "|chapter_empty|" };
    }, requiredQuest, quest => visibilityFor(view, quest, snapshot), id => snapshot.complete(id),
    quest => cooldownRemainingMs(quest, snapshot.record(quest.id)) > 0,
    quest => snapshot.record(quest.id)?.readyToast === true, (sidebar => ({
      campaign: campaign.id,
      current: chapter.id,
      collapsed: (group, byDefault) => groupCollapsed(sidebar, group, byDefault),
      seen: id => sidebar.seen.has(id),
    }))(sidebarState(view, snapshot)),
    quest => {
      const mode = quest.lockedProgress ?? campaign.chapters?.find(entry => entry.id === quest.chapterId)?.lockedProgress ?? campaign.lockedProgress ?? "complete";
      if (mode !== "remember" || snapshot.unlocked(quest.id) || snapshot.complete(quest.id)) return false;
      const record = snapshot.record(quest.id);
      return Boolean(quest.conditions?.length) && quest.conditions.every(entry => record?.conditions?.[entry.id]?.done);
    }/*@links*/, quest => visibilityOn(campaign, chapter, page, quest, snapshot)/*@end*/);
// @skipPages-begin
  const actions = layouts[campaign.id][chapter.id][page.id].actions;
  actions?.forEach(({ kind }, index) => {
    if (kind !== "prev" && kind !== "next") return;
    const target = turnPage(view, kind, snapshot);
    if (!target) slots[index + 1] = { text: "|batch_disabled|" };
    else if (target.titleKey) slots[index + 1].text = `|page:${chapter.pages.indexOf(target)}|`;
  });
// @skipPages-end
  // Slot 0 is managed separately because quest details can replace its marker.
  for (let index = 1; index < Math.max(slots.length, view.slots.length); index++) {
    syncSlot(container, index, slots[index]);
  }
  view.slots = slots;
}

function clearButtons(player) {
  const cursor = player.getComponent("minecraft:cursor_inventory");
  if (cursor?.item?.typeId === BUTTON) cursor.clear();
  const container = inventory(player);
  if (!container) return;
  for (let index = 0; index < container.size; index++) {
    if (container.getItem(index)?.typeId === BUTTON) container.setItem(index);
  }
}

// @blocks-begin
// Block pictures (docs/spec/quest-structures.md): real items in slots without buttons, which the page draws.
/** Stands for a block whose add-on is missing. */
const MISSING_BLOCK = "minecraft:barrier";
const missingBlocks = new Set();
const shownBlock = id => missingBlocks.has(id) ? MISSING_BLOCK : id;

function placeBlocks(detail, id) {
  blocks[id]?.forEach((block, i) => { detail.slots[blockSlot + i] = { block }; });
}

function syncBlock(container, index, id) {
  if (container.getItem(index)?.typeId === shownBlock(id)) return false;
  let stack;
  try { stack = new ItemStack(shownBlock(id)); } catch {
    missingBlocks.add(id);
    stack = new ItemStack(MISSING_BLOCK);
  }
  container.setItem(index, stack);
  return true;
}

// @blocks-end
function syncSlot(container, index, entry) {
// @blocks-begin
  if (entry?.block) return syncBlock(container, index, entry.block);
// @blocks-end
  const current = container.getItem(index);
  const amount = entry ? entry.action ? 2 : 1 : undefined;
  const typeId = entry ? BUTTON : undefined;
  if (current?.typeId === typeId && current?.amount === amount && current?.nameTag === entry?.text) return false;
  const next = entry ? new ItemStack(BUTTON, amount) : undefined;
  if (entry?.text) next.nameTag = entry.text;
  container.setItem(index, next);
  return true;
}

const MODAL_ROWS = 8;

const boardOf = id => bountyDefinitions.find(def => def.id === id);

const isNavModal = tag => tag.startsWith("|modal:deps:") || tag.startsWith("|modal:next:");

// @edit-begin
const listedRows = quests => quests.slice(0, MODAL_ROWS).map(quest => ({ action: { kind: "modal_quest", id: quest.id } }));

// @edit-end
function openModal(view, tag, returnTo, snapshot, returnQuest/*@edit*/, listed/*@end*/) {
  const definition = bookModals.find(entry => entry.tag === tag);
  if (!definition) return;
  const underlay = view.modal?.underlay ?? view.container.getItem(0)?.nameTag ?? "";
  if (view.modal) closeModal(view);
  const navOnlyVisible = isNavModal(tag);
  const entries = [
    .../*@edit*/(listed ? listedRows(listed) : /*@end*/definition.rows/*@edit*/)/*@end*/.map((entry, offset) => ({ ...entry, offset })),
    ...definition.footer.map((entry, index) => ({ ...entry, offset: MODAL_ROWS + index })),
  ];
  for (const entry of entries) {
    if (entry.action.kind === "modal_bounty") {
      const def = boardOf(entry.action.id);
      entry.disabled = !bountyAvailable(view.player, def);
      if (entry.disabled) entry.text = "|unavailable|";
      else if (view.bounty?.def === def) entry.text = "|selected|";
    }
    if (entry.action.kind === "modal_quest") {
      const quest = view.campaign.questsById.get(entry.action.id);
      if (quest) {
        const snap = snapshot ??= snapshotFor(view);
        const vis = visibilityFor(view, quest, snap);
        if (vis === "hidden" || (navOnlyVisible && vis !== "visible")) {
          entry.text = "n|hidden|";
          entry.disabled = true;
        } else if (vis === "secret") {
          entry.text = "n|secret|";
          entry.disabled = true;
        } else {
          entry.text = modalStatusSlot(stateFor(view.scope, view.campaign, quest, undefined, snap), navOnlyVisible);
          if (listed || quest.edited?.title) entry.text = titledRow(entry.text, quest); // @edit
        }
      }
    }
    if (entry.action.kind !== "modal_campaign") continue;
    const campaign = campaigns.get(entry.action.id);
    entry.text = !campaign || !scopeFor(view.player, campaign) ? "|unavailable|" :
      !view.bounty && campaign.id === view.campaign?.id ? "|selected|" : undefined;
  }
  // Keep the logical list tag for pagination and returning from details.
  let marker = tag;
  if (tag.startsWith("|modal:list:")) {
    const pins = pinnedQuests(view, snapshot ?? snapshotFor(view));
    if (pins.length) {
      marker = tag.replace("|modal:list:", "|modal:pinlist:") + `|pinned:${view.campaign.id}|`;
      for (let i = 0; i < 3; i++) {
        const pin = pins[i];
        const offset = MODAL_ROWS + 3 + i;
        entries.push(pin ? { offset, text: /*@edit*/pin.quest.edited?.title ? titledPin(pin.quest, pin.progress) : /*@end*/`|pin:${pin.quest.id}|§r${pin.progress}`, action: { kind: "modal_pin", id: pin.quest.id } }
          : { offset, disabled: true, text: "|hidden|" });
      }
    }
  }
  view.modal = { tag, marker, underlay, entries, returnTo, returnQuest };
  for (const entry of entries) syncSlot(view.container, modalStart + entry.offset, entry.disabled ? { text: entry.text } : entry);
  syncSlot(view.container, 0, { text: underlay + marker + "|overlay|" });
}

function closeModal(view) {
  const { modal, container } = view;
  if (!modal) return;
  for (const entry of modal.entries) syncSlot(container, modalStart + entry.offset);
  // Restore the underlying controls before enabling them again.
  (view.bounty?.slots ?? view.slots)?.forEach((entry, index) => { if (index > 0 && entry?.action) syncSlot(container, index, entry); });
  view.detail?.slots.forEach((entry, index) => syncSlot(container, view.detail.start + index, entry));
  syncSlot(container, 0, modal.underlay ? { text: modal.underlay } : undefined);
  view.modal = undefined;
}

function pollModal(view) {
  const { player, container, modal } = view;
  const clicked = modal.entries.find(entry => {
    if (entry.disabled) return false;
    const item = container.getItem(modalStart + entry.offset);
    return item?.typeId !== BUTTON || item.amount !== 2;
  });
  if (clicked) {
    clearButtons(player);
    syncSlot(container, modalStart + clicked.offset, clicked);
    activateModal(view, clicked.action);
  }
  // A press on an entry that does nothing must not take its state away.
  if (view.modal) for (const entry of modal.entries) {
    if (!entry.disabled || view.modal !== modal || container.getItem(modalStart + entry.offset)?.typeId === BUTTON) continue;
    clearButtons(player);
    syncSlot(container, modalStart + entry.offset, entry);
  }
  if (view.modal) syncSlot(container, 0, { text: view.modal.underlay + view.modal.marker + "|overlay|" });
}

function activateModal(view, action) {
  if (action.kind === "modal_bounty") {
    const def = boardOf(action.id);
    if (!bountyAvailable(view.player, def)) return;
    closeModal(view);
    view.bounty = { def };
    clearBountySlots(view.container);
    renderBountyBoard(view, readBountyBoard(view.player, def));
    return;
  }
  if (action.kind === "modal_close") {
    if (!view.bounty && !view.chapter && !view.modal.returnTo) {
      closeModal(view);
      return forget(view.player.id);
    }
    const prior = view.modal.returnTo;
    const returnQuest = view.modal.returnQuest;
    closeModal(view);
    if (prior) openModal(view, prior);
    else if (returnQuest) showQuest(view, returnQuest, undefined, snapshotFor(view));
  }
  if (action.kind === "modal_page") {
    const returnQuest = view.modal?.returnQuest;
    const snapshot = action.id.startsWith("|modal:list:") || isNavModal(action.id) ? snapshotFor(view) : undefined;
    if (!snapshot || checkEligibility(view, snapshot)) openModal(view, action.id, undefined, snapshot, returnQuest);
  }
  if (action.kind === "modal_pin") {
    const snapshot = snapshotFor(view);
    if (!checkEligibility(view, snapshot)) return;
    const origin = view.modal.tag;
    closeModal(view);
    if (view.campaign.questsById.get(action.id)?.chapterId === view.chapter.id) {
      showQuest(view, action.id, origin, snapshot);
    } else navigateToQuest(view, action.id, snapshot);
    return;
  }
  if (action.kind === "modal_quest") {
    const snapshot = snapshotFor(view);
    if (!checkEligibility(view, snapshot)) return;
    const origin = view.modal.tag;
    const returnQuest = view.modal.returnQuest;
    closeModal(view);
    if (isNavModal(origin)) {
      if (!navigateToQuest(view, action.id, snapshot) && returnQuest) showQuest(view, returnQuest, undefined, snapshot);
    } else {
      showQuest(view, action.id, origin, snapshot);
    }
  }
  if (action.kind === "modal_claim_all") {
    closeModal(view);
    const snapshot = snapshotFor(view);
    if (claimChapter(view, snapshot)) populate(view, snapshot);
  }
  if (action.kind === "modal_campaign") {
    const campaign = campaigns.get(action.id);
    if (!campaign || !scopeFor(view.player, campaign)) return openModal(view, "|modal:no_team|", view.modal.tag);
    const chosen = selectPage(view.player, campaign.id);
    if (!chosen || chosen.campaign.id !== campaign.id) return;
// @addons-begin
    if (!chosen.chapter) explainMissing(view.player, campaign, campaign.chapters);
// @addons-end
    if (!chosen.chapter) return openModal(view, "|modal:no_chapter|", view.modal.tag);
    closeModal(view);
    if (view.bounty) {
      clearBountySlots(view.container);
      view.bounty = undefined;
    }
    Object.assign(view, chosen);
    populate(view);
  }
}

function navTargets(view, quest, snapshot) {
  const { campaign } = view;
  const visible = q => q && visibilityFor(view, q, snapshot) === "visible";
  const prev = (quest.deps ?? []).map(id => campaign.questsById.get(id)).filter(visible);
  const next = campaign.quests.filter(q => (q.deps ?? []).includes(quest.id) && visible(q));
  return { prev: { targets: prev }, next: { targets: next } };
}

// @addons-begin
function explainMissing(player, campaign, chapters) {
  const names = new Set(chapters.flatMap(chapter => campaign?.missingAddons?.(chapter.id) ?? []));
  if (!names.size) return false;
  player.sendMessage({ rawtext: [ui("missing_addons"), { text: " " + [...names].join("\u3001") }] });
  return true;
}
// @addons-end
function navigateToQuest(view, questId, snapshot = snapshotFor(view)) {
  const { player, campaign } = view;
  const target = campaign.questsById.get(questId);
  if (!target) return false;
// @links-begin
  // This page shows the quest too, so there is no need to leave it.
  if (view.chapter && linkOn(campaign, view.chapter, view.page, questId) &&
      visibilityOn(campaign, view.chapter, view.page, target, snapshot) === "visible") {
    showQuest(view, questId, undefined, snapshot);
    return true;
  }
// @links-end
  const targetChapter = campaign.chapters.find(entry => entry.id === target.chapterId);
  if (!targetChapter || !canUseChapter(view, targetChapter, snapshot)) {
// @addons-begin
    if (targetChapter && explainMissing(player, campaign, [targetChapter])) return false;
// @addons-end
    player.sendMessage(ui("chapter_locked"));
    return false;
  }
  if (visibilityFor(view, target, snapshot) !== "visible") return false;
  if (target.chapterId !== view.chapter?.id || target.pageId !== view.page?.id) {
    view.chapter = targetChapter;
    view.page = targetChapter.pages.find(entry => entry.id === target.pageId) ?? targetChapter.pages[0];
    populate(view, snapshot);
  }
  showQuest(view, target.id, undefined, snapshot);
  return true;
}

// A short quest clears what a longer one before it left in the slots for entries 7-12.
function fillDetail(detail) {
  while (detail.slots.length < modalStart - detail.start) detail.slots.push(undefined);
}

// @exclusive-begin
/** "Choose only one" until a route is taken, "another route was chosen" on what that closed. */
function routeTag(quest, record, snapshot) {
  if (snapshot.closed?.(quest.id)) return "|closed|";
  return quest.exclusiveGroup && !record.complete ? "|pick|" : "";
}
// @exclusive-end
function updateDetail(view, snapshot = snapshotFor(view), knownState) {
  const { detail, container, scope, campaign } = view;
  const record = snapshot.record(detail.quest.id);
  const state = knownState ?? stateFor(scope, campaign, detail.quest, record, snapshot);
  const cycle = record.cycle ?? 0;
  if (detail.pending && (detail.pending.revision !== record.revision || (detail.pending.cycle ?? 0) !== cycle || detail.state !== state)) detail.pending = undefined;
  detail.state = state;
  detail.revision = record.revision;
  detail.cycle = cycle;
  const cooldownMs = cooldownRemainingMs(detail.quest, record);
  detail.inCooldown = cooldownMs > 0;
  detail.cooldownTick = system.currentTick;
  const counts = new Map();
  counts.samples = new Map();
  const carried = detail.quest.conditions.some(entry => entry.type === "collect")
    ? inventory(view.player) : undefined;
  if (carried) for (let i = 0; i < carried.size; i++) {
    const item = carried.getItem(i);
    if (!item) continue;
    counts.set(item.typeId, (counts.get(item.typeId) ?? 0) + item.amount);
    if (!counts.samples.has(item.typeId)) counts.samples.set(item.typeId, item);
  }
  const scores = new Map();
  for (const entry of detail.quest.conditions) {
    if (entry.type !== "scoreboard" || scores.has(entry.objective)) continue;
    try {
      const objective = world.scoreboard?.getObjective(entry.objective);
      scores.set(entry.objective, objective ? objective.getScore(view.player) : undefined);
    } catch {
      scores.set(entry.objective, undefined);
    }
  }
  detail.slots = detailSlots(
    detail.quest, record, state, detail.pending,
    (id, entry) => entry ? collectCount(counts, entry) : counts.get(id) ?? 0, cooldownMs, id => scores.get(id),
    detail.choice, navTargets(view, detail.quest, snapshot), detail.lottery, undefined, pinStatus(view, detail.quest, snapshot),/*@journal*/ Boolean(view.journal),/*@end*//*@exclusive*/ routeTag(detail.quest, record, snapshot),/*@end*/
  );
// @journal-begin
  if (view.journal) {
    // Pages with a flowchart replace "Check now" (and the empty slot after the
    // quest is finished) with the flowchart entry. Claim buttons keep the slot.
    const idle = !detail.pending && !detail.lottery && !Number.isInteger(detail.choice);
    if (idle && layouts[campaign.id][detail.quest.chapterId][detail.quest.pageId].flow &&
      (!detail.slots[1] || detail.slots[1].action?.kind === "inspect")) {
      detail.slots[1] = { text: "|enabled|flowchart|", action: { kind: "flow" } };
    }
    detail.slots[3] = !detail.pending && !detail.lottery && !Number.isInteger(detail.choice) && relatedQuests(view, snapshot)
      ? { text: "|enabled|related|", action: { kind: "related" } } : undefined;
  }
// @journal-end
// @edit-begin
  // Dialogs use this slot, and cover the button.
  if (!detail.pending && !detail.lottery && !Number.isInteger(detail.choice) && mayEdit(view.player)) detail.slots[29] = { text: "|edit|", action: { kind: "edit" } };
// @edit-end
  fillDetail(detail);
// @edit-begin
  decorateDetail(view);
// @edit-end
// @related-begin
  fillRelated(view, snapshot);
// @related-end
// @blocks-begin
  placeBlocks(detail, campaign.id + "/" + detail.quest.id);
// @blocks-end
  detail.slots.forEach((entry, i) => syncSlot(container, detail.start + i, entry));
  syncSlot(container, 0, { text: detailPageTag(view.slots[0].text, detail.id) });
// @journal-begin
  if (view.journal && JOURNAL_SLOT_DEBUG) {
    const tags = detail.quest.conditions.flatMap((_, i) => [
      `${5 + i}=${container.getItem(detail.start + 5 + i)?.nameTag ?? ""}`,
      `${31 + i}=${container.getItem(detail.start + 31 + i)?.nameTag ?? ""}`,
    ]);
    console.warn("[TZGQ journal] " + detail.quest.id + " " + tags.join(" "));
  }
// @journal-end
}

// Lottery panel for random rewards (docs/spec/lottery.md). The reward is claimed when the spin starts;
// the roll only shows where it landed, so leaving mid-spin loses nothing and cannot reroll.
function lotteryPick(view, quest, reward, snapshot = snapshotFor(view)) {
  const saved = snapshot.record(quest.id).rewards?.[reward.id];
  return Number.isInteger(saved?.pick) ? saved.pick : undefined;
}

function lotteryFinish(view, lottery) {
  const reward = view.detail.quest.rewards[lottery.rewardIndex];
  lottery.phase = "done";
  lottery.position = lottery.pick;
  lottery.sub = 0;
  try {
    view.player.playSound("random.levelup", { pitch: 1.1 });
    if (lotteryBigWin(reward.pool[lottery.pick]?.reward?.rarity)) view.player.playSound("random.totem", { volume: 0.6 });
  } catch { /* sounds are best effort */ }
}

/** Moves a spin along its ease-out curve; true when the panel changed. Idle scrolling is a UI animation. */
function lotteryTick(view) {
  const lottery = view.detail?.lottery;
  if (lottery?.phase !== "spin") return false;
  const reward = view.detail.quest.rewards[lottery.rewardIndex];
  const elapsed = system.currentTick - lottery.started;
  if (elapsed >= LOTTERY_SPIN_TICKS) {
    lotteryFinish(view, lottery);
    return true;
  }
  const frame = lotteryFrame(elapsed, lottery.distance, reward.pool.length);
  if (frame.position === lottery.position && frame.sub === lottery.sub) return false;
  if (frame.cells !== lottery.cells) {
    try { view.player.playSound("note.hat", { pitch: 0.9 + elapsed / LOTTERY_SPIN_TICKS, volume: 0.9 }); } catch { /* best effort */ }
  }
  Object.assign(lottery, frame);
  return true;
}

function openLottery(detail, campaignId, questId, action, pick) {
  detail.lottery = {
    rewardIndex: action.rewardIndex, position: Number.isInteger(pick) ? pick : 0, sub: 0, phase: "idle",
    art: lotteryArt[`${campaignId}/${questId}/${action.entry.id}`] ?? [],
  };
}

function lotteryAction(view, action, snapshot) {
  const { detail, player, campaign, scope } = view;
  if (action.kind === "lottery_open") {
    const pick = lotteryPick(view, detail.quest, action.entry, snapshot);
    openLottery(detail, campaign.id, detail.quest.bountyId ?? detail.quest.id, action, pick);
  } else if (action.kind === "lottery_back" || action.kind === "lottery_ok") {
    detail.lottery = undefined;
  } else if (action.kind === "lottery_skip") {
    if (detail.lottery?.phase === "spin") lotteryFinish(view, detail.lottery);
  } else if (action.kind === "lottery_spin" && detail.lottery?.phase === "idle") {
    const result = claim(player, campaign, scope, detail.quest, action.entry, snapshot);
    if (result && result !== "success") player.sendMessage(ui(result));
    const pick = lotteryPick(view, detail.quest, action.entry, snapshot);
    if (pick === undefined) return;
    Object.assign(detail.lottery, {
      phase: "spin", pick, position: 0, sub: 0, cells: 0, started: system.currentTick,
      distance: lotteryDistance(pick, action.entry.pool.length),
    });
    try { player.playSound("beacon.activate", { pitch: 1.6, volume: 0.6 }); } catch { /* best effort */ }
  }
}

function pollDetail(view) {
// @journal-begin
  if (view.journal?.flow) return pollJournalFlow(view);
// @journal-end
  const { detail, player, campaign, scope, container } = view;
  const snapshot = snapshotFor(view);
  let cooldownRefresh = false;
  if (detail.quest.repeatable && detail.inCooldown && system.currentTick - (detail.cooldownTick ?? 0) >= CHAPTER_CHECK_TICKS) {
    rollRepeatable(scope, campaign, detail.quest, snapshot);
    cooldownRefresh = true;
  }
  const record = snapshot.record(detail.quest.id);
  const cycle = record.cycle ?? 0;
  const clicked = detail.slots.findIndex((entry, i) => entry?.action &&
    (container.getItem(detail.start + i)?.amount !== 2 || container.getItem(detail.start + i)?.typeId !== BUTTON));
  const progressChanged = record.revision !== detail.revision || cycle !== (detail.cycle ?? 0) ||
    (view.eligibility && progressRevision(scope) !== view.eligibility.revision);
  const checking = progressChanged || cooldownRefresh || eligibilityDue(view);
  if (checking ? !checkEligibility(view, snapshot) : clicked >= 0 && !scopeMatches(view)) {
    clearButtons(player);
    forget(player.id);
    return;
  }
  const state = checking ? stateFor(scope, campaign, detail.quest, record, snapshot) : detail.state;
  const dirty = container.getItem(0)?.nameTag !== detailPageTag(view.slots[0].text, detail.id) ||
    detail.slots.some((entry, i) => {
      const stack = container.getItem(detail.start + i);
// @blocks-begin
      if (entry?.block) return stack?.typeId !== shownBlock(entry.block);
// @blocks-end
      return entry ? stack?.typeId !== BUTTON || stack.amount !== (entry.action ? 2 : 1) || stack.nameTag !== entry.text : Boolean(stack);
    });
// @journal-begin
  if (view.journal && clicked < 0) {
    const index = pressedSlot(container, view.slots, 0);
    if (index >= 0) {
      clearButtons(player);
      syncSlot(container, index, view.slots[index]);
      return activate(view, view.slots[index].action);
    }
  }
// @journal-end
  let graphChanged = false;
  view.slots.forEach((entry, i) => {
    if (/*@journal*/!view.journal && /*@end*/entry.action && syncSlot(container, i, entry)) graphChanged = true;
  });
  if (dirty || graphChanged) clearButtons(player);
  if (record.revision !== detail.revision || cycle !== (detail.cycle ?? 0) || state !== detail.state) {
    detail.pending = undefined;
    detail.choice = undefined;
  } else if (clicked >= 0) {
    const action = detail.slots[clicked].action;
    if (["pin", "unpin", "pin_limit"].includes(action.kind)) {
      togglePin(view, detail.quest, snapshot);
// @journal-begin
      if (view.journal) refreshJournal(view, snapshot);
// @journal-end
      updateDetail(view, snapshot);
      return;
    }
// @edit-begin
    if (action.kind === "edit") {
      const { quest } = detail;
      clearButtons(player);
      // At once: a second look at the slots before the book is gone would open a second window.
      invalidateQuestBook(player.id);
      openEditor(player, campaign, quest);
      return;
    }
// @edit-end
    if (action.kind === "back") {
      const origin = detail.returnModal;
      resetDetail(view, populate);
      if (origin) openModal(view, origin);
      return;
    }
// @journal-begin
    if (view.journal && action.kind === "flow") return showJournalFlow(view, view.chapter, view.page, snapshot);
    if (view.journal && action.kind === "related") {
      Object.assign(view.journal, { related: relatedQuests(view, snapshot), filter: "all", page: 0, scope: undefined, folded: new Set() });
      refreshJournal(view, snapshot, true);
      if (view.detail === detail) updateDetail(view, snapshot);
      return;
    }
// @journal-end
// @related-begin
    if (action.kind === "related_quest") {
// @journal-begin
      const target = campaign.questsById.get(action.id);
      if (view.journal && canUseChapter(view, campaign.chapters.find(entry => entry.id === target?.chapterId), snapshot)) {
        selectJournalQuest(view, action.id, snapshot);
        if (view.detail?.quest === target) revealJournalQuest(view, target, snapshot);
        return refreshJournal(view, snapshot);
      }
// @journal-end
      if (!navigateToQuest(view, action.id, snapshot)) updateDetail(view, snapshot, state);
      return;
    }
// @related-end
    if (action.kind === "nav_prev" || action.kind === "nav_next") {
      const nav = navTargets(view, detail.quest, snapshot);
      const targets = action.kind === "nav_prev" ? nav.prev.targets : nav.next.targets;
      // One target jumps directly; several open the list beside the arrow, over the detail, and closing
      // the list restores the detail as it was (docs/spec/ftb-parity.md §3).
      if (targets.length === 1) {
        if (navigateToQuest(view, targets[0].id, snapshot)) return;
      } else if (targets.length >= 2) {
        const tag = `|modal:${action.kind === "nav_prev" ? "deps" : "next"}:${campaign.id}:${detail.quest.id}|`;
        clearButtons(player);
// @edit-begin
        // The exported list names the exported quests. Others get a list whose rows the script fills in.
        const known = bookModals.find(entry => entry.tag === tag)?.rows.map(entry => entry.action.id) ?? [];
        if (targets.some(target => !known.includes(target.id)) || known.some(id => !targets.some(target => target.id === id) && campaign.questsById.get(id)?.edited)) {
          openModal(view, `|modal:${action.kind === "nav_prev" ? "deps" : "next"}:*${Math.min(targets.length, MODAL_ROWS)}|`, undefined, snapshot, undefined, targets);
          if (view.modal) return;
        }
// @edit-end
        openModal(view, tag, undefined, snapshot);
        if (view.modal) return;
      }
      updateDetail(view, snapshot, state);
      return;
    }
    if (action.kind.startsWith("lottery_")) {
      lotteryAction(view, action, snapshot);
      updateDetail(view, snapshotFor(view));
      return;
    }
    const { pending, choice, execute } = detailAction(action, detail.pending, record.revision, cycle);
    detail.pending = pending;
    detail.choice = choice;
    if (execute?.kind === "inspect") inspect(player, campaign, scope, false, detail.quest, snapshot);
    else if (execute?.kind === "claim_all_quest") claimBatch(view, [detail.quest], snapshot);
    else if (execute?.kind === "choice_pick") {
      const result = claimChoice(player, campaign, scope, detail.quest, execute.entry, execute.optionIndex, snapshot);
      if (result && result !== "success") player.sendMessage(ui(result));
    } else if (execute) {
      const result = execute.kind === "claim" ? claim(player, campaign, scope, detail.quest, execute.entry, snapshot) :
        submit(player, campaign, scope, detail.quest, execute.entry, snapshot);
      if (result && result !== "success") player.sendMessage(ui(result));
      if (execute.kind !== "claim" && result === "success") inspect(player, campaign, scope, true, undefined, snapshot);
    }
  } else if (lotteryTick(view)) {
    updateDetail(view, snapshot, state);
    return;
  } else if (!dirty && !graphChanged && !progressChanged && !cooldownRefresh) return;
  const changed = progressChanged || state !== detail.state || progressRevision(scope) !== view.eligibility?.revision;
  if (changed) refreshGraph(view, snapshot);
  updateDetail(view, snapshot, changed ? undefined : state);
}

const BOUNTY_CAPACITY = 8;

function clearBountySlots(container) {
  for (let slot = 1; slot < modalStart; slot++) syncSlot(container, slot);
  for (let index = 0; index < BOUNTY_CAPACITY * 2; index++) syncSlot(container, bountyDefinitions[0].metadataStart + index);
}

function writeBountySlots(container, slots) {
  for (let index = 1; index < slots.length; index++) syncSlot(container, index, slots[index]);
  syncSlot(container, 0, slots[0]);
}

// @journal-begin
/** Six-unit cells taken by a value; the leader dots end that far from the right. */
const valueCells = text => Math.min(11, Math.ceil([...String(text)].reduce((width, char) => width + (char === " " ? 4 : char === "." ? 2 : 6), 0) / 6));

function renderJournalBoard(view, board) {
  const { container, bounty } = view;
  const { state, benefits, tick } = board;
  const { def } = bounty;
  const m = def.metadataStart;
  const slots = Array(27);
  const click = (kind, text, extra) => ({ text, action: { kind, ...extra } });
  const countdown = end => formatCooldown(Math.max(0, end - tick) * 50);
  let cells = "";
  const value = (offset, text) => {
    cells += "|w" + offset + ":" + valueCells(text) + "|";
    syncSlot(container, m + offset, { text: "§r" + text });
  };
  const unlocks = (def.reputation?.unlocks ?? []).flatMap(u => Array(u.slots ?? 0).fill(u.at)).sort((a, b) => a - b);
  const total = Math.min(8, def.slots + unlocks.length);
  slots[1] = click("all", bounty.active ? "|normal|" : "|selected|");
  slots[2] = click("active", bounty.active ? "|selected|" : "|normal|");
  def.rarities.forEach((rarity, i) => {
    slots[4 + i] = click("rarity", rarity === bounty.rarity ? "|selected|" : "|ribbon|", { rarity });
  });
  slots[12] = { text: "|enabled|" };
  slots[13] = click("close");
  slots[16] = click("campaigns");
  slots[17] = click("info");
  let selected = "|info|";
  const rows = [];
  for (let i = 0; i < total; i++) {
    const slot = state.slots[i];
    const offer = bountyOffer(slot, def);
    const locked = i >= benefits.slots && !offer;
    if (bounty.active && (!offer || slot.state === "offered")) continue;
    if (bounty.rarity && offer?.rarity !== bounty.rarity) continue;
    const icon = !offer ? locked ? "locked" : "waiting" : state.lock === slot.instance ? "pinned"
      : slot.state === "failed" ? "failed" : slot.state === "ready" ? "claimable" : "active";
    if (bounty.special === i && !offer) {
      selected = "|special||" + icon + "|";
      value(13, locked ? unlocks[i - def.slots] : countdown(slot?.readyAt ?? state.nextRefresh));
    }
    const key = offer?.titleKey ?? (locked ? "tzgq.ui.journal_locked" : "tzgq.ui.bounty_waiting");
    slots[18 + i] = click("row", undefined, { index: i, instance: offer && slot.instance });
    rows.push({ i, icon, key });
  }
  if (selected === "|info|") bounty.special = undefined;
  const waiting = selected.includes("|waiting|") ? bounty.special : undefined;
  if (bounty.detail) {
    const slot = state.slots[bounty.detail.index];
    const offer = bountyOffer(slot, def);
    selected = "|detail:" + offer.detailId + "|panel:01|overlay|";
  }
  slots[0] = { text: def.page + selected + "|scope:" + (bounty.rarity ?? "all") + "|" };
  const labels = Array(8);
  rows.forEach(({ i, icon, key }, index) => {
    let flags = "|show||" + icon + "|";
    if (i === (bounty.detail?.index ?? bounty.special)) flags += "|selected|";
    if (index === rows.length - 1) flags += "|last|";
    else {
      flags += "|cont|";
      for (const n of [2, 3]) if (JOURNAL_WIDE[key] >= n) flags += "|l" + n + "c|";
    }
    labels[i] = { text: journalName(flags, key) };
  });
  for (let i = 0; i < 8; i++) syncSlot(container, m + i, labels[i]);
  value(8, board.reputation);
  value(9, state.completed ?? 0);
  value(10, state.slots.filter(s => bountyOffer(s, def) && ["active", "ready"].includes(s.state)).length + "/" + def.maxActive);
  value(11, countdown(state.nextRefresh));
  if (def.reroll) {
    // Board info refreshes every slot; an empty slot's page refreshes only that slot.
    const status = bountyRerollStatus(view.player, board, waiting, def);
    const { type, unit } = def.reroll.cost;
    value(12, type === "item" ? status.amount + "x" : unit === "levels" ? "Lv." + status.amount : status.amount);
    syncSlot(container, m + 14, { text: (status.canReroll ? "|refreshable|" : "|disabled|") + (status.amount ? "|paid|" : "|free|") });
    if (status.canReroll && (selected === "|info|" || waiting !== undefined)) slots[26] = click("reroll", "|enabled|", { index: waiting });
  }
  syncSlot(container, m + 15, { text: cells });
  bounty.slots = slots;
  writeBountySlots(container, slots);
}

function pollJournalBoard(view, board) {
  const { bounty, player, container } = view;
  const { def } = bounty;
  const clicked = pressedSlot(container, bounty.slots, 0);
  if (clicked <= 0) return false;
  let action = bounty.slots[clicked].action;
  clearButtons(player);
  syncSlot(container, clicked, bounty.slots[clicked]);
  if (bounty.detail?.pending || bounty.detail?.lottery || bounty.detail?.choice !== undefined) return true;
  if (action.kind === "campaigns") {
    openModal(view, "|modal:campaign|");
    return true;
  }
  if (action.kind === "close") {
    clearBountySlots(container);
    view.bounty = undefined;
    const snapshot = snapshotFor(view);
    refreshJournal(view, snapshot);
    if (view.detail) updateDetail(view, snapshot);
    return true;
  }
  if (bounty.detail) closeBountyDetail(view);
  bounty.special = undefined;
  if (action.kind === "active" || action.kind === "all") bounty.active = action.kind === "active";
  if (action.kind === "rarity") bounty.rarity = bounty.rarity === action.rarity ? undefined : action.rarity;
  if (action.kind === "reroll") {
    const done = rerollBounties(player, action.index, def);
    board = readBountyBoard(player, def);
    // Show the bounty that replaced the empty slot.
    const slot = board.state.slots[action.index];
    if (done && bountyOffer(slot, def)) action = { kind: "row", index: action.index, instance: slot.instance };
  }
  if (action.kind === "row") {
    const slot = board.state.slots[action.index];
    const offer = bountyOffer(slot, def);
    if (!offer && !action.instance) bounty.special = action.index;
    if (offer && slot.instance === action.instance) {
      bounty.detail = { index: action.index, instance: action.instance, start: def.detailStart, slots: [] };
      drawBountyDetail(view, board, slot, offer);
    }
  }
  renderJournalBoard(view, board);
  return true;
}
// @journal-end
// @signs-begin
/** From one hour on, seconds are left out so the time fits. */
const signTime = ms => formatCooldown(ms).replace(/(h \d+m) \d+s$/, "$1");
const timed = text => ({ status: "time", clock: `|clock:${[...text].reduce((width, char) => width + (char === " " ? 4 : 6), 0)}|`, text });
/** The bottom right of a sign: a badge for what to do next, and its label or the time or progress so far. */
function signStatus(view, board, slot, offer) {
  if (slot.state === "failed") return { status: "failed", text: slot.deadline !== undefined ? "tzgq.ui.bounty_timed_out" : "tzgq.ui.bounty_lost" };
  if (slot.state === "ready") return { status: "ready", text: "tzgq.ui.bounty_claim_now" };
  if (slot.state === "offered") return offer.timeLimitMinutes ? timed(signTime(offer.timeLimitMinutes * 60000).replace(/ 0s$/, "")) : {};
  const { conditions } = offer.quest;
  const record = slot.record ?? { conditions: {} };
  // The inventory is only counted again after it changed.
  const counts = () => view.bounty.counts ??= countInventory(view.player);
  if (readyToSubmit(record, offer.quest, counts)) return { status: "submit", text: "tzgq.ui.bounty_hand_in" };
  if (slot.deadline !== undefined) return timed(signTime(Math.max(0, slot.deadline - board.tick) * 50));
  const done = conditions.filter(entry => record.conditions[entry.id]?.done).length;
  if (conditions.length > 1) return { text: `${done}/${conditions.length}` };
  const [entry] = conditions;
  const target = entry.count ?? 1;
  const count = done ? target : entry.type === "collect" ? collectCount(counts(), entry) : record.conditions[entry.id]?.count ?? 0;
  return { text: `${Math.min(target, count)}/${target}` };
}
// @signs-end
function renderBountyBoard(view, board) {
// @journal-begin
  if (view.bounty.def.journal) return renderJournalBoard(view, board);
// @journal-end
  const { def } = view.bounty;
  const slots = Array(31).fill(undefined);
  slots[0] = { text: def.page };
  for (let index = 0; index < BOUNTY_CAPACITY; index++) {
    const slot = board.state.slots[index];
    const bounty = bountyOffer(slot, def);
    const locked = index >= board.benefits.slots;
    const tick = bounty ? slot.state === "active" ? slot.deadline : undefined : locked ? undefined : slot?.readyAt ?? board.state.nextRefresh;
    /*@signs*/if (!def.signs || !bounty) /*@end*/syncSlot(view.container, def.metadataStart + index,
      tick === undefined ? undefined : { text: "§r" + formatCooldown(Math.max(0, tick - board.tick) * 50) });
    syncSlot(view.container, def.metadataStart + BOUNTY_CAPACITY + index,
      bounty ? { text: `|offer:${bounty.id}|` } : undefined);
    if (!bounty) {
      slots[1 + index] = { text: locked ? "|barrier||rep_locked|" : "|barrier||slot_empty|" };
      slots[9 + index] = { text: "textures/tzgq/start_concealed_hidden" };
      slots[21 + index] = { text: /*@signs*/def.signs ? "textures/tzgq/bounty/hanging_sign_oak_no_chains" : /*@end*/"textures/tzgq/bounty/empty_no_chains" };
      continue;
    }
// @signs-begin
    if (def.signs) {
      const { status, text, clock } = signStatus(view, board, slot, bounty);
      // Figures are shown as they are, so §r clears the italics of an item name. Badges stand beside language keys.
      syncSlot(view.container, def.metadataStart + index, text ? { text: (clock || !status ? "§r" : "") + text } : undefined);
      slots[index + 1] = { text: `|bty:${slot.state}||urg:${slot.state === "failed" ? "none" : bounty.urgency}||ink:${bounty.ink}|` + /*@cards*/`|rar:${bounty.rarity}|` + /*@end*/
        (clock ?? (status ? `|badged||st:${status}|` : "")) + (clock || !status ? "|plain|" : ""), action: { kind: "detail", index, instance: slot.instance } };
      slots[21 + index] = { text: `textures/tzgq/bounty/hanging_sign_${bounty.wood}_no_chains` };
      slots[9 + index] = { text: bounty.iconTexture };
      continue;
    }
// @signs-end
    const text = `|bty:${slot.state}||wood:${bounty.wood}||urg:${slot.state === "failed" ? "none" : bounty.urgency}|`;
    slots[index + 1] = { text, action: { kind: "detail", index, instance: slot.instance } };
    slots[21 + index] = { text: `textures/tzgq/bounty/hanging_sign_${bounty.wood}_no_chains` };
    slots[9 + index] = { text: bounty.iconTexture };
  }
  slots[17] = { text: "§r" + board.reputation };
  slots[18] = { text: "§r" + formatCooldown(Math.max(0, board.state.nextRefresh - board.tick) * 50) };
// @signs-begin
  if (def.signs) slots[18].text = "§r" + signTime(Math.max(0, board.state.nextRefresh - board.tick) * 50);
// @signs-end
  if (def.reroll) {
    const { amount, affordable, canReroll } = bountyRerollStatus(view.player, board, undefined, def);
    slots[19] = canReroll ? { text: "|enabled|", action: { kind: "reroll" } } : { text: "|disabled|" };
// @signs-begin
    if (def.signs) slots[19].text += `|${affordable ? "price" : "need"}:${amount}|`;
    else
// @signs-end
    slots[30] = { text: `|${affordable ? "price" : "need"}:${amount}|` };
  }
  slots[20] = { action: { kind: "campaigns" } };
  slots[29] = { action: { kind: "close" } };
// @signs-begin
  if (def.signs) slots[30] = { action: { kind: "return" } };
// @cards-begin
  if (def.cards) {
    // The orders have no planks, and their column shows how many bounties are taken.
    slots.fill(undefined, 21, 29);
    slots[30] = { text: "§r" + board.state.slots.filter(slot => bountyOffer(slot, def) && ["active", "ready"].includes(slot.state)).length + "/" + def.maxActive };
  }
// @cards-end
// @signs-end
  view.bounty.slots = slots;
  writeBountySlots(view.container, slots);
}

function pressedSlot(container, slots, start) {
  return slots.findIndex((entry, index) => {
    if (!entry?.action) return false;
    const item = container.getItem(index + start);
    return item?.typeId !== BUTTON || item.amount !== 2;
  });
}

function bountyScores(player, id) {
  try { return world.scoreboard?.getObjective(id)?.getScore(player); }
  catch { return undefined; }
}

function markBountyInventory(player) {
  const detail = views.get(player.id)?.bounty?.detail;
  if (detail) detail.inventoryDirty = true;
// @signs-begin
  const bounty = views.get(player.id)?.bounty;
  if (bounty) bounty.counts = undefined;
// @signs-end
}

function drawBountyDetail(view, board, slot, offer, force = false) {
  const { detail, def } = view.bounty;
  const { player, container } = view;
  const record = slot.record ?? { revision: 0, conditions: {}, rewards: {} };
// @addons-begin
  // Missing offers retain their saved slot, but do not count against the active limit.
  if (board.state.slots.some(entry => (entry.state === "active" || entry.state === "ready") && !bountyOffer(entry, def))) {
    board = { ...board, state: { ...board.state, slots: board.state.slots.filter(entry => bountyOffer(entry, def)) } };
  }
// @addons-end
  const activeCount = board.state.slots.filter(entry => entry.state === "active" || entry.state === "ready").length;
  const remainingMs = slot.state === "active" && slot.deadline ? Math.max(0, slot.deadline - board.tick) * 50 : 0;
  const canAccept = activeCount < def.maxActive && detail.index < board.benefits.slots;
  const conditions = offer.quest.conditions;
  if (!detail.collected || detail.inventoryDirty) {
    const collect = conditions.filter(entry => entry.type === "collect");
    const counts = collect.length ? countInventory(player) : undefined;
    detail.collected = new Map(collect.map(entry => [entry.id, collectCount(counts, entry)]));
    detail.inventoryDirty = false;
  }
  const scores = new Map();
  const values = [slot.state, record.revision, canAccept, Math.ceil(remainingMs / 1000)];
  for (const entry of conditions) {
    if (entry.type === "collect") values.push(detail.collected.get(entry.id));
    if (entry.type === "scoreboard") {
      const score = bountyScores(player, entry.objective);
      scores.set(entry.objective, score);
      values.push(score);
    }
  }
  if (!force && detail.rendered && values.every((value, i) => value === detail.rendered[i])) return;
  const ctx = activeBountyCampaign(player, true);
  const quest = ctx?.campaign.questsById.get(bountyQuestId(def, slot.instance)) ?? offer.quest;
  detail.quest = quest;
  const state = slot.state === "failed" || slot.state === "offered" ? "locked" : slot.state === "ready" ? "claimable" : "active";
  if (slot.state === "failed") detail.pending = undefined;
  detail.slots = detailSlots(quest, record, state, detail.pending, (_, entry) => detail.collected.get(entry.id), 0,
    id => scores.get(id), detail.choice, undefined, detail.lottery, {
      state: slot.state, canAccept, remainingMs,
    }/*@journal*/, ...(def.journal ? [undefined, true] : [])/*@end*/);
// @journal-begin
  if (def.journal && !detail.pending && !detail.lottery && detail.choice === undefined) {
    const stamp = { offered: "locked", active: "active", ready: "claimable", failed: "complete" }[slot.state];
    const button = detail.slots[1]?.action?.kind.slice(7) ?? "limit";
    detail.slots[4].text += "|stamp_" + stamp + "||button_" + button + "|";
    if (remainingMs) detail.slots[2].text = "§r" + formatCooldown(remainingMs);
    if (slot.state === "offered") {
      detail.slots[4].text += board.state.lock === slot.instance ? "|unlock|" : "|lock|";
      detail.slots[38] = { text: "|enabled|", action: { kind: "lock" } };
    }
  }
// @journal-end
  fillDetail(detail);
// @blocks-begin
  placeBlocks(detail, BOUNTY_CAMPAIGN + "/" + offer.quest.id);
// @blocks-end
  detail.slots.forEach((entry, index) => syncSlot(container, detail.start + index, entry));
// @journal-begin
  if (!def.journal)
// @journal-end
  syncSlot(container, 0, { text: `${def.page}|detail:${offer.detailId}|bounty_panel||overlay|` });
  detail.rendered = values;
}

function closeBountyDetail(view) {
  const { detail } = view.bounty;
  detail.slots.forEach((_, index) => syncSlot(view.container, detail.start + index));
  view.bounty.detail = undefined;
}

function handleBountyDetail(view, action, slot) {
  const { player } = view;
  const { detail, def } = view.bounty;
  const { index, instance } = detail;
  if (action.kind === "back") {
    closeBountyDetail(view);
    return;
  }
  // An offer can open a read-only preview without an accepted progress record.
  if (slot.state === "offered" || slot.state === "failed") {
    if (action.kind === "lottery_open") {
      openLottery(detail, BOUNTY_CAMPAIGN, slot.bountyId, action, slot.record?.rewards[action.entry.id]?.pick);
      return;
    }
    if (action.kind === "lottery_back") {
      detail.lottery = undefined;
      return;
    }
  }
  if (slot.state === "failed") {
    if (action.kind === "bounty_cancel_failed" && abandonBounty(player, index, instance, def)) closeBountyDetail(view);
    return;
  }
// @journal-begin
  if (action.kind === "lock") return toggleBountyLock(player, index, instance, def);
// @journal-end
  if (action.kind === "bounty_accept") {
    if (!acceptBounty(player, index, instance, def)) return player.sendMessage(ui("bounty_limit"));
    const ctx = activeBountyCampaign(player);
    if (ctx) inspect(player, ctx.campaign, ctx.scope, false, ctx.campaign.questsById.get(bountyQuestId(def, instance)));
    return;
  }
  const record = slot.record;
  if (!record) return;
  if (action.kind === "bounty_abandon") {
    detail.pending = { kind: "abandon", revision: record.revision };
    return;
  }
  const ctx = activeBountyCampaign(player, true);
  if (!ctx) return;
  const { campaign, scope } = ctx;
  const quest = campaign.questsById.get(bountyQuestId(def, instance));
  if (!quest) return;
  const local = { ...view, ...ctx, detail };
  const snapshot = createProgressSnapshot(scope, campaign);
  if (action.kind.startsWith("lottery_")) {
    lotteryAction(local, action, snapshot);
  } else if (action.kind === "bounty_claim" && slot.state === "ready") {
    for (const [rewardIndex, reward] of quest.rewards.entries()) {
      if (snapshot.record(quest.id).rewards[reward.id]) continue;
      if (reward.type === "choice") {
        detail.choice = rewardIndex;
        break;
      }
      if (reward.type === "random" && reward.animation !== false) {
        lotteryAction(local, { kind: "lottery_open", entry: reward, rewardIndex }, snapshot);
        break;
      }
      claim(player, campaign, scope, quest, reward, snapshot);
    }
  } else {
    const { pending, choice, execute } = detailAction(action, detail.pending, record.revision);
    detail.pending = pending;
    detail.choice = choice;
    if (execute?.kind === "abandon") {
      if (abandonBounty(player, index, instance, def)) closeBountyDetail(view);
      return;
    }
    if (execute) {
      const result = execute.kind === "choice_pick" ? claimChoice(player, campaign, scope, quest, execute.entry, execute.optionIndex, snapshot) :
        execute.kind === "claim" ? claim(player, campaign, scope, quest, execute.entry, snapshot) :
        submit(player, campaign, scope, quest, execute.entry, snapshot);
      if (result && result !== "success") player.sendMessage(ui(result));
    }
  }
  if (!detail.lottery && finishBounty(player, index, instance, def)) closeBountyDetail(view);
}

function pollBounty(view) {
  const { player, container, bounty } = view;
  const { def } = bounty;
  const board = readBountyBoard(player, def);
// @journal-begin
  if (def.journal && pollJournalBoard(view, board)) return;
// @journal-end
  if (bounty.detail) {
    const detail = bounty.detail;
    const slot = board.state.slots[detail.index];
    const offer = bountyOffer(slot, def);
    if (!offer || slot.instance !== detail.instance) {
      closeBountyDetail(view);
    } else {
      let frameChanged = false;
      const pressed = pressedSlot(container, detail.slots, detail.start);
      if (pressed >= 0) {
        clearButtons(player);
        handleBountyDetail(view, detail.slots[pressed].action, slot);
      } else if (detail.lottery?.phase === "spin") frameChanged = lotteryTick({ ...view, detail });
      if (bounty.detail) {
        const latest = pressed >= 0 || frameChanged ? readBountyBoard(player, def) : board;
        const current = latest.state.slots[detail.index];
        if (current?.instance === detail.instance) {
          drawBountyDetail(view, latest, current, offer, pressed >= 0 || frameChanged);
// @journal-begin
          if (def.journal) renderJournalBoard(view, latest);
// @journal-end
          return;
        }
        closeBountyDetail(view);
      }
      return renderBountyBoard(view, readBountyBoard(player, def));
    }
  }
  const clicked = pressedSlot(container, bounty.slots, 0);
  if (clicked > 0) {
    clearButtons(player);
    const action = bounty.slots[clicked].action;
    if (action.kind === "campaigns") return openModal(view, "|modal:campaign|");
// @journal-begin
    if (action.kind === "close" && view.journal) {
      clearBountySlots(container);
      view.bounty = undefined;
      return populate(view);
    }
// @journal-end
    if (action.kind === "close") return forget(player.id);
// @signs-begin
    if (action.kind === "return") {
      // Without a page to go back to (no team, or every chapter locked), choose a campaign instead.
      if (!view.chapter) return openModal(view, "|modal:campaign|");
      clearBountySlots(container);
      view.bounty = undefined;
      return populate(view);
    }
// @signs-end
    if (action.kind === "reroll") rerollBounties(player, undefined, def);
    if (action.kind === "detail") {
      const slot = board.state.slots[action.index];
      const offer = bountyOffer(slot, def);
      if (offer && slot.instance === action.instance) {
        bounty.detail = { index: action.index, instance: action.instance, start: def.detailStart, slots: [] };
        syncSlot(container, clicked, bounty.slots[clicked]);
        drawBountyDetail(view, board, slot, offer);
        return;
      }
    }
  }
  renderBountyBoard(view, clicked > 0 ? readBountyBoard(player, def) : board);
}

function canUseChapter(view, chapter = view.chapter, snapshot = snapshotFor(view)) {
  return chapterForScope(view.scope, view.campaign, chapter, snapshot);
}

const CHAPTER_CHECK_TICKS = 20;

function eligibilityDue(view) {
  const last = view.eligibility;
  return !last || last.chapter !== view.chapter || last.scope !== view.scope ||
    last.revision !== progressRevision(view.scope) || system.currentTick - last.tick >= CHAPTER_CHECK_TICKS;
}

function scopeMatches(view) {
  const live = scopeFor(view.player, view.campaign);
  return view.scope.id === live?.id && view.scope.revision === live?.revision;
}

function checkEligibility(view, snapshot) {
  if (!scopeMatches(view) || !canUseChapter(view, view.chapter, snapshot)) return false;
  view.eligibility = { chapter: view.chapter, scope: view.scope, revision: progressRevision(view.scope), tick: system.currentTick };
  return true;
}

function unavailableModal(view) {
  return view.campaign ? "|modal:no_chapter|" : "|modal:no_team|";
}

function activate(view, action) {
  const { player, campaign, scope } = view;
  const current = scopeFor(player, campaign);
  if (current?.id !== scope.id || current?.revision !== scope.revision) {
    forget(player.id);
    return;
  }
  if (action.kind === "close") {
    forget(player.id);
    return;
  }
  const snapshot = snapshotFor(view);
  if (!canUseChapter(view, view.chapter, snapshot)) return;
// @journal-begin
  if (view.journal) return journalAction(view, action, snapshot);
// @journal-end
  if (action.kind === "quest") return showQuest(view, action.id, undefined, snapshot);
  if (action.kind === "group") {
    const sidebar = sidebarState(view, snapshot);
    sidebar.collapsed[action.id] = !groupCollapsed(sidebar, action.id, action.collapsed === true);
    saveSidebar(view);
    refreshGraph(view, snapshot);
    return;
  }
  if (action.kind === "list") return openModal(view, `|modal:list:${campaign.id}:${view.chapter.id}|`, undefined, snapshot);
  if (action.kind === "back") return openModal(view, "|modal:campaign|");
  if (action.kind === "chapter") {
    const chapter = campaign.chapters.find(entry => entry.id === action.id);
    if (chapter && chapter !== view.chapter && canUseChapter(view, chapter, snapshot)) {
      view.chapter = chapter;
      view.page = rememberedPage(chapter, campaignPreference(readPreference(player), campaign.id)/*@skipPages*/, campaign, snapshot/*@end*/);
    }
  }
  if (action.kind === "prev" || action.kind === "next") {
    const index = view.chapter.pages.indexOf(view.page) + (action.kind === "next" ? 1 : -1);
// @skipPages-begin
    if (view.chapter.pages[index]?.skipWhenEmpty) {
      const target = turnPage(view, action.kind, snapshot);
      if (!target) return;
      view.page = target;
      return populate(view, snapshot);
    }
// @skipPages-end
    view.page = view.chapter.pages[index] ?? view.page;
  }
  if (action.kind === "claim_all") return openModal(view, "|modal:claim_all|");
  if (action.kind === "chapter" || action.kind === "prev" || action.kind === "next") {
    populate(view, snapshot);
  }
}

function showQuest(view, questId, returnModal, snapshot = snapshotFor(view)) {
  const { player, campaign, scope } = view;
  const quest = campaign.questsById.get(questId);
  if (!quest || !view.chapter || !canUseChapter(view, view.chapter, snapshot)) return;
  const linked = /*@links*/linkOn(campaign, view.chapter, view.page, questId) || /*@end*/false;
  if (!linked && quest.chapterId !== view.chapter.id) return;
  if ((linked ? visibilityOn(campaign, view.chapter, view.page, quest, snapshot) : visibilityFor(view, quest, snapshot)) !== "visible") return;
  const layout = layouts[campaign.id][quest.chapterId][quest.pageId];
  const id = layout.details?.[questId];
  if (!id) return;
  rollRepeatable(scope, campaign, quest, snapshot);
  inspect(player, campaign, scope, false, quest, snapshot);
  view.detail = { id, quest, start: layout.detailStart, returnModal };
  updateDetail(view, snapshot);
}

function claimChapter(view, snapshot = snapshotFor(view)) {
  const { player, campaign, scope, chapter } = view;
  const live = scopeFor(player, campaign);
  if (live?.id !== scope.id || live?.revision !== scope.revision || !canUseChapter(view, chapter, snapshot)) return;
  return claimBatch(view, campaign.quests.filter(entry => entry.chapterId === chapter.id && !entry.excludeFromClaimAll), snapshot);
}

function claimBatch(view, quests, snapshot) {
  const { player, campaign, scope } = view;
  let hasUnclaimedChoice = false;
  const batch = campaign.sounds?.rewardClaimed ? { attempted: 0, granted: 0 } : undefined;
  for (const quest of quests) {
    rollRepeatable(scope, campaign, quest, snapshot);
    if (visibilityFor(view, quest, snapshot) !== "visible") continue;
    const record = snapshot.record(quest.id);
    if (!record.complete) continue;
    for (const reward of quest.rewards) {
      if (Object.hasOwn(record.rewards, reward.id)) continue;
      if (reward.type === "choice") {
        hasUnclaimedChoice = true;
        continue;
      }
      const result = batch ? claim(player, campaign, scope, quest, reward, snapshot, batch)
        : claim(player, campaign, scope, quest, reward, snapshot);
      if (result && result !== "success") player.sendMessage(ui(result));
    }
  }
  if (batch) finishRewardBatch(player, campaign, batch);
  if (hasUnclaimedChoice) player.sendMessage(ui("choice_pending"));
  return true;
}

/** Opens the book at the quest chosen in the search. */
function openAt(view, { campaign: id, quest: questId }) {
  const chosen = selectPage(view.player, id);
  if (chosen?.campaign.id !== id) return false;
  const quest = chosen.campaign.questsById.get(questId);
  const chapter = chosen.campaign.chapters.find(entry => entry.id === quest?.chapterId);
  const snapshot = createProgressSnapshot(chosen.scope, chosen.campaign);
  if (!chapter || !chapterForScope(chosen.scope, chosen.campaign, chapter, snapshot)) return false;
  if (view.detail) resetDetail(view, () => {});
  Object.assign(view, chosen, { chapter, page: chapter.pages.find(entry => entry.id === quest.pageId) ?? chapter.pages[0] });
  populate(view, snapshot);
  showQuest(view, questId, undefined, snapshot);
  return true;
}

// @edit-begin
/** The QR codes take the place of the whole book. */
function drawCodePage(view) {
  drawCodes(view.codes, view.container.size, (slot, entry) => syncSlot(view.container, slot, entry));
}

function openCodes(view) {
  if (!mayEdit(view.player)) return false;
  view.codes = newCodes();
  drawCodePage(view);
  return true;
}

function pollCodes(view) {
  const { player, container, codes } = view;
  const taken = codes.slots.findIndex((entry, slot) => slot > 0 && entry && (container.getItem(slot)?.typeId !== BUTTON || container.getItem(slot).amount !== (entry.action ? 2 : 1)));
  if (taken < 0) return;
  clearButtons(player);
  const { action } = codes.slots[taken];
  if (!action || !pressCodes(codes, action)) return drawCodePage(view);
  view.codes = undefined;
  container.clearAll();
  if (view.chapter && canUseChapter(view)) populate(view);
  else openModal(view, unavailableModal(view));
}

// @edit-end
function markOpened(player, entity) {
  if (!player?.isValid || player.typeId !== "minecraft:player" || entity.typeId !== VIEW) return;
  const view = views.get(player.id);
  if (view?.entity.id !== entity.id || !view.container) return;
  try {
    view.openRevision = (view.openRevision ?? 0) + 1;
    if (view.open) clearButtons(player);
    if (view.modal) closeModal(view);
    view.codes = undefined; // @edit
    view.open = true;
    const aim = takeAimedQuest(player.id);
    if (aim?.codes && openCodes(view)) return; // @edit
    if (aim && /*@edit*/!aim.codes && /*@end*/openAt(view, aim)) return;
    if (!view.chapter || !canUseChapter(view)) Object.assign(view, selectPage(player, view.campaign?.id));
// @addons-begin
    if (!view.chapter && view.campaign) explainMissing(player, view.campaign, view.campaign.chapters);
// @addons-end
    if (!view.chapter) openModal(view, unavailableModal(view));
    else if (view.detail) resetDetail(view, populate);
    else populate(view);
  } catch (error) {
    forget(player.id);
    console.warn("[TZGQ] Chest open: " + error);
  }
}

function bookTarget(player) {
  const eye = player.getHeadLocation();
  const look = player.getViewDirection();
  const length = Math.hypot(look.x, look.y, look.z) || 1;
  const front = 1.1;
  let distance = front;
  try {
    const hit = player.getBlockFromViewDirection({ maxDistance: front + 0.5 });
    if (hit) {
      const block = hit.block.location;
      const face = hit.faceLocation ?? { x: 0.5, y: 0.5, z: 0.5 };
      distance = Math.max(0.35, Math.min(front,
        Math.hypot(block.x + face.x - eye.x, block.y + face.y - eye.y, block.z + face.z - eye.z) - 0.4));
    }
  } catch {
    // Raycasts can cross an unloaded chunk while the player is turning.
  }
  const scale = distance / length;
  return { x: eye.x + look.x * scale, y: eye.y + look.y * scale - 0.25, z: eye.z + look.z * scale };
}

export function trackQuestBooks() {
  world.afterEvents.playerInventoryItemChange?.subscribe(({ player }) => markBountyInventory(player));
  const { entityContainerOpened, entityContainerClosed } = world.afterEvents;
  const tracksContainers = Boolean(entityContainerOpened?.subscribe && entityContainerClosed?.subscribe);
  world.afterEvents.playerLeave.subscribe(({ playerId }) => {
    forget(playerId);
    forgetProgressRevision(playerId);
  });
  world.afterEvents.playerDimensionChange.subscribe(({ player }) => invalidateQuestBook(player.id));
  world.afterEvents.entityLoad.subscribe(({ entity }) => {
    if (entity.typeId === VIEW && ![...views.values()].some(view => view.entity.id === entity.id)) entity.remove();
  });
  world.beforeEvents.playerInteractWithEntity.subscribe(event => {
    if (event.target.typeId !== VIEW) return;
    const { player, target } = event;
    const view = views.get(player.id);
    if (!view || view.entity.id !== target.id || !held(player) || !view.container) {
      event.cancel = true;
      return;
    }
    // Searching needs no free slot. With a quest chosen, the next use opens the book as usual.
    const search = player.isSneaking && !aimedQuest(player.id);
    if (search || !inventory(player)?.emptySlotsCount) {
      event.cancel = true;
      system.run(() => {
        if (!player.isValid) return;
        if (search) useWhileSneaking(player);
        else player.sendMessage(ui("chest_inventory_space"));
      });
      return;
    }
    if (player.isSneaking && tracksContainers) {
      // The game may keep the book closed while sneaking, so only its own event counts here.
      system.run(() => { if (player.isValid) useWhileSneaking(player); });
      return;
    }
    // Some clients expose the event without emitting it for the quest-book entity.
    const revision = view.openRevision;
    system.run(() => {
      if (views.get(player.id) === view && revision === view.openRevision) markOpened(player, target);
    });
  });
  if (tracksContainers) {
    const findView = entity => [...views.values()].find(view => view.entity.id === entity.id);
    entityContainerOpened.subscribe(({ entity, openSource }) => {
      const view = findView(entity);
      if (view && !view.open && (!openSource?.entity || openSource.entity.id === view.player.id)) markOpened(view.player, entity);
    });
    entityContainerClosed.subscribe(({ entity, closeSource }) => {
      const view = findView(entity);
      if (!view || (closeSource?.entity && closeSource.entity.id !== view.player.id)) return;
      try {
        if (view.player.isValid) clearButtons(view.player);
        if (view.entity.isValid) closeModal(view);
      } finally {
        view.modal = undefined;
        view.open = false;
        forget(view.player.id);
      }
    });
  }
  system.runInterval(() => {
    for (const player of world.getAllPlayers()) {
      const id = player.id;
      try {
        if (!player.isValid || !held(player)) {
          invalidateQuestBook(id);
          bookPutAway(id);
          continue;
        }
        let view = views.get(id);
        bookHeld(player, inventory(player), view?.open);
        const bag = view?.open ? inventory(player) : undefined;
        if (bag?.emptySlotsCount === 0) {
          // A just-clicked button may be using the last slot until we clear it.
          clearButtons(player);
          if (bag.emptySlotsCount === 0) {
            forget(id);
            player.sendMessage(ui("chest_inventory_full"));
            continue;
          }
        }
        const position = bookTarget(player);
        if (view?.entity.isValid && view.entity.dimension.id === player.dimension.id) {
          protectChestTitle(view.entity, view.container ? chestTitle : "§r");
          const current = view.entity.location;
          const distance = Math.hypot(current.x - position.x, current.y - position.y, current.z - position.z);
          const threshold = tracksContainers ? (view.open ? 2.5 : 0.05) : 0.6;
          if (distance > threshold) view.entity.teleport(position);
// @edit-begin
          if (view.open && view.codes) {
            pollCodes(view);
            continue;
          }
// @edit-end
          if (view.open && view.bounty) {
            if (view.modal) pollModal(view);
            else pollBounty(view);
            continue;
          }
          const check = view.open && view.chapter && !view.detail && eligibilityDue(view);
          const snapshot = check ? snapshotFor(view) : undefined;
          if (check && !checkEligibility(view, snapshot)) {
            invalidateQuestBook(id);
            continue;
          }
          if (view.open && view.modal) pollModal(view);
          else if (view.open && view.detail) pollDetail(view);
          else if (view.open) {
            const index = view.slots.findIndex(({ action }, slot) => {
              if (!action) return false;
              const item = view.container.getItem(slot);
              return item?.typeId !== BUTTON || item.amount !== 2;
            });
            if (index > 0) {
              clearButtons(player);
              // Restore the frame and badge text before an overlay suspends graph polling.
              syncSlot(view.container, index, view.slots[index]);
              void Promise.resolve(activate(view, view.slots[index].action)).catch(error => console.warn(`[TZGQ] Chest action: ${error}`));
            } else if (check) {
              rollAllRepeatables(view.scope, view.campaign, view.campaign.quests, snapshot);
              refreshGraph(view, snapshot);
            }
          }
          continue;
        }
        forget(id);
        if (!player.dimension.isChunkLoaded(position)) continue;
        const entity = player.dimension.spawnEntity(VIEW, position);
        protectChestTitle(entity, "§r");
        view = { ...selectPage(player), entity, player, container: inventory(entity), slots: [], open: false };
        views.set(id, view);
        if (view.container) {
          protectChestTitle(entity, chestTitle);
          if (view.chapter) populate(view);
          else openModal(view, unavailableModal(view));
        }
      } catch (error) {
        forget(id);
        console.warn(`[TZGQ] Chest: ${error}`);
      }
    }
  });
}
