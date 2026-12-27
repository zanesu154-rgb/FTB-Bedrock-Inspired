import { phoneDemo } from "../tour/demo";
import { EntryPlus, conditionProgressText } from "../EntryVisuals";
import { DETAIL_LIMIT, rewardCountText } from "../../export/detailUi";
import { catalogLocale } from "../../i18n/registry";
import { EntryTypeIcon } from "./EntryTypeIcon";
import { conditionIcon, useReleaseArt } from "../releaseArt";
import { useEffect, useState } from "react";
import type { Condition, Quest, Reward } from "../../schema/quest";
import { useEditor } from "../../store/editorStore";
import { uiText } from "../../ui/siteLanguage";
import { ResourceArt } from "../ResourcePicker";
import { describeResource } from "../resourceCatalog";
import { conditionChoices, rewardChoices } from "./EntryCards";
import { useEntryActions, type Group } from "./entryActions";

export type { Group } from "./entryActions";

export function EntryToolbar({ quest, onChange, onOpen }: {
  quest: Quest; onChange: (patch: Partial<Quest>) => void; onOpen?: (group: Group, id: string) => void;
}) {
  const { itemNames, iconUrls, uploadedIconIds, lang, locale } = useEditor();
  const [focusEntry, setFocusEntry] = useState<{ group: Group; id: string }>();
  const release = useReleaseArt();
  const context = { itemNames, lang, locale };
  const openCard = (group: Group, id: string) => {
    if (onOpen) { onOpen(group, id); return; }
    const card = document.querySelector<HTMLElement>(`[data-entry-key="${CSS.escape(group + "/" + id)}"]`);
    const details = card?.closest("details");
    if (details) details.open = true;
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const actions = useEntryActions({
    quest, onChange, openEntry: openCard,
    onAdded: (group, id) => { onOpen?.(group, id); setFocusEntry({ group, id }); },
  });
  useEffect(() => {
    if (!focusEntry) return;
    const list = focusEntry.group === "conditions" ? quest.conditions : quest.rewards;
    if (!list.some(entry => entry.id === focusEntry.id)) return;
    const card = document.querySelector<HTMLElement>(`[data-entry-key="${CSS.escape(focusEntry.group + "/" + focusEntry.id)}"]`);
    if (!card) return;
    const details = card.closest("details");
    if (details) details.open = true;
    const firstInput = card.querySelector<HTMLElement>('input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled)');
    // In the phone tour a focused field would raise the keyboard over the result.
    (phoneDemo ? card : firstInput ?? card).focus({ preventScroll: true });
    card.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setFocusEntry(undefined);
  }, [focusEntry, quest.conditions, quest.rewards]);
  const row = (group: Group, label: string) => <div className="entry-toolbar-row">
    <span>{uiText(label)}</span>
    <div className="entry-toolbar-icons">{quest[group].map((entry, index) => {
      const { target, summary, hasError, handlers } = actions.entry(group, index);
      const count = group === "conditions" ? conditionProgressText(quest.conditions[index]) : rewardCountText(quest.rewards[index]);
      const art = target && describeResource(target.kind, target.id, context, iconUrls, release, uploadedIconIds);
      const source = group === "conditions" ? conditionChoices[(entry as Condition).type][0] : rewardChoices[(entry as Reward).type][0];
      // Without a chosen resource, show what the detail on the canvas shows.
      const picture = !art && group === "conditions" ? conditionIcon(quest.conditions[index], iconUrls, release, uploadedIconIds).icon : undefined;
      return <button data-entry-error={hasError || undefined} key={entry.id} type="button" aria-label={summary} {...handlers}>
        {art?.icon ? <ResourceArt icon={art.icon} entityId={art.id} label={art[catalogLocale(locale)]} fallback={<EntryTypeIcon source={source} />} />
          : picture ? <ResourceArt icon={picture} label={summary} fallback={<EntryTypeIcon source={source} />} />
          : <EntryTypeIcon source={source} />}
        {count !== undefined && <small>{count}</small>}
        {hasError && <span className="entry-error-dot" aria-label={uiText("ui.validationError")} />}
      </button>;
    })}
    {quest[group].length >= DETAIL_LIMIT ? <small className="entry-toolbar-full">{quest[group].length}/{DETAIL_LIMIT}</small>
      : <button type="button" data-tour={group === "conditions" ? "toolbar-condition" : "toolbar-reward"} className="entry-toolbar-add" aria-label={uiText(group === "conditions" ? "ui.addCondition" : "ui.addReward")}
      onClick={event => {
        const rect = event.currentTarget.getBoundingClientRect();
        actions.openAddMenu(group, rect.left, rect.bottom + 2);
      }}><EntryPlus /></button>}</div>
  </div>;
  return <div className="entry-toolbar">
    {row("conditions", "ui.conditions")}{row("rewards", "ui.rewards")}
    {actions.dialogs}
  </div>;
}
