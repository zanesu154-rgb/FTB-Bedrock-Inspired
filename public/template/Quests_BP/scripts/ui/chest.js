import { ItemStack, system, world } from "@minecraft/server";
import { campaigns } from "../config/index.js";
import { chestTitle } from "../generated/chestTitles.js";
import { bookModals, layouts, modalStart } from "../generated/layout.js";
import { chapterForScope, chapterProgress, requiredQuest, key, read, recordFor, scopeFor, stateFor, write } from "../progress/store.js";
import { inspect, submit } from "../conditions/index.js";
import { claim } from "../rewards/index.js";
import { detailAction, detailPageTag, detailSlots, resetDetail } from "./chestDetail.js";
import { protectChestTitle } from "./chestTitleGuard.js";
import { chestSlots } from "./chestSlots.js";
import { dependencyState } from "./graph.js";
import { ui } from "./session.js";

const BOOK = "tzgq:quest_book";
const VIEW = "tzgq:quest_book_view";
const BUTTON = "tzgq:quest_book_button";
const PREFERENCE = key("book", "chest");
// Four campaigns with at most 24 pairs of 32-character IDs each fit under 8 KiB.
const MAX_RECENT_CAMPAIGNS = 4;
const MAX_SAVED_CHAPTERS = 24;
const views = new Map();

const inventory = entity => entity.getComponent("minecraft:inventory")?.container;
const held = player => inventory(player)?.getItem(player.selectedSlotIndex)?.typeId === BOOK;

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

function rememberedPage(chapter, preference) {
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
  const unlocked = campaign.chapters.filter(entry => chapterForScope(chosen.scope, campaign, entry));
  const chapter = unlocked.find(entry => entry.id === preference.chapter) ?? unlocked[0];
  if (!chapter) return { ...chosen, chapter: undefined, page: undefined };
  const page = rememberedPage(chapter, preference);
  return { ...chosen, chapter, page };
}

function populate(view) {
  const { player, campaign, scope, chapter, page, container } = view;
  inspect(player, campaign, scope);
  refreshGraph(view);
  syncSlot(container, 0, view.slots[0]);
  const preference = campaignPreference(readPreference(player), campaign.id);
  savePreference(player, { ...preference, chapter: chapter.id, pages: { ...preference.pages, [chapter.id]: page.id } });
}

