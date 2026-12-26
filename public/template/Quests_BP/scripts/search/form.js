import { layouts } from "../generated/layout.js";
import { searchIcons } from "../generated/search.js";
import { toastIcons } from "../generated/toastIcons.js";
import { ask, pick } from "../ui/forms.js";
import { ui } from "../ui/session.js";
import { RANGES, describeQuest, findQuests } from "./index.js";

const PAGE_SIZE = 20;
const NEXT = {}, PREVIOUS = {}, AGAIN = {};
const line = (...parts) => ({ rawtext: parts.flat(2).map(part => typeof part === "string" ? { text: part } : part) });
const iconOf = ({ campaign, quest }) => {
  const id = `${campaign.id}/${quest.id}`;
  return searchIcons[id] ?? toastIcons[id];
};

/** Shows the search page until it is closed, or until a quest is chosen for the book: choose(campaign, quest). */
export async function openSearchForm(player, campaigns, choose) {
  let text = "", chosen = 0;
  while (player.isValid) {
    const answer = await ask(player, ui("search_title"), {
      field: ui("search_field"), placeholder: ui("search_placeholder"), text,
      list: ui("search_range"), items: RANGES.map(range => ui("search_" + range)), chosen, submit: ui("search_submit"),
    });
    if (!answer) return;
    text = String(answer[0] ?? "");
    chosen = Number(answer[1]) || 0;
    if (!(await browse(player, campaigns, findQuests(player, campaigns, text, RANGES[chosen]), choose))) return;
  }
}

/** Returns true to search again, and false when the player is done. */
async function browse(player, campaigns, { rows, teamless }, choose) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  let page = 0;
  while (player.isValid) {
    const listed = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const moves = [...(page + 1 < pages ? [NEXT] : []), ...(page ? [PREVIOUS] : []), AGAIN];
    const body = [rows.length ? ui("search_found", String(rows.length)) : ui("search_none")];
    if (pages > 1) body.push(" · ", ui("search_page", String(page + 1), String(pages)));
    if (teamless) body.push("\n", ui("no_team"));
    const row = await pick(player, ui("search_title"), [...listed, ...moves], entry => {
      if (entry === NEXT) return ui("search_next");
      if (entry === PREVIOUS) return ui("search_previous");
      if (entry === AGAIN) return ui("search_again");
      const chapter = entry.campaign.chapters.find(item => item.id === entry.quest.chapterId);
      return line({ translate: entry.quest.titleKey }, " · ", ui("admin_state_" + entry.state), "\n§8",
        campaigns.size > 1 ? [{ translate: entry.campaign.titleKey }, " / "] : [], { translate: chapter.titleKey });
    }, { body: line(body), icon: entry => entry.quest && iconOf(entry) });
    if (!row) return false;
    if (row === AGAIN) return true;
    if (row === NEXT) page++;
    else if (row === PREVIOUS) page--;
    else {
      const next = await detail(player, campaigns, row);
      if (next === "open") { choose(row.campaign, row.quest); return false; }
      if (next !== "back") return false;
    }
  }
  return false;
}

const VIEW = {};

async function detail(player, campaigns, { campaign, quest }) {
  const view = describeQuest(player, campaign, quest);
  // It can disappear while the list is open, for example when an administrator changes it.
  if (!view) return "back";
  const id = layouts[campaign.id]?.[quest.chapterId]?.[quest.pageId]?.details?.[quest.id];
  const parts = ["§7", campaigns.size > 1 ? [{ translate: campaign.titleKey }, " / "] : [], { translate: view.chapter.titleKey },
    " · ", ui("admin_state_" + view.state), "§r\n\n", { translate: quest.descriptionKey }, "\n\n", ui("search_conditions")];
  quest.conditions.forEach((entry, index) => {
    const [count, goal] = view.counts[index];
    parts.push(count >= goal ? "\n§a- " : "\n- ", { translate: `tzgq.detail.${id}.condition.${index}` }, `§r  ${count}/${goal}`);
  });
  if (view.needs) {
    const { kind, count, titles } = view.needs;
    parts.push("\n\n", kind === "count" ? ui("search_needs_count", String(count)) : kind === "route" ? ui("route_closed") : ui("search_needs_" + kind));
    for (const title of titles) parts.push("\n- ", title ? { translate: title } : "???");
  }
  if (!view.open) parts.push("\n\n", ui("search_chapter_closed"));
  const choice = await pick(player, { translate: quest.titleKey }, view.open ? [VIEW] : [], () => ui("search_view"),
    { body: line(parts), back: ui("admin_back") });
  return choice === VIEW ? "open" : choice;
}
