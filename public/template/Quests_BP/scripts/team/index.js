import { world } from "@minecraft/server";
import { key, membershipValid, read, verifyMode, write } from "../progress/store.js";

export function editTeam(campaign, operation, value, target, invalidate) {
  if (campaign?.progressMode !== "team") throw Error("Expected a team campaign");
  verifyMode(campaign);
  if (operation === "create") {
    const display = value?.trim();
    if (!display || display.length > 40 || /[\x00-\x1f\x7f§]/.test(display)) throw Error("Invalid team name");
    const counter = key("team_counter", campaign.id);
    const previous = read(world, counter, { next: 1 },
      entry => Number.isSafeInteger(entry.next) && entry.next > 0 && entry.next < Number.MAX_SAFE_INTEGER);
    const id = `team_${previous.next}`;
    const name = key("team_meta", campaign.id, id);
    if (world.getDynamicProperty(name) !== undefined) throw Error(`Team ID already exists: ${id}`);
    verifyMode(campaign, true);
    write(world, counter, { version: 1, next: previous.next + 1 });
    write(world, name, { version: 1, id, name: display });
    return id;
  }
  if (!target?.isValid || !["join", "remove"].includes(operation)) throw Error("Expected an online player");
  const membership = key("membership", campaign.id);
  if (operation === "join") {
    if (!/^team_[1-9][0-9]*$/.test(value ?? "") || !read(world, key("team_meta", campaign.id, value), undefined,
      entry => entry.id === value && typeof entry.name === "string")) throw Error("Unknown team ID");
    const prior = read(target, membership, { revision: 0 }, membershipValid);
    if (prior.revision >= Number.MAX_SAFE_INTEGER) throw Error("Membership revision exhausted");
    write(target, membership, { version: 1, teamId: value, revision: prior.revision + 1 });
  } else {
    read(target, membership, undefined, membershipValid);
    target.setDynamicProperty(membership, undefined);
  }
  invalidate(target.id);
  return operation;
}
