import { layouts } from "../generated/layout.js";
import { searchIcons } from "../generated/search.js";
import { toastIcons } from "../generated/toastIcons.js";
import { ask, pick, stateText } from "../ui/forms.js";
import { ui } from "../ui/session.js";
// @edit-begin
import { sentence } from "../edit/text.js";
// @edit-end
import { RANGES, describeQuest, findQuests, openChapters } from "./index.js";

const PAGE_SIZE = 20;
const VIEW = {}, NEXT = {}, PREVIOUS = {}, AGAIN = {};
const line = (...parts) => ({ rawtext: parts.flat(3).map(part => typeof part === "string" ? { text: part } : part) });
const iconOf = ({ campaign, quest }) => {
  const id = `${campaign.id}/${quest.id}`;
  return searchIcons[id] ?? toastIcons[id];
};

/** Shows the search page until it is closed, or until a quest is chosen for the book: choose(campaign, quest). */
export async function openSearchForm(player, campaigns, choose) {
  let text = "", chosen = 0, within;
  while (player.isValid) {
    const chapters = openChapters(player, campaigns);
    const kept = chapters.findIndex(row => row.campaign === within?.campaign && row.chapter === within.chapter);
    const answer = await ask(player, ui("search_title"), {
      field: ui("search_field"), placeholder: ui("search_placeholder"), text,
      lists: [
        { label: ui("search_chapter"), chosen: kept + 1, items: [ui("search_every_chapter"), ...chapters.map(({ campaign, chapter, done, total }) =>
          line(campaigns.size > 1 ? [{ translate: campaign.titleKey }, " / "] : [], { translate: chapter.titleKey }, ` · ${done}/${total}`))] },
        { label: ui("search_range"), chosen, items: RANGES.map(range => ui("search_" + range)) },
      ],
      submit: ui("search_submit"),
    });
    if (!answer) return;
    text = String(answer[0] ?? "");
    within = chapters[Number(answer[1]) - 1];
    chosen = Number(answer[2]) || 0;
    if (!(await browse(player, campaigns, findQuests(player, campaigns, text, RANGES[chosen], within), choose, within))) return;
  }
}

/** Returns true to search again, and false when the player is done. */
async function browse(player, campaigns, { rows, teamless }, choose, within) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  let page = 0;
  while (player.isValid) {
    const listed = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const moves = [...(page + 1 < pages ? [NEXT] : []), ...(page ? [PREVIOUS] : []), AGAIN];
    const body = [rows.length ? ui("search_found", String(rows.length)) : ui("search_none")];
    if (pages > 1) body.push(" · ", ui("search_page", String(page + 1), String(pages)));
    if (within) body.unshift({ translate: within.chapter.titleKey }, "\n");
    if (teamless) body.push("\n", ui("no_team"));
    const row = await pick(player, ui("search_title"), [...listed, ...moves], entry => {
      if (entry === NEXT) return ui("search_next");
      if (entry === PREVIOUS) return ui("search_previous");
      if (entry === AGAIN) return ui("search_again");
      const chapter = entry.campaign.chapters.find(item => item.id === entry.quest.chapterId);
      return line({ translate: entry.quest.titleKey }, " · ", stateText(entry.state), "\n§8",
        campaigns.size > 1 ? [{ translate: entry.campaign.titleKey }, " / "] : [], { translate: chapter.titleKey });
    }, { body: line(body), icon: entry => entry.quest && iconOf(entry) });
    if (!row) return false;
    if (row === AGAIN) return true;
    if (row === NEXT) page++;
    else if (row === PREVIOUS) page--;
    else {
      // Going to a quest before this one adds it here; "back" returns the same way.
      const path = [row.quest];
      while (path.length) {
        const next = await detail(player, campaigns, { campaign: row.campaign, quest: path.at(-1) });
        if (next === VIEW) { choose(row.campaign, path.at(-1)); return false; }
        if (next === "back") path.pop();
        else if (next) path.push(next.quest);
        else return false;
      }
    }
  }
  return false;
}

/** Returns VIEW, an entry of `before`, "back", or undefined when closed. */
async function detail(player, campaigns, { campaign, quest }) {
  const view = describeQuest(player, campaign, quest);
  // It can disappear while the list is open, for example when an administrator changes it.
  if (!view) return "back";
  const id = layouts[campaign.id]?.[quest.chapterId]?.[quest.pageId]?.details?.[quest.id];
  const parts = ["§7", campaigns.size > 1 ? [{ translate: campaign.titleKey }, " / "] : [], { translate: view.chapter.titleKey },
    "§r · ", stateText(view.state, "body"), "\n\n", { translate: quest.descriptionKey }, "\n\n", ui("search_conditions")];
  quest.conditions.forEach((entry, index) => {
    const [count, goal] = view.counts[index];
    parts.push(count >= goal ? "\n§a- " : "\n- ", /*@edit*/quest.edited ? sentence(campaign, quest, "conditions", entry) : /*@end*/{ translate: `tzgq.detail.${id}.condition.${index}` }, `§r  ${count}/${goal}`);
  });
  if (view.needs) {
    const { kind, count, titles } = view.needs;
    parts.push("\n\n", kind === "count" ? ui("search_needs_count", String(count)) : kind === "route" ? ui("route_closed") : ui("search_needs_" + kind));
    for (const title of titles) parts.push("\n- ", title ? { translate: title } : "???");
  }
  if (!view.open) parts.push("\n\n", ui("search_chapter_closed"));
  return pick(player, { translate: quest.titleKey }, [...(view.open ? [VIEW] : []), ...view.before], row => row === VIEW ? ui("search_view")
    : line(ui("search_before"), " ", { translate: row.quest.titleKey }, "\n", stateText(row.state)),
  { body: line(parts), back: ui("admin_back"), icon: row => row.quest && iconOf({ campaign, quest: row.quest }) });
}
