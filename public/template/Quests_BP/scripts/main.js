import { registerAdminCommands } from "./admin/commands.js";
import { trackPins } from "./ui/pins.js";
import { CommandPermissionLevel, CustomCommandParamType, CustomCommandSource, CustomCommandStatus, ItemStack, system, world } from "@minecraft/server";
import { buildId } from "./generated/build.js";
import { grantStarterBook } from "./generated/settings.js";
import { campaigns } from "./config/index.js";
import { creditEvent, creditKill, eventPlace, inspect, inspectCollect, itemEventKeys } from "./conditions/index.js";
import { clearPollState, startPolling } from "./conditions/poll.js";
import { scopeFor } from "./progress/store.js";
import { editTeam } from "./team/index.js";
import { invalidateQuestBook, trackQuestBooks } from "./ui/chest.js";
import { describeBook, forgetBookUse, openSearch, tellBookUse, useWhileSneaking } from "./ui/bookUse.js";
import { ui } from "./ui/session.js";
import { clearToastQueue, handleCustomHudBusy, initToastAdapter } from "./ui/toast.js";
import { activeBountyCampaign, bountyBoards, bountyDeath, bountyEnabled, bountyTimerSettings, validBountyMinutes } from "./bounty/index.js";
// @edit-begin
import { settlePlayer } from "./edit/index.js";
import { registerEditCommand } from "./edit/window.js";
// @edit-end

console.log(`BTB build ${buildId}`);
const report = error => console.warn(`[TZGQ] ${error}`);
const BOOK_VIEW_ENTITY = "tzgq:quest_book_view";
const chargingUse = new Map();
const recentStop = new Map();
const pendingInstantUse = new Map();
const pendingCollectPlayers = new Map();
let collectFlushScheduled = false;

export function flushCollectInspect() {
  collectFlushScheduled = false;
  if (!pendingCollectPlayers.size) return 0;
  const batch = [...pendingCollectPlayers.values()];
  pendingCollectPlayers.clear();
  let checked = 0;
  for (const player of batch) {
    if (!player?.isValid || player.typeId !== "minecraft:player") continue;
    checked++;
    forPlayer(player, (campaign, scope) => inspectCollect(player, campaign, scope));
  }
  return checked;
}

export function scheduleCollectInspect(player) {
  if (!player?.isValid || player.typeId !== "minecraft:player") return;
  pendingCollectPlayers.set(player.id, player);
  if (collectFlushScheduled) return;
  collectFlushScheduled = true;
  if (typeof system.run === "function") system.run(flushCollectInspect);
  else flushCollectInspect();
}

function forPlayer(player, operation) {
  if (!player?.isValid || player.typeId !== "minecraft:player") return;
  for (const campaign of campaigns.values()) {
    try {
      const scope = scopeFor(player, campaign);
      if (scope) operation(campaign, scope);
    } catch (error) {
      report(error);
    }
  }
  if (typeof activeBountyCampaign === "function") {
    try {
      const bounty = activeBountyCampaign(player);
      if (bounty) operation(bounty.campaign, bounty.scope);
    } catch (error) {
      report(error);
    }
  }
}

