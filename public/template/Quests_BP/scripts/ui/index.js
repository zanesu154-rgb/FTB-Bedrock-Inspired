import { campaigns } from "../config/index.js";
import { layouts } from "../generated/layout.js";
import { conditionState, key, read, recordFor, scopeFor, stateFor, write } from "../progress/store.js";
import { inspect, submit } from "../conditions/index.js";
import { claim } from "../rewards/index.js";
import { lines, session, tr, ui } from "./session.js";

const button = (kind, id, label, icon) => ({ action: { kind, id }, label, icon });
const controls = id => button(id, undefined, ui(id));
const amount = entry => String(entry.count ?? entry.amount ?? 1);
const icon = id => "textures/tzgq/" + id;
function questButton(quest, state) {
  return button("quest", quest.id, lines([tr(quest.titleKey), ui(state)]), icon(quest.icon + "_" + state));
}

async function detail(client, player, campaign, scope, valid, quest) {
  inspect(player, campaign, scope, false, quest);
  while (valid()) {
    const record = recordFor(scope, quest);
    const state = stateFor(scope, campaign, quest, record);
    /** @type {import("@minecraft/server").RawMessage[]} */
    const body = [tr(quest.descriptionKey), ui(state)];
    const options = [];
    for (const id of quest.deps) {
      const dep = campaign.questsById.get(id);
      const chapter = campaign.chapters.find(entry => entry.id === dep.chapterId);
      body.push(lines([ui(quest.depMode === "any" ? "requires_any" : "requires",
        chapter.id, dep.pageId), tr(chapter.titleKey), tr(dep.titleKey), ui(stateFor(scope, campaign, dep))]));
    }
    for (const condition of quest.conditions) {
      const saved = conditionState(record, condition.id);
      const label = condition.textKey ? tr(condition.textKey, amount(condition)) :
        ui(condition.type, condition.itemId ?? condition.entityId ?? condition.biomeId ?? condition.dimensionId ?? "",
          amount(condition));
      const summary = lines([label, saved.intent ? ui("pending") : saved.done ? ui("complete") :
        ui("count", String(saved.count), amount(condition))]);
      body.push(summary);
      if (state === "active" && !saved.done && !saved.intent &&
        (condition.type === "checkmark" || (condition.type === "collect" && condition.consume))) {
        options.push(button("submit", condition.id, lines([ui(condition.consume ? "submit" : "confirm"), label])));
      }
    }
    for (const reward of quest.rewards) {
      const status = Object.hasOwn(record.rewards, reward.id) ? record.rewards[reward.id].state : undefined;
      const label = reward.textKey ? tr(reward.textKey, amount(reward)) :
        ui(reward.type === "item" ? "item" : reward.unit, reward.itemId ?? "", amount(reward));
      body.push(lines([label, ui(status ?? "reward")]));
      if (record.complete && !status) options.push(button("claim", reward.id, lines([ui("claim"), label])));
    }
    if (state === "active") options.push(controls("inspect"));
    options.push(controls("back"));
    const action = await client.show(tr(quest.titleKey), lines(body), options);
    if (!action || !valid()) return false;
    if (action.kind === "back") return true;
    if (action.kind === "inspect") {
      inspect(player, campaign, scope, false, quest);
      continue;
    }
    const condition = quest.conditions.find(entry => entry.id === action.id);
    const response = await client.show(ui("confirm"), ui(action.kind === "claim" ? "claim_prompt" :
      condition.consume ? "consume_prompt" : "check_prompt"), [controls("confirm"), controls("back")]);
    if (!response || !valid()) return false;
    if (response.kind !== "confirm") continue;
    const result = action.kind === "claim" ?
      claim(player, campaign, scope, quest, quest.rewards.find(entry => entry.id === action.id)) :
      submit(player, campaign, scope, quest, condition);
    if (result) player.sendMessage(ui(result));
    if (action.kind === "submit" && result === "success") inspect(player, campaign, scope, true);
  }
  return false;
}