function refreshGraph(view) {
  const { campaign, scope, chapter, page, container } = view;
  const slots = chestSlots(layouts[campaign.id][chapter.id][page.id], campaign.questsById,
    quest => stateFor(scope, campaign, quest), dependencyState, id => {
      const chapter = campaign.chapters.find(entry => entry.id === id);
      const locked = !chapterForScope(scope, campaign, chapter);
      const progress = chapterProgress(campaign, id, questId => recordFor(scope, campaign.questsById.get(questId)).complete);
      return { locked, hidden: chapter?.hiddenUntilUnlocked, progress: progress.total ? `${progress.done}/${progress.total}` : "|chapter_empty|" };
    }, requiredQuest);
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

function syncSlot(container, index, entry) {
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

function openModal(view, tag, returnTo) {
  const definition = bookModals.find(entry => entry.tag === tag);
  if (!definition) return;
  const underlay = view.modal?.underlay ?? view.container.getItem(0)?.nameTag ?? "";
  if (view.modal) closeModal(view);
  const entries = [
    ...definition.rows.map((entry, offset) => ({ ...entry, offset })),
    ...definition.footer.map((entry, index) => ({ ...entry, offset: MODAL_ROWS + index })),
  ];
  for (const entry of entries) {
    if (entry.action.kind === "modal_quest") {
      const quest = view.campaign.questsById.get(entry.action.id);
      if (quest) entry.text = `|${stateFor(view.scope, view.campaign, quest)}|`;
    }
    if (entry.action.kind !== "modal_campaign") continue;
    const campaign = campaigns.get(entry.action.id);
    entry.text = !campaign || !scopeFor(view.player, campaign) ? "|unavailable|" :
      campaign.id === view.campaign?.id ? "|selected|" : undefined;
  }
  view.modal = { tag, underlay, entries, returnTo };
  for (const entry of entries) syncSlot(view.container, modalStart + entry.offset, entry);
  syncSlot(view.container, 0, { text: underlay + tag + "|overlay|" });
}

function closeModal(view) {
  const { modal, container } = view;
  if (!modal) return;
  for (const entry of modal.entries) syncSlot(container, modalStart + entry.offset);
  // Restore the underlying controls before enabling them again.
  view.slots?.forEach((entry, index) => { if (index > 0 && entry.action) syncSlot(container, index, entry); });
  view.detail?.slots.forEach((entry, index) => syncSlot(container, view.detail.start + index, entry));
  syncSlot(container, 0, modal.underlay ? { text: modal.underlay } : undefined);
  view.modal = undefined;
}

function pollModal(view) {
  const { player, container, modal } = view;
  const clicked = modal.entries.find(entry => {
    const item = container.getItem(modalStart + entry.offset);
    return item?.typeId !== BUTTON || item.amount !== 2;
  });
  if (clicked) {
    clearButtons(player);
    syncSlot(container, modalStart + clicked.offset, clicked);
    activateModal(view, clicked.action);
  }
  if (view.modal) syncSlot(container, 0, { text: view.modal.underlay + view.modal.tag + "|overlay|" });
}

function activateModal(view, action) {
  if (action.kind === "modal_close") {
    if (!view.chapter && !view.modal.returnTo) {
      closeModal(view);
      return forget(view.player.id);
    }
    const prior = view.modal.returnTo;
    closeModal(view);
    if (prior) openModal(view, prior);
  }
  if (action.kind === "modal_page" && (!action.id.startsWith("|modal:list:") || canUseChapter(view))) openModal(view, action.id);
  if (action.kind === "modal_quest") {
    const live = scopeFor(view.player, view.campaign);
    if (live?.id !== view.scope.id || live?.revision !== view.scope.revision || !canUseChapter(view)) return;
    const origin = view.modal.tag;
    closeModal(view);
    showQuest(view, action.id, origin);
  }
  if (action.kind === "modal_claim_all") {
    closeModal(view);
    claimChapter(view);
    if (canUseChapter(view)) populate(view);
  }
  if (action.kind === "modal_campaign") {
    const campaign = campaigns.get(action.id);
    if (!campaign || !scopeFor(view.player, campaign)) return openModal(view, "|modal:no_team|", view.modal.tag);
    const chosen = selectPage(view.player, campaign.id);
    if (!chosen || chosen.campaign.id !== campaign.id) return;
    if (!chosen.chapter) return openModal(view, "|modal:no_chapter|", view.modal.tag);
    closeModal(view);
    Object.assign(view, chosen);
    populate(view);
  }
}

function updateDetail(view, record = recordFor(view.scope, view.detail.quest)) {
  const { detail, container, scope, campaign } = view;
  const state = stateFor(scope, campaign, detail.quest, record);
  if (detail.pending && (detail.pending.revision !== record.revision || detail.state !== state)) detail.pending = undefined;
  detail.state = state;
  detail.revision = record.revision;
  const counts = new Map();
  const carried = detail.quest.conditions.some(entry => entry.type === "collect" && entry.consume)
    ? inventory(view.player) : undefined;
  if (carried) for (let i = 0; i < carried.size; i++) {
    const item = carried.getItem(i);
    if (item) counts.set(item.typeId, (counts.get(item.typeId) ?? 0) + item.amount);
  }
  detail.slots = detailSlots(detail.quest, record, state, detail.pending, id => counts.get(id) ?? 0);
  detail.slots.forEach((entry, i) => syncSlot(container, detail.start + i, entry));
  syncSlot(container, 0, { text: detailPageTag(view.slots[0].text, detail.id) });
}

function pollDetail(view) {
  const { detail, player, campaign, scope, container } = view;
  const live = scopeFor(player, campaign);
  if (live?.id !== scope.id || live?.revision !== scope.revision || !canUseChapter(view)) {
    clearButtons(player);
    forget(player.id);
    return;
  }
  const record = recordFor(scope, detail.quest);
  const state = stateFor(scope, campaign, detail.quest, record);
  const clicked = detail.slots.findIndex((entry, i) => entry?.action &&
    (container.getItem(detail.start + i)?.amount !== 2 || container.getItem(detail.start + i)?.typeId !== BUTTON));
  const dirty = container.getItem(0)?.nameTag !== detailPageTag(view.slots[0].text, detail.id) ||
    detail.slots.some((entry, i) => {
      const stack = container.getItem(detail.start + i);
      return entry ? stack?.typeId !== BUTTON || stack.amount !== (entry.action ? 2 : 1) || stack.nameTag !== entry.text : Boolean(stack);
    });
  let graphChanged = false;
  view.slots.forEach((entry, i) => {
    if (entry.action && syncSlot(container, i, entry)) graphChanged = true;
  });
  if (dirty || graphChanged) clearButtons(player);
  if (record.revision !== detail.revision || state !== detail.state) {
    detail.pending = undefined;
  } else if (clicked >= 0) {
    const action = detail.slots[clicked].action;
    if (action.kind === "back") {
      const origin = detail.returnModal;
      resetDetail(view, populate);
      if (origin) openModal(view, origin);
      return;
    }
    const { pending, execute } = detailAction(action, detail.pending, record.revision);
    detail.pending = pending;
    if (execute?.kind === "inspect") inspect(player, campaign, scope, false, detail.quest);
    else if (execute) {
      const result = execute.kind === "claim" ? claim(player, campaign, scope, detail.quest, execute.entry) :
        submit(player, campaign, scope, detail.quest, execute.entry);
      if (result) player.sendMessage(ui(result));
      if (execute.kind !== "claim" && result === "success") inspect(player, campaign, scope, true);
    }
  } else if (!dirty && !graphChanged) return;
  refreshGraph(view);
  updateDetail(view);
}

function canUseChapter(view, chapter = view.chapter) {
  return chapterForScope(view.scope, view.campaign, chapter);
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
  if (!canUseChapter(view)) return;
  if (action.kind === "quest") return showQuest(view, action.id);
  if (action.kind === "list") return openModal(view, `|modal:list:${campaign.id}:${view.chapter.id}|`);
  if (action.kind === "back") return openModal(view, "|modal:campaign|");
  if (action.kind === "chapter") {
    const chapter = campaign.chapters.find(entry => entry.id === action.id);
    if (chapter && chapter !== view.chapter && canUseChapter(view, chapter)) {
      view.chapter = chapter;
      view.page = rememberedPage(chapter, campaignPreference(readPreference(player), campaign.id));
    }
  }
  if (action.kind === "prev" || action.kind === "next") {
    const index = view.chapter.pages.indexOf(view.page) + (action.kind === "next" ? 1 : -1);
    view.page = view.chapter.pages[index] ?? view.page;
  }
  if (action.kind === "claim_all") return openModal(view, "|modal:claim_all|");
  if (action.kind === "chapter" || action.kind === "prev" || action.kind === "next") {
    populate(view);
  }
}

function showQuest(view, questId, returnModal) {
  const { player, campaign, scope } = view;
  const quest = campaign.questsById.get(questId);
  if (!quest || quest.chapterId !== view.chapter?.id || !canUseChapter(view)) return;
  const layout = layouts[campaign.id][quest.chapterId][quest.pageId];
  const id = layout.details?.[questId];
  if (!id) return;
  inspect(player, campaign, scope, false, quest);
  view.detail = { id, quest, start: layout.detailStart, returnModal };
  updateDetail(view);
}

function claimChapter(view) {
  const { player, campaign, scope, chapter } = view;
  const live = scopeFor(player, campaign);
  if (live?.id !== scope.id || live?.revision !== scope.revision || !canUseChapter(view)) return;
  for (const quest of campaign.quests.filter(entry => entry.chapterId === chapter.id)) {
    const record = recordFor(scope, quest);
    if (!record.complete) continue;
    for (const reward of quest.rewards) {
      if (Object.hasOwn(record.rewards, reward.id)) continue;
      const result = claim(player, campaign, scope, quest, reward);
      if (result) player.sendMessage(ui(result));
    }
  }
}

function markOpened(player, entity) {
  if (!player?.isValid || player.typeId !== "minecraft:player" || entity.typeId !== VIEW) return;
  const view = views.get(player.id);
  if (view?.entity.id !== entity.id || !view.container) return;
  try {
    view.openRevision = (view.openRevision ?? 0) + 1;
    if (view.open) clearButtons(player);
    if (view.modal) closeModal(view);
    view.open = true;
    if (!view.chapter || !canUseChapter(view)) Object.assign(view, selectPage(player, view.campaign?.id));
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
  const { entityContainerOpened, entityContainerClosed } = world.afterEvents;
  const tracksContainers = Boolean(entityContainerOpened?.subscribe && entityContainerClosed?.subscribe);
  world.afterEvents.playerLeave.subscribe(({ playerId }) => forget(playerId));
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
    if (player.isSneaking || !inventory(player)?.emptySlotsCount) {
      event.cancel = true;
      system.run(() => {
        if (player.isValid) player.sendMessage(ui(player.isSneaking ? "open_book_hint" : "chest_inventory_space"));
      });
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
          continue;
        }
        let view = views.get(id);
        const position = bookTarget(player);
        if (view?.entity.isValid && view.entity.dimension.id === player.dimension.id) {
          protectChestTitle(view.entity, view.container ? chestTitle : "§r");
          const current = view.entity.location;
          const distance = Math.hypot(current.x - position.x, current.y - position.y, current.z - position.z);
          const threshold = tracksContainers ? (view.open ? 2.5 : 0.05) : 0.6;
          if (distance > threshold) view.entity.teleport(position);
          const live = view.open && view.chapter ? scopeFor(player, view.campaign) : undefined;
          if (view.open && view.chapter && (view.scope.id !== live?.id ||
              view.scope.revision !== live?.revision || !canUseChapter(view))) {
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
              void Promise.resolve(activate(view, view.slots[index].action)).catch(error => console.warn(`[TZGQ] Chest action: ${error}`));
            } else if (view.chapter && system.currentTick % 10 === 0) refreshGraph(view);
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