system.beforeEvents.startup.subscribe(({ itemComponentRegistry, customCommandRegistry }) => {
  itemComponentRegistry.registerCustomComponent("tzgq:open_book", {
    onUse: ({ source }) => system.run(() => {
      if (source.isValid && source.typeId === "minecraft:player" && source.isSneaking) useWhileSneaking(source);
    })
  });
  customCommandRegistry.registerCommand({
    name: "tzgq:open", description: "Show how to open the Graph Quests book",
    permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false
  }, origin => {
    const player = origin.sourceEntity;
    if (origin.sourceType !== CustomCommandSource.Entity || player?.typeId !== "minecraft:player") {
      return { status: CustomCommandStatus.Failure };
    }
    system.run(() => { if (player.isValid) player.sendMessage(ui("open_book_hint")); });
    return { status: CustomCommandStatus.Success };
  });
  customCommandRegistry.registerCommand({
    name: "tzgq:search", description: "Search your quests",
    permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false
  }, origin => {
    const player = [origin.initiator, origin.sourceEntity].find(entity => entity?.typeId === "minecraft:player");
    if (!player) return { status: CustomCommandStatus.Failure };
    system.run(() => { if (player.isValid) openSearch(player); });
    return { status: CustomCommandStatus.Success };
  });
  if (typeof bountyEnabled !== "undefined" && bountyEnabled) {
    customCommandRegistry.registerEnum("tzgq:bounty_timer", ["refresh", "failed", "abandon"]);
    customCommandRegistry.registerCommand({
      name: "tzgq:bounty_settings", description: "View or set your bounty timers in game minutes",
      permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false,
      optionalParameters: [
        { name: "tzgq:bounty_timer", type: CustomCommandParamType.Enum },
        { name: "minutes", type: CustomCommandParamType.Float },
        { name: "board", type: CustomCommandParamType.String },
      ],
    }, (origin, timer, minutes, board) => {
      const player = origin.sourceEntity;
      if (origin.sourceType !== CustomCommandSource.Entity || player?.typeId !== "minecraft:player") {
        return { status: CustomCommandStatus.Failure };
      }
      const boards = bountyBoards(board);
      const valid = boards.length > 0 && (timer === undefined || validBountyMinutes(timer, minutes));
      system.run(() => {
        if (!player.isValid) return;
        try {
          if (!valid) {
            player.sendMessage(ui("bounty_timer_usage"));
            return;
          }
          // Without a board ID, the command shows or changes every board.
          for (const def of boards) {
            const { refresh, failed, abandon } = bountyTimerSettings(player, timer, minutes, def);
            const message = ui("bounty_timer_settings", String(refresh), String(failed), String(abandon));
            player.sendMessage(bountyBoards().length > 1
              ? { rawtext: [{ translate: def.titleKey }, { text: ` (${def.id})\n` }, message] } : message);
          }
        } catch (error) {
          report(error);
          if (player.isValid) player.sendMessage(ui("error"));
        }
      });
      return { status: valid ? CustomCommandStatus.Success : CustomCommandStatus.Failure };
    });
  }
  if (typeof registerEditCommand === "function") registerEditCommand(customCommandRegistry); // @edit
  if (typeof registerAdminCommands === "function") registerAdminCommands(customCommandRegistry, campaigns);
  customCommandRegistry.registerEnum("tzgq:team_operation", ["create", "join", "remove"]);
  customCommandRegistry.registerCommand({
    name: "tzgq:team", description: "Manage Graph Quests teams",
    permissionLevel: CommandPermissionLevel.Admin,
    mandatoryParameters: [
      { name: "tzgq:team_operation", type: CustomCommandParamType.Enum },
      { name: "campaign", type: CustomCommandParamType.String }
    ],
    optionalParameters: [
      { name: "value", type: CustomCommandParamType.String },
      { name: "player", type: CustomCommandParamType.PlayerSelector }
    ]
  }, (origin, operation, campaignId, value, targets) => {
    const source = origin.sourceEntity;
    if (origin.sourceType !== CustomCommandSource.Server &&
      (origin.sourceType !== CustomCommandSource.Entity || source?.typeId !== "minecraft:player")) {
      return { status: CustomCommandStatus.Failure };
    }
    const sender = /** @type {import("@minecraft/server").Player | undefined} */ (source);
    system.run(() => {
      try {
        const target = targets?.length === 1 ? targets[0] : undefined;
        const result = editTeam(campaigns.get(campaignId), operation, value, target, invalidateQuestBook);
        if (sender?.isValid && sender.typeId === "minecraft:player") sender.sendMessage(ui("team_result", result));
        else console.warn(`[TZGQ] Team operation: ${result}`);
      } catch (error) {
        report(error);
        if (sender?.isValid && sender.typeId === "minecraft:player") sender.sendMessage(ui("error"));
      }
    });
    return { status: CustomCommandStatus.Success };
  });
});

