import { CommandPermissionLevel, CustomCommandParamType, CustomCommandSource, CustomCommandStatus, ItemStack, system, world } from "@minecraft/server";
import { buildId } from "./generated/build.js";
import { grantStarterBook } from "./generated/settings.js";
import { campaigns } from "./config/index.js";
import { creditKill, inspect } from "./conditions/index.js";
import { scopeFor } from "./progress/store.js";
import { editTeam } from "./team/index.js";
import { invalidateQuestBook, trackQuestBooks } from "./ui/chest.js";
import { ui } from "./ui/session.js";

console.log(`BTB build ${buildId}`);
const report = error => console.warn(`[TZGQ] ${error}`);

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
}

system.beforeEvents.startup.subscribe(({ itemComponentRegistry, customCommandRegistry }) => {
  itemComponentRegistry.registerCustomComponent("tzgq:open_book", {
    onUse: ({ source }) => system.run(() => {
      if (source.isValid && source.typeId === "minecraft:player" && source.isSneaking) source.sendMessage(ui("open_book_hint"));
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

world.afterEvents.entityDie.subscribe(({ deadEntity, damageSource }) => {
  const entityId = deadEntity.typeId;
  forPlayer(damageSource.damagingEntity, (campaign, scope) => creditKill(campaign, scope, entityId, damageSource.damagingEntity));
});
world.afterEvents.playerDimensionChange.subscribe(({ player }) =>
  forPlayer(player, (campaign, scope) => inspect(player, campaign, scope, true)));
const STARTER_BOOK_RECEIVED = "tzgq:starter_book_received";

export function giveStarterBook(player) {
  if (!grantStarterBook || !player.isValid || player.getDynamicProperty(STARTER_BOOK_RECEIVED) === true) return;
  const inventory = player.getComponent("minecraft:inventory")?.container;
  if (!inventory) return;
  const book = new ItemStack("tzgq:quest_book");
  const remaining = inventory.addItem(book);
  if (remaining) player.dimension.spawnItem(remaining, player.location);
  player.setDynamicProperty(STARTER_BOOK_RECEIVED, true);
}

world.afterEvents.playerSpawn.subscribe(({ player, initialSpawn }) => {
  if (!initialSpawn) return;
  try {
    giveStarterBook(player);
  } catch (error) {
    report(error);
  }
  forPlayer(player, (campaign, scope) => inspect(player, campaign, scope, true));
});

trackQuestBooks();
