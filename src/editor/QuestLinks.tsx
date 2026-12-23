import { nodeAt, type PageNode } from "../schema/links";
import type { Campaign } from "../schema/quest";
import { useEditor } from "../store/editorStore";
import { MiddleText } from "../ui/MiddleText";
import { Switch } from "../ui/Switch";
import { uiText } from "../ui/siteLanguage";
import type { MenuItem } from "./ContextMenu";
import { pageName } from "../schema/projectText";
import { localized } from "./preview";
import { jumpToQuest } from "./questSearch";

type Place = { chapterId: string; pageId: string };

function placeName(campaign: Campaign, { chapterId, pageId }: Place) {
  const { lang, locale } = useEditor.getState();
  const chapter = campaign.chapters.find(entry => entry.id === chapterId);
  const page = chapter?.pages.find(entry => entry.id === pageId);
  const title = chapter ? localized(lang, locale, chapter.titleKey) || chapter.id : chapterId;
  return chapter && chapter.pages.length > 1 && page ? `${title} · ${pageName(lang, locale, page)}` : title;
}

/** "Also show on…" with every page of the series; pages that already show the quest are greyed out. */
export function linkMenu(id: string): MenuItem[] {
  const store = useEditor.getState();
  const campaign = store.config.campaigns.find(entry => entry.id === store.campaignId);
  const quest = campaign?.quests.find(entry => entry.id === id);
  if (!campaign || !quest) return [];
  const pages = [...campaign.chapters].sort((a, b) => a.order - b.order)
    .flatMap(chapter => chapter.pages.map(page => ({ chapterId: chapter.id, pageId: page.id })));
  if (pages.length < 2) return [];
  return [{ label: uiText("ui.link.addTo"), children: pages.map(place => ({
    label: placeName(campaign, place), disabled: !!nodeAt(quest, place.chapterId, place.pageId),
    run: () => { if (!store.addLinks([quest], place)) store.notifyPlacement(); },
  })) }];
}

/** For a link: where the quest is and when the link shows. For a quest with links: where else it is shown. */
export function QuestLinks({ campaign, node }: { campaign: Campaign; node: PageNode }) {
  const updateLink = useEditor(state => state.updateLink);
  const quest = campaign.quests.find(entry => entry.id === node.id);
  if (!quest) return null;
  if (node.link) return <section className="quest-links" data-quest-link="">
    <h3 className="quest-options-title">{uiText("ui.link.badge")}</h3>
    <p>{uiText("ui.link.place").replace("{place}", () => placeName(campaign, quest))}</p>
    <button type="button" className="ghost" data-link-open="" onClick={() => jumpToQuest(campaign.id, quest)}>{uiText("ui.link.open")}</button>
    <Switch checked={!!node.link.hideUntilOriginal} onChange={enabled => updateLink(node.id, { hideUntilOriginal: enabled || undefined })}>{uiText("ui.link.hide")}</Switch>
    <small className="field-hint">{uiText("ui.link.hideHint")}</small>
    <small className="field-hint">{uiText("ui.link.shared")}</small>
  </section>;
  if (!quest.links?.length) return null;
  return <section className="quest-links" data-quest-links="">
    <h3 className="quest-options-title">{uiText("ui.link.list")}</h3>
    {quest.links.map(link => <button type="button" className="ghost" key={`${link.chapterId}/${link.pageId}`} onClick={() => jumpToQuest(campaign.id, quest, link)}>
      <MiddleText>{placeName(campaign, link)}</MiddleText>
    </button>)}
  </section>;
}