// @breed-begin
function subscribeBreeding(events, clock, credit) {
  const feeds = new Map();
  const laysEggs = id => id === "minecraft:turtle" || id === "minecraft:frog";
  function prune() {
    for (const [id, feed] of feeds) {
      if (clock.currentTick - feed.tick > 300) feeds.delete(id);
    }
  }
  clock.runInterval?.(prune, 20);
  events.beforeEvents?.playerInteractWithEntity?.subscribe(({ player, target, itemStack }) => {
    if (!itemStack?.typeId || itemStack.typeId.endsWith("_spawn_egg") || target.hasComponent("minecraft:is_baby")) return;
    if (target.typeId === "minecraft:villager_v2" || target.typeId === "minecraft:villager") return;
    feeds.set(target.id, {
      tick: clock.currentTick, playerId: player.id, targetId: target.id, typeId: target.typeId,
      dimension: target.dimension.id, location: target.location, item: itemStack,
    });
  });

  function match(entity) {
    if (!feeds.size) return;
    const { typeId, dimension, location } = entity;
    const parents = [];
    for (const feed of feeds.values()) {
      const age = clock.currentTick - feed.tick;
      if (age < 10 || age > 300 || feed.dimension !== dimension.id) continue;
      if (typeId === "minecraft:mule"
        ? feed.typeId !== "minecraft:horse" && feed.typeId !== "minecraft:donkey"
        : feed.typeId !== typeId) continue;
      const { x, y, z } = feed.location;
      if (Math.hypot(x - location.x, y - location.y, z - location.z) <= 16) parents.push(feed);
    }
    // Prefer the known pregnant parent, then the most recent distinct animals.
    parents.sort((a, b) => Number(b.targetId === entity.id) - Number(a.targetId === entity.id) || b.tick - a.tick);
    const credited = new Map();
    for (const feed of parents.slice(0, 2)) {
      feeds.delete(feed.targetId);
      if (!credited.has(feed.playerId)) credited.set(feed.playerId, feed.item);
    }
    if (!credited.size) return;
    for (const player of events.getAllPlayers()) {
      if (credited.has(player.id)) credit(player, entity, credited.get(player.id));
    }
  }
  events.afterEvents.entitySpawn?.subscribe(({ cause, entity }) => {
    if (cause === "Born" && !laysEggs(entity.typeId)) match(entity);
  });
  events.afterEvents.dataDrivenEntityTrigger?.subscribe(({ eventId, entity }) => {
    if (eventId === "minecraft:become_pregnant" && laysEggs(entity.typeId)) match(entity);
  });
}

subscribeBreeding(world, system, (player, entity, item) => {
  forPlayer(player, (campaign, scope) => creditEvent(player, campaign, scope, "breed", entity,
    undefined, () => eventPlace(entity.dimension, entity.location)/*@tools*/, { hand: item }/*@end*/));
});
// @breed-end
// @tame-begin
function subscribeTaming(events, clock, credit) {
  const player = entity => entity?.typeId === "minecraft:player" ? entity : undefined;
  if (events.afterEvents.entityTamed?.subscribe) {
    events.afterEvents.entityTamed.subscribe(({ tamingEntity, entity, tamedEntity }) => {
      if (player(tamingEntity)) credit(tamingEntity, tamedEntity ?? entity);
    });
    return;
  }
  const interactions = new Map();
  let tick;
  events.beforeEvents?.playerInteractWithEntity?.subscribe(({ player, target }) => {
    if (tick !== clock.currentTick) {
      tick = clock.currentTick;
      interactions.clear();
      const now = tick;
      clock.run(() => { if (now === tick) interactions.clear(); });
    }
    interactions.set(target.id, player);
  });
  events.afterEvents.dataDrivenEntityTrigger?.subscribe(({ eventId, entity }) => {
    if (eventId !== "minecraft:on_tame") return;
    // Wild component groups can already have been removed by on_tame.
    const read = get => { try { return get(); } catch { return undefined; } };
    const owner = read(() => player(entity.getComponent("minecraft:tamemount")?.tamedToPlayer))
      ?? read(() => entity.getComponent("minecraft:rideable")?.getRiders().find(player))
      ?? read(() => player(entity.getComponent("minecraft:is_tamed")?.tamedToPlayer))
      ?? (tick === clock.currentTick ? interactions.get(entity.id) : undefined);
    if (owner) credit(owner, entity);
  });
}