export function openQuestDetail(player, campaign, id) {
  const quest = campaign.questsById.get(id);
  const scope = scopeFor(player, campaign);
  if (!quest || !scope) return;
  return session(player, client => detail(client, player, campaign, scope, () => {
    const current = scopeFor(player, campaign);
    return client.current() && current?.id === scope.id && current?.revision === scope.revision;
  }, quest));
}

export function open(player) {
  return session(player, async client => {
    const selected = await client.show(ui("book"), ui("choose_campaign"),
      [...campaigns.values()].map(campaign => button("campaign", campaign.id, tr(campaign.titleKey))));
    if (!selected) return;
    const campaign = campaigns.get(selected.id);
    const scope = scopeFor(player, campaign);
    if (!scope) {
      await client.show(tr(campaign.titleKey), ui("no_team"), [controls("back")]);
      return;
    }
    const valid = () => {
      if (!client.current()) return false;
      const current = scopeFor(player, campaign);
      return current?.id === scope.id && current.revision === scope.revision;
    };
    const name = key("prefs", campaign.id);
    const prefs = read(player, name, { version: 1, mode: "list" },
      entry => ["list", "graph"].includes(entry.mode) &&
        (entry.chapter === undefined || typeof entry.chapter === "string") &&
        (entry.page === undefined || typeof entry.page === "string"));
    let chapter = campaign.chapters.find(entry => entry.id === prefs.chapter);
    let page = chapter?.pages.find(entry => entry.id === prefs.page) ?? chapter?.pages[0];
    let index = true;
    while (valid()) {
      if (index) {
        const action = await client.show(tr(campaign.titleKey), ui("choose_chapter"), [
          ...(chapter ? [button("resume", chapter.id, ui("resume"))] : []),
          ...campaign.chapters.map(entry => button("chapter", entry.id, tr(entry.titleKey), icon(entry.icon + "_active"))),
        ]);
        if (!action || !valid()) return;
        if (action.kind === "chapter") {
          chapter = campaign.chapters.find(entry => entry.id === action.id);
          page = chapter.pages[0];
        }
        inspect(player, campaign, scope);
        index = false;
      }
      const currentPage = chapter.pages.indexOf(page);
      const layout = layouts[campaign.id][chapter.id][page.id];
      const entries = layout.actions.filter(action => action.kind !== "close" && action.kind !== "list").map(action => {
        if (action.kind === "quest") {
          const quest = campaign.questsById.get(action.id);
          const state = stateFor(scope, campaign, quest);
          return questButton(quest, state);
        }
        if (action.kind === "chapter") {
          const other = campaign.chapters.find(entry => entry.id === action.id);
          return button("chapter", other.id, tr(other.titleKey), icon(other.icon + "_active"));
        }
        return controls(action.kind);
      });
      const heading = lines([tr(chapter.titleKey), ui("page", String(currentPage + 1), String(chapter.pages.length))]);
      const action = await client.show(tr(chapter.titleKey), heading, entries);
      if (!action || !valid()) return;
      write(player, name, { version: 1, mode: "list", chapter: chapter.id, page: page.id });
      switch (action.kind) {
        case "close":
          return;
        case "quest":
          if (!await detail(client, player, campaign, scope, valid, campaign.questsById.get(action.id))) return;
          break;
        case "chapter":
          chapter = campaign.chapters.find(entry => entry.id === action.id);
          page = chapter.pages[0];
          break;
        case "prev":
          page = chapter.pages[currentPage - 1];
          break;
        case "next":
          page = chapter.pages[currentPage + 1];
          break;
        case "back":
          index = true;
          break;
        case "claim_all": {
          const confirmed = await client.show(ui("claim_all"), ui("batch_prompt"), [controls("confirm"), controls("back")]);
          if (!confirmed || !valid()) return;
          if (confirmed.kind !== "confirm") break;
          for (const quest of campaign.quests.filter(entry => entry.chapterId === chapter.id)) {
            if (!recordFor(scope, quest).complete) continue;
            for (const reward of quest.rewards) {
              if (!valid()) return;
              if (Object.hasOwn(recordFor(scope, quest).rewards, reward.id)) continue;
              const result = claim(player, campaign, scope, quest, reward);
              if (result) player.sendMessage(ui(result));
            }
          }
          break;
        }
      }
    }
  });
}
