import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { publicUrl } from "../publicUrl";
import { questShape, shapes, type Quest } from "../schema/quest";
import { validate } from "../schema/validate";
import { btbFile } from "../skin/btb";
import { resolvePanelTexture } from "../skin/frames";
import { skinView } from "../skin/vanilla-icons";
import { useEditor } from "../store/editorStore";
import { uiText } from "../ui/siteLanguage";
import { CooldownField } from "./forms/CooldownField";
import { Conditions, Rewards } from "./forms/EntryCards";
import { EntryToolbar, type Group } from "./forms/EntryToolbar";
import { Field } from "./forms/Field";
import { FieldIssues } from "./forms/FieldIssues";
import { shapeLabels } from "./forms/Appearance";
import { panelPosition } from "./panelPosition";
import { localized } from "./preview";
import { editorArtwork, useReleaseArt } from "./releaseArt";
import { ResourceArt } from "./ResourcePicker";

const PIN_KEY = "tzgq.questPanelPinned";
const WIDTH = 236;

/** FTB-style quest panel floating beside the quest node on the canvas. */
export function QuestPanel({ onClose }: { onClose: () => void }) {
  const state = useEditor();
  const release = useReleaseArt();
  const { config, selection, lang, iconUrls, uploadedIconIds, campaignId, editLocale, itemNames, skinId } = state;
  const campaign = config.campaigns.find(row => row.id === campaignId);
  const questId = selection?.kind === "quest" ? selection.id : undefined;
  const quest = campaign?.quests.find(row => row.id === questId);
  const [pinned, setPinned] = useState(() => localStorage.getItem(PIN_KEY) === "true");
  const [editingTitle, setEditingTitle] = useState(false);
  const [editingDescription, setEditingDescription] = useState(false);
  const [entry, setEntry] = useState<{ group: Group; id: string }>();
  const panel = useRef<HTMLDivElement>(null);
  const opened = useRef(questId);
  const issues = useMemo(() => validate(config, { lang, itemNames, skin: skinView(skinId, Object.keys(iconUrls)) })
    .filter(issue => issue.loc?.campaignId === campaignId && issue.loc?.questId === questId),
  [config, lang, itemNames, skinId, iconUrls, campaignId, questId]);

  // Unpinned panels belong to the quest they were opened for; pinned ones follow the selection.
  useEffect(() => {
    if (questId === opened.current) return;
    if (!pinned || !questId) { onClose(); return; }
    opened.current = questId;
    setEntry(undefined);
    setEditingTitle(false);
    setEditingDescription(false);
  }, [questId, pinned, onClose]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog.modal-root[open], .editor-context-menu")) return;
      onClose();
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (pinned || !target || panel.current?.contains(target)) return;
      if (target.closest("dialog.modal-root, .editor-context-menu, [data-quest]")) return;
      if (target.closest(".quest-map-stage")) onClose();
    };
    window.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
    };
  }, [pinned, onClose]);

  // Follow the node while the canvas scrolls, zooms or the node moves.
  useLayoutEffect(() => {
    let frame = 0;
    const place = () => {
      const element = panel.current;
      if (element && questId) {
        const node = document.querySelector(`.quest-map-stage [data-quest="${CSS.escape(questId)}"]`);
        const stage = document.querySelector(".quest-map-stage");
        const stageRect = stage?.getBoundingClientRect();
        // On narrow screens the stage can be thinner than the panel: use the whole window then.
        const bounds = stageRect && stageRect.width >= element.offsetWidth + 16 ? stageRect : new DOMRect(0, 0, innerWidth, innerHeight);
        const anchor = node?.getBoundingClientRect()
          ?? new DOMRect(bounds.left + bounds.width / 2 - WIDTH / 2, bounds.top + 40, 0, 0);
        const { x, y, side } = panelPosition(anchor, { width: element.offsetWidth, height: element.offsetHeight },
          { left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height });
        element.style.setProperty("--quest-panel-max", `${Math.max(160, bounds.height)}px`);
        element.style.left = `${x}px`;
        element.style.top = `${y}px`;
        element.dataset.side = side;
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [questId]);

  if (!quest || !campaign) return null;
  const onChange = (patch: Partial<Quest>) => { void state.updateQuest(quest.id, patch); };
  const title = localized(lang, editLocale, quest.titleKey);
  const description = localized(lang, editLocale, quest.descriptionKey);
  const icon = editorArtwork(quest.icon, iconUrls, release, uploadedIconIds);
  const btb = skinId === "btb";
  const texture = btb ? publicUrl(`${btbFile("panel_bg")}.png`) : publicUrl(resolvePanelTexture("shell"));
  const togglePin = () => {
    setPinned(value => {
      localStorage.setItem(PIN_KEY, String(!value));
      return !value;
    });
  };
  return createPortal(<div ref={panel} className={`quest-panel ${btb ? "quest-panel-dark" : "quest-panel-light"}`}
    role="dialog" aria-label={uiText("任务面板")} data-quest-panel={quest.id}
    style={{ width: `min(${WIDTH}px, calc(100vw - 16px))`, borderImageSource: `url("${texture}")` }}>
    <FieldIssues.Provider value={issues}>
      <header className="quest-panel-header">
        <ResourceArt icon={icon} entityId={quest.icon} label={title} />
        {editingTitle
          ? <Field autoFocus commitOnEnter label={uiText("标题")} value={title} onCommit={value => {
            setEditingTitle(false);
            void state.setQuestTitle(quest.id, editLocale, value);
          }} />
          : <button type="button" className="quest-panel-title" title={uiText("编辑标题")} onClick={() => setEditingTitle(true)}>{title || quest.id}</button>}
        <button type="button" className="quest-panel-pin" aria-pressed={pinned} title={uiText(pinned ? "取消固定" : "固定面板")} onClick={togglePin}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 1l5 5-2 1-3 3 1 4-1 1-4-4-4 4H1v-1l4-4-4-4 1-1 4 1 3-3z" fill="currentColor" /></svg>
        </button>
        <button type="button" className="quest-panel-close" aria-label={uiText("关闭")} onClick={onClose}>×</button>
      </header>
      <div className="quest-panel-body">
        <EntryToolbar quest={quest} onChange={onChange} onOpen={(group, id) => setEntry(current => current?.id === id && current.group === group ? undefined : { group, id })} />
        {entry && <div className="quest-panel-entry">
          {entry.group === "conditions"
            ? <Conditions onlyId={entry.id} quest={quest} advanced={false} onChange={onChange} />
            : <Rewards onlyId={entry.id} quest={quest} advanced={false} onChange={onChange} />}
        </div>}
        {editingDescription
          ? <Field autoFocus multiline label={uiText("说明")} value={description} onCommit={value => {
            setEditingDescription(false);
            state.setLang(editLocale, quest.descriptionKey, value);
          }} />
          : <button type="button" className="quest-panel-description" title={uiText("编辑说明")} onClick={() => setEditingDescription(true)}>
            {description ? [...description].slice(0, 40).join("") + ([...description].length > 40 ? "…" : "") : uiText("（无说明）")}
          </button>}
        <details className="quest-panel-props">
          <summary>{uiText("属性")} ▾</summary>
          <label className="field-check"><input type="checkbox" checked={Boolean(quest.optional)}
            onChange={event => onChange({ optional: event.target.checked || undefined })} />
            <span>{uiText("可选任务")}</span></label>
          <label className="field">{uiText("可见性")}
            <select value={quest.visibility ?? "visible"} onChange={event => {
              const value = event.target.value as "visible" | "secret" | "hidden";
              onChange({ visibility: value === "visible" ? undefined : value });
            }}>
              <option value="visible">{uiText("普通可见")}</option>
              <option value="secret">{uiText("保密（问号框）")}</option>
              <option value="hidden">{uiText("隐藏")}</option>
            </select>
          </label>
          <label className="field-check"><input type="checkbox" checked={Boolean(quest.repeatable)}
            onChange={event => onChange({ repeatable: event.target.checked ? { cooldownSec: 300 } : undefined })} />
            <span>{uiText("可重复")}</span></label>
          {quest.repeatable && <div className="field-indent"><CooldownField key={quest.id} cooldownSec={quest.repeatable.cooldownSec}
            onChange={cooldownSec => onChange({ repeatable: { cooldownSec } })} /></div>}
          <label className="field-check"><input type="checkbox" checked={Boolean(quest.autoClaim)}
            onChange={event => onChange({ autoClaim: event.target.checked || undefined })} />
            <span>{uiText("自动领奖")}</span></label>
          <label className="field">{uiText("形状")}
            <select value={questShape(quest)} onChange={event => onChange({ shape: event.target.value as Quest["shape"] })}>
              {shapes.map(shape => <option key={shape} value={shape}>{uiText(shapeLabels[shape])}</option>)}
            </select>
          </label>
          <button type="button" className="ghost" onClick={() => {
            onClose();
            window.dispatchEvent(new Event("tzgq:inspect-quest"));
          }}>{uiText("在属性面板中打开")}</button>
        </details>
      </div>
    </FieldIssues.Provider>
  </div>, document.body);
}