subscribeTaming(world, system, (player, entity) => {
  if (!entity?.id) return;
  forPlayer(player, (campaign, scope) => creditEvent(player, campaign, scope, "tame", entity,
    undefined, () => eventPlace(player.dimension, player.location)));
});
// @tame-end
world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
  try { if (typeof bountyDeath === "function") bountyDeath(deadEntity); }
  catch (error) { report(error); }
  const entityId = deadEntity.typeId;
  forPlayer(damageSource.damagingEntity, (campaign, scope) =>
    creditKill(campaign, scope, entityId, damageSource.damagingEntity, deadEntity));
});
world.afterEvents.playerBreakBlock?.subscribe(({ player, brokenBlockPermutation, block/*@tools*/, itemStackBeforeBreak/*@end*/ }) => {
  const blockId = brokenBlockPermutation?.type?.id;
  if (blockId) forPlayer(player, (campaign, scope) => creditEvent(player, campaign, scope, "break_block", blockId, undefined, () => eventPlace(block?.dimension, block?.location)/*@tools*/, { hand: itemStackBeforeBreak }/*@end*/));
});
world.afterEvents.playerPlaceBlock?.subscribe(({ player, block }) => {
  const blockId = block?.typeId;
  if (blockId) forPlayer(player, (campaign, scope) => creditEvent(player, campaign, scope, "place_block", blockId, undefined, () => eventPlace(block?.dimension, block?.location)));
});
world.afterEvents.playerInteractWithEntity?.subscribe(({ player, target/*@tools*/, beforeItemStack/*@end*/ }) => {
  const entityId = target?.typeId;
  if (!entityId || entityId === BOOK_VIEW_ENTITY) return;
  forPlayer(player, (campaign, scope) => creditEvent(player, campaign, scope, "interact_entity", entityId, undefined, () => eventPlace(player?.dimension, player?.location)/*@tools*/, { hand: beforeItemStack }/*@end*/));
});
// @tools-begin
world.afterEvents.playerInteractWithBlock?.subscribe(({ player, block, beforeItemStack, isFirstEvent }) => {
  if (!isFirstEvent || !beforeItemStack?.typeId || !block?.typeId) return;
  const keys = itemEventKeys(beforeItemStack.typeId, beforeItemStack);
  forPlayer(player, (campaign, scope) => creditEvent(player, campaign, scope, "use_item", keys,
    undefined, () => eventPlace(player.dimension, player.location), { blockId: block.typeId }));
});
// @tools-end
const RELEASE_TO_USE = new Set(["minecraft:bow", "minecraft:trident"]);
const IGNORE_COMPLETE_USE = new Set(["minecraft:crossbow"]);

world.afterEvents.itemStartUse?.subscribe(({ source, itemStack }) => {
  if (!source?.id || !itemStack?.typeId) return;
  chargingUse.set(source.id, { itemId: itemStack.typeId, tick: system.currentTick ?? 0 });
  recentStop.delete(source.id);
  pendingInstantUse.delete(source.id);
});
world.afterEvents.itemUse?.subscribe(({ source, itemStack }) => {
  const itemId = itemStack?.typeId;
  if (!source?.id || !itemId) return;
  const tick = system.currentTick ?? 0;
  if (RELEASE_TO_USE.has(itemId)) {
    if (chargingUse.get(source.id)?.itemId !== itemId) chargingUse.set(source.id, { itemId, tick });
    pendingInstantUse.delete(source.id);
    return;
  }
  if (chargingUse.get(source.id)?.tick === tick) return;
  const token = { itemId, tick };
  const keys = itemEventKeys(itemId, itemStack);
  pendingInstantUse.set(source.id, token);
  const run = () => {
    if (pendingInstantUse.get(source.id) !== token) return;
    pendingInstantUse.delete(source.id);
    if (chargingUse.has(source.id)) return;
    forPlayer(source, (campaign, scope) => creditEvent(source, campaign, scope, "use_item", keys, undefined, () => eventPlace(source?.dimension, source?.location)));
  };
  if (typeof system.run === "function") system.run(run);
  else run();
});
world.afterEvents.itemCompleteUse?.subscribe(({ source, itemStack }) => {
  const itemId = itemStack?.typeId;
  if (!source?.id || !itemId) return;
  chargingUse.delete(source.id);
  recentStop.delete(source.id);
  pendingInstantUse.delete(source.id);
  if (IGNORE_COMPLETE_USE.has(itemId)) return;
  const keys = itemEventKeys(itemId, itemStack);
  forPlayer(source, (campaign, scope) => creditEvent(source, campaign, scope, "use_item", keys, undefined, () => eventPlace(source?.dimension, source?.location)));
});
world.afterEvents.itemReleaseUse?.subscribe(({ source, itemStack }) => {
  if (!source?.id) return;
  const tick = system.currentTick ?? 0;
  const active = chargingUse.get(source.id);
  const stopped = recentStop.get(source.id);
  chargingUse.delete(source.id);
  recentStop.delete(source.id);
  pendingInstantUse.delete(source.id);
  const itemId = itemStack?.typeId;
  if (!itemId || !RELEASE_TO_USE.has(itemId)) return;
  const fromCharging = active?.itemId === itemId;
  const fromRecentStop = stopped?.itemId === itemId && tick - stopped.tick >= 0 && tick - stopped.tick <= 1;
  if (!fromCharging && !fromRecentStop) return;
  const keys = itemEventKeys(itemId, itemStack);
  forPlayer(source, (campaign, scope) => creditEvent(source, campaign, scope, "use_item", keys, undefined, () => eventPlace(source?.dimension, source?.location)));
});
world.afterEvents.itemStopUse?.subscribe(({ source }) => {
  if (!source?.id) return;
  const active = chargingUse.get(source.id);
  if (active && RELEASE_TO_USE.has(active.itemId)) {
    recentStop.set(source.id, { itemId: active.itemId, tick: system.currentTick ?? 0 });
  }
  chargingUse.delete(source.id);
  pendingInstantUse.delete(source.id);
});
const SIGNAL_ID_PATTERN = /^[a-z0-9_]+:[a-z0-9_./]+$/;
system.afterEvents?.scriptEventReceive?.subscribe(({ id, message, sourceEntity }) => {
  if (id === "customhud:busy") {
    if (typeof handleCustomHudBusy === "function") handleCustomHudBusy(message);
    return;
  }
  if (id !== "tzgq:signal") return;
  if (!sourceEntity?.isValid || sourceEntity.typeId !== "minecraft:player") return;
  const eventId = typeof message === "string" ? message.trim() : "";
  if (!eventId || eventId.length > 128 || !SIGNAL_ID_PATTERN.test(eventId)) return;
  forPlayer(sourceEntity, (campaign, scope) => creditEvent(sourceEntity, campaign, scope, "script_event", eventId));
});

