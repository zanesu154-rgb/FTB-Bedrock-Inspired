import { CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus, system } from "@minecraft/server";
import { adminStates, applyState, findTarget, logChange, resultMessage } from "./index.js";
import { openAdminForm } from "./form.js";
import { ui } from "../ui/session.js";

// Suggested while typing. A very long list is left out, so the command menu stays quick.
const MAX_SUGGESTIONS = 500;

const isPlayer = entity => entity?.typeId === "minecraft:player";
/** The player who typed the command, or who talks to the NPC that runs it. */
const actorOf = origin => [origin.initiator, origin.sourceEntity].find(isPlayer);

export function registerAdminCommands(registry, campaigns) {
  if (!campaigns.size) return;
  const common = { permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: true };
  registry.registerCommand({ ...common, name: "tzgq:admin", description: "Change quest progress with a menu" }, origin => {
    const player = actorOf(origin);
    if (!player) return { status: CustomCommandStatus.Failure, message: "Only a player can open the menu. Use /tzgq:set_quest here." };
    system.run(() => { if (player.isValid) openAdminForm(player, campaigns); });
    return { status: CustomCommandStatus.Success };
  });

  registry.registerEnum("tzgq:admin_state", adminStates);
  for (const kind of ["quest", "chapter"]) {
    const ids = [...new Set([...campaigns.values()].flatMap(campaign => (kind === "quest" ? campaign.quests : campaign.chapters).map(entry => entry.id)))];
    const listed = ids.length > 0 && ids.length <= MAX_SUGGESTIONS;
    if (listed) registry.registerEnum(`tzgq:${kind}_id`, ids);
    registry.registerCommand({
      ...common, name: `tzgq:set_${kind}`,
      description: kind === "quest" ? "Lock, unlock, complete or reset a quest" : "Lock, unlock, complete or reset a chapter",
      mandatoryParameters: [
        { name: "tzgq:admin_state", type: CustomCommandParamType.Enum },
        listed ? { name: `tzgq:${kind}_id`, type: CustomCommandParamType.Enum } : { name: kind, type: CustomCommandParamType.String },
      ],
      optionalParameters: [
        { name: "player", type: CustomCommandParamType.PlayerSelector },
        { name: "campaign", type: CustomCommandParamType.String },
      ],
    }, (origin, state, id, targets, campaignId) => {
      const sender = actorOf(origin);
      const target = findTarget(campaigns, kind, id, campaignId);
      const players = targets ?? (sender ? [sender] : []);
      const problem = target.problem ?? (players.length ? undefined : targets ? "admin_no_player" : "admin_need_player");
      const tell = message => { if (sender?.isValid) sender.sendMessage(message); };
      if (problem) {
        system.run(() => tell(target.detail === undefined ? ui(problem) : ui(problem, target.detail)));
        return { status: CustomCommandStatus.Failure };
      }
      const change = { campaign: target.campaign, kind, entry: target.entry, state, players, sender };
      system.run(() => {
        try {
          logChange(sender?.name ?? origin.sourceType, change, players);
          applyState(change, result => tell(resultMessage(result, change)));
        } catch (error) {
          console.warn(`[TZGQ] Admin command failed: ${error}`);
          tell(ui("error"));
        }
      });
      return { status: CustomCommandStatus.Success };
    });
  }
}
