import { useMemo, useState } from "react";
import type { Quest } from "../schema/quest";
import { useEditor } from "../store/editorStore";
import { skinView } from "../skin/vanilla-icons";
import { validate } from "../schema/validate";
import { shownIcon } from "../skin/itemArt";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { ResourceArt } from "./ResourcePicker";
import { releaseIcon, useReleaseArt } from "./releaseArt";
import { localized } from "./preview";
import { EntryToolbar, type Group } from "./forms/EntryToolbar";
import { Conditions, Rewards } from "./forms/EntryCards";
import { Field } from "./forms/Field";
import { FieldIssues } from "./forms/FieldIssues";

export function QuestDetailEditor({ onClose }: { onClose: () => void }) {
  const state = useEditor();
  const release = useReleaseArt();
  const [editingTitle, setEditingTitle] = useState(false);
  const [entry, setEntry] = useState<{ group: Group; id: string }>();
  const { config, selection, lang, iconUrls, campaignId, editLocale, itemNames, skinId } = state;
  const campaign = config.campaigns.find(row => row.id === campaignId);
  const questId = selection?.kind === "quest" ? selection.id : undefined;
  const quest = campaign?.quests.find(row => row.id === questId);
  const issues = useMemo(() => validate(config, { lang, itemNames, skin: skinView(skinId, Object.keys(iconUrls)) })
    .filter(issue => issue.loc?.campaignId === campaignId && issue.loc?.questId === questId),
  [config, lang, itemNames, skinId, iconUrls, campaignId, questId]);
  if (!quest) return null;
  const onChange = (patch: Partial<Quest>) => { void state.updateQuest(quest.id, patch); };
  const title = localized(lang, editLocale, quest.titleKey);
  const icon = shownIcon(quest.icon, iconUrls[quest.icon] ?? releaseIcon(release, quest.icon));
  const dependencyTitles = quest.deps.map(id => {
    const required = campaign!.quests.find(row => row.id === id);
    return required ? localized(lang, editLocale, required.titleKey) : id;
  });
  return <Modal title={uiText("编辑任务详情")} onClose={onClose} onSubmit={() => {}}
    footer={<button type="button" className="primary" onClick={() => {
      onClose();
      window.dispatchEvent(new Event("tzgq:inspect-quest"));
    }}>{uiText("在属性面板中打开")}</button>}>
    <FieldIssues.Provider value={issues}>
      <div className="quest-detail-editor">
        <header className="quest-detail-editor-heading">
          <ResourceArt icon={icon} label={title} />
          {editingTitle ? <Field autoFocus commitOnEnter label={uiText("标题")} value={title} onCommit={value => {
            setEditingTitle(false);
            void state.setQuestTitle(quest.id, editLocale, value);
          }} /> : <button type="button" title={uiText("编辑标题")} onClick={() => setEditingTitle(true)}>{title}</button>}
        </header>
        <EntryToolbar quest={quest} onChange={onChange} onOpen={(group, id) => setEntry({ group, id })} />
        {entry?.group === "conditions" && <Conditions onlyId={entry.id} quest={quest} advanced={false} onChange={onChange} />}
        {entry?.group === "rewards" && <Rewards onlyId={entry.id} quest={quest} advanced={false} onChange={onChange} />}
        <Field label={uiText("说明")} value={localized(lang, editLocale, quest.descriptionKey)}
          onCommit={value => state.setLang(editLocale, quest.descriptionKey, value)} />
        <p className="quest-detail-editor-deps">{uiText("依赖")} · {dependencyTitles.length ? dependencyTitles.join(" · ") : uiText("无")}</p>
      </div>
    </FieldIssues.Provider>
  </Modal>;
}