function broadcastPresence() {
  try {
    system.sendScriptEvent?.("tzgq:present", JSON.stringify({ build: buildId, schemaVersion: 2 }));
  } catch (error) {
    report(error);
  }
}

world.afterEvents.playerInventoryItemChange?.subscribe(({ player }) => {
  scheduleCollectInspect(player);
});
world.afterEvents.playerLeave?.subscribe(({ playerId }) => {
  forgetBookUse(playerId);
  chargingUse.delete(playerId);
  recentStop.delete(playerId);
  pendingInstantUse.delete(playerId);
  pendingCollectPlayers.delete(playerId);
  if (typeof clearPollState === "function") clearPollState(playerId);
  if (typeof clearToastQueue === "function") clearToastQueue(playerId);
});
world.afterEvents.playerDimensionChange.subscribe(({ player }) =>
  forPlayer(player, (campaign, scope) => inspect(player, campaign, scope, true)));
const STARTER_BOOK_RECEIVED = "tzgq:starter_book_received";

export function giveStarterBook(player) {
  if (!grantStarterBook || !player.isValid) return;
  // Players who got their book from an earlier version learn about the search too.
  if (player.getDynamicProperty(STARTER_BOOK_RECEIVED) === true) return tellBookUse(player);
  const inventory = player.getComponent("minecraft:inventory")?.container;
  if (!inventory) return;
  const book = new ItemStack("tzgq:quest_book");
  describeBook(book);
  const remaining = inventory.addItem(book);
  if (remaining) player.dimension.spawnItem(remaining, player.location);
  player.setDynamicProperty(STARTER_BOOK_RECEIVED, true);
  tellBookUse(player, remaining ? "feet" : "bag");
}

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) return;
  broadcastPresence();
  try {
    giveStarterBook(player);
  } catch (error) {
    report(error);
  }
  if (typeof settlePlayer === "function") settlePlayer(player); // @edit
  forPlayer(player, (campaign, scope) => inspect(player, campaign, scope, true));
});

system.run?.(() => {
  broadcastPresence();
  if (typeof initToastAdapter === "function") initToastAdapter();
});
if (typeof startPolling === "function") startPolling();
trackQuestBooks();
if (typeof trackPins === "function") trackPins(campaigns);
