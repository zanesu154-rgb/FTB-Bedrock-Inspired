import { EntryPlus } from "./EntryVisuals";
import { demoFrame } from "./tour/demo";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { DETAIL_LIMIT, detailHeading, entryPosition } from "../export/detailUi";
import type { Quest } from "../schema/quest";
import { validate } from "../schema/validate";
import { skinView } from "../skin/vanilla-icons";
import { useEditor } from "../store/editorStore";
import { uiText } from "../ui/siteLanguage";
import { Conditions, Rewards } from "./forms/EntryCards";
import { useEntryActions, type Group } from "./forms/entryActions";
import { allStructures, hasPictures, PICTURE_LIMIT, pictureCount, pictured } from "../schema/questStructures";
import { StructureDialog, useQuestStructures, type SaveStructures } from "./StructureDialog";
import { RecipeDialog, useQuestRecipes, type SaveRecipes } from "./RecipeDialog";
import { FieldIssues } from "./forms/FieldIssues";
import { relatedSetup } from "../schema/related";
import { questKey } from "./questIdentity";
import { InsertLink, RelatedQuests } from "./forms/RelatedQuests";
import { QuestQuickProps } from "./forms/QuestQuickProps";
import { projectField } from "./forms/Field";
import { releaseItemIconIds, useReleaseArt } from "./releaseArt";

/** Width and height of the detail body in GUI units (detailUi.questDetailUi). */
const BODY = { width: 350, height: 224 };
const DESCRIPTION = { x: 9, y: 104, width: 332, height: 88 };
const POPOVER_WIDTH = 300;

/** The "+" after a row takes an icon's place, so the row and the "+" are centred together while editing. */
const rowCount = (count: number) => count < DETAIL_LIMIT ? count + 1 : count;
const editorPosition = (center: number, index: number, count: number) => entryPosition(center, index, rowCount(count));
/** How far the preview moves an exported icon to match the editor's layout. */
export function editorEntryShift(index: number, count: number) {
  const from = entryPosition(0, index, count), to = editorPosition(0, index, count);
  return { x: to.x - from.x, y: to.y - from.y };
}

type Popover = { kind: "entry"; group: Group; id: string; anchor: DOMRect } | { kind: "props"; anchor: DOMRect } | { kind: "related"; anchor: DOMRect };

/**
 * Editing controls laid over the exported quest detail (spec §4.7): hotspots on the title,
 * description and entry icons, a pixel "+" after the last condition and reward, and an "编辑 ▾"
 * menu for quest switches. Positioned over the detail body drawn by the preview, so the player
 * view and the edit view show the same detail.
 */
export type JournalFields = {
  title: ReactNode;
  description: ReactNode;
  entry: (group: Group, index: number) => ReactNode;
  add: (group: Group) => ReactNode;
  recipe: (index: number) => ReactNode;
  structure: (index: number) => ReactNode;
  addRecipe: ReactNode;
  /** Opens the related section's settings. */
  related: ReactNode;
};

/** Where edits go when the detail is not a campaign quest (a bounty). */
export type DetailTarget = {
  entries: (patch: Partial<Quest>) => void;
  title: (value: string) => void;
  conditionText: (id: string, value: string) => void;
  namespace: string;
  recipes: SaveRecipes;
  structures: SaveStructures;
  /** Replaces the quest switches in the detail's settings menu. */
  settings?: ReactNode;
};

export function DetailEditor({ quest, coveredByModal, onClose, phone, journal, target }: { target?: DetailTarget; journal?: (fields: JournalFields) => ReactNode; phone: boolean; quest: Quest; coveredByModal: boolean; onClose: () => void }) {
  const state = useEditor();
  const { config, lang, itemNames, skinId, iconUrls, campaignId, locale } = state;
  const layer = useRef<HTMLDivElement>(null);
  const scale = useRef(1);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popover, setPopover] = useState<Popover>();
  const [editing, setEditing] = useState<"title" | "description">();
  const [recipe, setRecipe] = useState<number | "new">();
  const questRecipes = useQuestRecipes(quest);
  const recipeOwner = target ? { quest, namespace: target.namespace, save: target.recipes } : questRecipes;
  const [structure, setStructure] = useState<number | "new">();
  const questStructures = useQuestStructures(quest);
  const structureOwner = target ? { quest, namespace: target.namespace, save: target.structures } : questStructures;
  const release = useReleaseArt();
  const issues = useMemo(() => validate(config, { missingIconSeverity: "warning", siteLocale: state.siteLocale, lang, itemNames, importedResources: state.importedResources, skin: skinView(skinId, Object.keys(iconUrls), releaseItemIconIds(release)) })
    .filter(issue => issue.loc?.questId === quest.id && (target ? issue.code.startsWith("bounty.") : issue.loc.campaignId === campaignId)),
  [config, state.siteLocale, lang, itemNames, state.importedResources, skinId, iconUrls, campaignId, quest.id, release, !target]);
  const onChange = (patch: Partial<Quest>) => { if (target) target.entries(patch); else void state.updateQuest(quest.id, patch); };
  const anchorOf = (group: Group, id: string) => layer.current?.querySelector(`[data-detail-entry="${CSS.escape(`${group}/${id}`)}"]`)?.getBoundingClientRect();
  const fallbackAnchor = () => layer.current?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2, innerHeight / 3, 0, 0);
  const openEntry = (group: Group, id: string) => {
    // Measure now: the updater may run during a later render, when the layer can be detached.
    const anchor = anchorOf(group, id) ?? fallbackAnchor();
    setPopover(current => current?.kind === "entry" && current.group === group && current.id === id ? undefined
      : { kind: "entry", group, id, anchor });
  };
  const actions = useEntryActions({
    quest, onChange, openEntry,
    // The new icon appears once the preview refreshes; anchor at the "+" until then.
    onAdded: (group, id) => {
      const plus = layer.current?.querySelector(`[data-detail-add="${group}"]`)?.getBoundingClientRect();
      setPopover({ kind: "entry", group, id, anchor: plus ?? fallbackAnchor() });
    },
    // One floating panel at a time: a menu replaces the open editor, and tooltips wait until it closes.
    onMenu: () => setPopover(undefined),
    quiet: Boolean(popover),
  });

  useEffect(() => { setPopover(undefined); setEditing(undefined); }, [questKey(quest.id), coveredByModal]);

  useEffect(() => {
    if (!demoFrame) return;
    const reset = () => { setPopover(undefined); setEditing(undefined); };
    window.addEventListener("btb:tour-reset", reset);
    return () => window.removeEventListener("btb:tour-reset", reset);
  }, []);

  // Follow the detail body drawn by the preview (it moves with zoom, resize and page changes).
  useLayoutEffect(() => {
    if (coveredByModal || journal) return;
    let frame = 0;
    const place = () => {
      const element = layer.current;
      const body = document.querySelector<HTMLElement>('.package-shell [data-ui-control="body"]');
      if (element) {
        const rect = body?.getBoundingClientRect();
        const port = body?.closest("[data-fit-detail]")?.getBoundingClientRect();
        // Hide with the detail when something else covers it (the phone's bottom sheet, a drawer).
        const covered = rect && rect.width > 0 && [[175, 30], [12, 198], [338, 198]].some(([x, y]) => {
          const screenY = rect.top + y * rect.width / BODY.width;
          if (port && (screenY < port.top || screenY >= port.bottom)) return false;
          const hit = document.elementFromPoint(rect.left + x * rect.width / BODY.width, screenY);
          // Our own menus and tooltips float above the detail; they do not cover it.
          return hit && !hit.closest(".package-shell, .detail-editor, .detail-popover, .editor-context-menu, .context-shield, .entry-tooltip");
        });
        element.hidden = !rect || rect.width === 0 || Boolean(covered);
        if (rect && rect.width) {
          element.style.left = `${rect.left}px`;
          element.style.top = `${rect.top}px`;
          scale.current = rect.width / BODY.width;
          element.style.transform = `scale(${scale.current})`;
          // This portal is outside the scroll port. Clip its hit targets along with the detail.
          element.style.clipPath = port ? `inset(${Math.max(0, port.top - rect.top) / scale.current}px 0 ${Math.max(0, rect.bottom - port.bottom) / scale.current}px 0)` : "";
        }
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => cancelAnimationFrame(frame);
  }, [coveredByModal, journal]);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector("dialog.modal-root[open], .editor-context-menu, [data-field-popover]")) return;
      if (event.target instanceof Element && event.target.closest(".detail-inline")) return;
      event.preventDefault();
      event.stopPropagation();
      if (popover && !coveredByModal) setPopover(undefined);
      else onClose();
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || popoverRef.current?.contains(target)) return;
      if (target.closest("dialog.modal-root, .editor-context-menu, .detail-editor, .journal-fields")) {
        if (popover && !target.closest("[data-detail-entry], .detail-edit-menu, [data-detail-add=related], [data-detail-related], dialog.modal-root, .editor-context-menu")) setPopover(undefined);
        return;
      }
      // Clicking elsewhere only closes the floating editor; the detail itself closes with its
      // close button or Escape, so a stray click does not throw away the editing context.
      if (popover) setPopover(undefined);
    };
    window.addEventListener("keydown", key, true);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("pointerdown", outside);
    };
  }, [popover, onClose, coveredByModal]);

  // The editor controls are portaled above the preview and would otherwise cover its modal.
  if (coveredByModal) return null;

  const { value: title, placeholder: titleHint, fallbackLabel: titleSource } = projectField(lang, locale, quest.titleKey);
  const { value: description, placeholder: descriptionHint, fallbackLabel: descriptionSource } = projectField(lang, locale, quest.descriptionKey);
  const { headingMargin, headingWidth } = detailHeading(quest);
  const at = (x: number, y: number, width: number, height: number) => ({ left: x, top: y, width, height });
  // A bounty's heading starts after its sign.
  const heading = target ? at(64, 5, 238, 14) : at(headingMargin, 4, headingWidth, 13);
  const row = (group: Group, center: number, only?: number | "add") => {
    const list = quest[group];
    const shown = list.slice(0, DETAIL_LIMIT);
    const plus = editorPosition(center, list.length, list.length);
    return <>
      {shown.map((entry, i) => {
        if (only !== undefined && only !== i) return null;
        const { summary, hasError, handlers } = actions.entry(group, i);
        const { x, y } = editorPosition(center, i, list.length);
        return <button key={entry.id} type="button" className="detail-hotspot detail-entry" aria-label={summary}
          data-tour={!demoFrame ? undefined : group === "conditions" ? "detail-stone" : entry.type === "choice" ? "detail-options" : "detail-diamond"}
          data-detail-entry={`${group}/${entry.id}`} data-entry-error={hasError || undefined}
          aria-expanded={popover?.kind === "entry" && popover.id === entry.id && popover.group === group}
          style={journal ? undefined : at(x - 1, y - 1, 22, 22)} {...handlers}>
          {hasError && <span className="entry-error-dot" aria-label={uiText("ui.validationError")} />}
        </button>;
      })}
      {typeof only !== "number" && list.length < DETAIL_LIMIT && <button type="button" className="detail-add" data-tour={group === "conditions" ? "detail-add-condition" : "detail-add-reward"} data-detail-add={group}
        aria-label={uiText(group === "conditions" ? "ui.addCondition" : "ui.addReward")}
        style={journal ? undefined : at(plus.x + 2, plus.y + 2, 16, 16)}
        onClick={event => {
          const rect = event.currentTarget.getBoundingClientRect();
          actions.openAddMenu(group, rect.left, rect.bottom + 2);
        }}><EntryPlus /></button>}
    </>;
  };

  const popoverBody = (): ReactNode => {
    if (!popover) return null;
    if (popover.kind === "props" && target) return <div className="bounty-fields">{target.settings}</div>;
    if (popover.kind === "props") return <>
      <div className="quick-props"><QuestQuickProps quest={quest} onChange={onChange} /></div>
      <button type="button" className="ghost" onClick={() => {
        setPopover(undefined);
        onClose();
        window.dispatchEvent(new Event("tzgq:inspect-quest"));
      }}>{uiText("ui.openInProperties")}</button>
    </>;
    if (popover.kind === "related") return <RelatedQuests quest={quest} onChange={onChange} />;
    const exists = quest[popover.group].some(entry => entry.id === popover.id);
    if (!exists) return null;
    return popover.group === "conditions"
      ? <Conditions onlyId={popover.id} quest={quest} advanced={false} onChange={onChange} onConditionText={target?.conditionText} />
      : <Rewards onlyId={popover.id} quest={quest} advanced={false} onChange={onChange} namespace={target?.namespace} />;
  };
  const content = popoverBody();

  const openRecipe = (index: number | "new") => { setPopover(undefined); setRecipe(index); };
  const openStructure = (index: number | "new") => {
    // The pictures of conditions come after those of the quest.
    const built = index === "new" ? undefined : pictured(quest)[index - (quest.structures?.length ?? 0)];
    if (built) return openEntry("conditions", built.id);
    setPopover(undefined);
    setStructure(index);
  };
  const picturesFull = pictureCount(quest) >= PICTURE_LIMIT, fullNote = uiText("ui.structures.full").replace("{max}", String(PICTURE_LIMIT));
  const structures = allStructures(quest), hasRecipes = hasPictures(quest);
  // With recipes or block pictures the description keeps to the left half (recipeUi.ts).
  const campaign = config.campaigns.find(entry => entry.id === campaignId);
  // Switched on without anything to list, the section is not there: the description keeps the full width.
  const hasRelated = !target && Boolean(quest.related) && Boolean(campaign && relatedSetup(campaign, quest, lang));
  const openRelated = (anchor: DOMRect) => setPopover(current => current?.kind === "related" ? undefined : { kind: "related", anchor });
  const relatedTop = () => document.querySelector('.package-shell [data-ui-control="related_0"]')?.getBoundingClientRect();
  const descriptionWidth = hasRecipes || hasRelated ? 164 : DESCRIPTION.width;
  const scrollDescription = (deltaY: number) => {
    const scroller = [...document.querySelectorAll<HTMLElement>('.package-shell [data-ui-control="description_scroll"], .package-shell [data-ui-control="description_scroll"] *')]
      .find(element => element.scrollHeight > element.clientHeight + 1);
    scroller?.scrollBy({ top: deltaY });
  };
  const addRecipe = <><button type="button" className="detail-add-recipe" data-detail-add="recipes" disabled={picturesFull}
    aria-label={uiText("ui.recipe.add")} title={picturesFull ? fullNote : uiText("ui.recipe.add")}
    onClick={() => openRecipe("new")}>{"+ " + uiText("ui.recipes")}</button>
    <button type="button" className="detail-add-recipe" data-detail-add="structures" disabled={picturesFull}
      aria-label={uiText("ui.structures.add")} title={picturesFull ? fullNote : uiText("ui.structures.add")}
      onClick={() => openStructure("new")}>{"+ " + uiText("ui.structures.short")}</button></>;
  const describing = editing === "description";
  // Between the scrolling text and the buttons below, where it covers neither.
  const extras = <div className="detail-extras" style={journal ? undefined : { right: 9, top: 192 }}>
    {!target && <InsertLink quest={quest} className="detail-add-recipe" hidden={!describing}
      field={() => layer.current?.querySelector<HTMLTextAreaElement>(".detail-inline-description")} />}
    {!describing && !target && <button type="button" className="detail-add-recipe" data-detail-add="related" aria-expanded={popover?.kind === "related"}
      aria-label={uiText("ui.related.edit")} title={uiText("ui.related.edit")}
      onClick={event => openRelated(event.currentTarget.getBoundingClientRect())}>{(hasRelated ? "" : "+ ") + uiText("ui.related")}</button>}
    {!describing && addRecipe}
  </div>;
  const titleField = editing === "title"
        ? <input className="detail-inline detail-inline-title" autoFocus aria-label={uiText("ui.title")} key={locale} defaultValue={title} placeholder={titleHint} title={titleSource}
          style={journal ? undefined : heading}
          onBlur={event => {
            const value = event.currentTarget.value;
            setEditing(undefined);
            if (value === title) return;
            if (target) target.title(value);
            else void state.setQuestTitle(quest.id, locale, value);
          }}
          onKeyDown={event => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") { event.currentTarget.value = title; event.currentTarget.blur(); }
          }} />
        : <button type="button" className="detail-hotspot" aria-label={uiText("ui.editTitle")} title={uiText("ui.editTitle")}
          style={journal ? undefined : heading} onClick={() => setEditing("title")} />;
  const descriptionField = editing === "description"
        ? <textarea className="detail-inline detail-inline-description" autoFocus aria-label={uiText("ui.description")} key={locale} defaultValue={description} placeholder={descriptionHint} title={descriptionSource}
          style={journal ? undefined : at(DESCRIPTION.x, DESCRIPTION.y, descriptionWidth, DESCRIPTION.height)}
          onBlur={event => {
            const value = event.currentTarget.value;
            setEditing(undefined);
            if (value !== description) state.setLang(locale, quest.descriptionKey, value);
          }}
          onKeyDown={event => {
            if (event.key === "Escape") { event.currentTarget.value = description; event.currentTarget.blur(); }
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) event.currentTarget.blur();
          }} />
        : <button type="button" className="detail-hotspot" aria-label={uiText("ui.editDescription")} title={uiText("ui.editDescription")}
          style={journal ? undefined : at(DESCRIPTION.x, DESCRIPTION.y, descriptionWidth, DESCRIPTION.height)}
          onClick={event => {
            // Below the text when recipes take the right half; it scrolls under this button.
            const top = hasRelated && hasRecipes && !journal ? relatedTop() : undefined;
            if (top && event.clientY >= top.top) openRelated(event.currentTarget.getBoundingClientRect());
            else setEditing("description");
          }}
          // Let the wheel still scroll the description underneath.
          onWheel={event => scrollDescription(event.deltaY)} />;
  return <FieldIssues.Provider value={issues}>
    {journal ? <div ref={layer} className="journal-fields" data-detail-editor={quest.id}>
      {journal({ title: titleField, description: descriptionField, entry: (group, i) => row(group, 0, i), add: group => quest[group].length < DETAIL_LIMIT ? row(group, 0, "add") : null,
        recipe: i => <button type="button" className="detail-hotspot" data-detail-recipe={i} aria-label={uiText("ui.recipe.edit")} title={uiText("ui.recipe.edit")} onClick={() => openRecipe(i)} />,
        structure: i => <button type="button" className="detail-hotspot" data-detail-structure={i} aria-label={uiText("ui.structures.edit")} title={uiText("ui.structures.edit")} onClick={() => openStructure(i)} />,
        addRecipe: extras,
        related: <button type="button" className="detail-hotspot" data-detail-related="" aria-label={uiText("ui.related.edit")} title={uiText("ui.related.edit")}
          onClick={event => openRelated(event.currentTarget.getBoundingClientRect())} /> })}
    </div> : createPortal(<div ref={layer} data-tour="detail-editor" className="detail-editor" data-detail-editor={quest.id}
      style={{ width: BODY.width, height: BODY.height }}>
      <button type="button" data-tour="detail-edit" className="detail-edit-menu" aria-label={uiText("ui.edit")} aria-haspopup="dialog"
        aria-expanded={popover?.kind === "props"} style={at(target ? 40 : 6, target ? 5 : 4, 20, 14)}
        onClick={event => {
          const anchor = event.currentTarget.getBoundingClientRect();
          setPopover(current => current?.kind === "props" ? undefined : { kind: "props", anchor });
        }}>
        <svg viewBox="0 0 10 8" width="12" height="10" aria-hidden="true">
          <path d="M0 6l4-4 1 1-4 4H0zM5 1l1-1 1 1-1 1z" fill="currentColor" /><path d="M7 5h3L8.5 7z" fill="currentColor" />
        </svg>
      </button>
      {titleField}
      {descriptionField}
      {hasRecipes && <button type="button" className="detail-hotspot" {...(quest.recipes ? { "data-detail-recipe": "" } : { "data-detail-structure": "" })} aria-label={uiText(quest.recipes ? "ui.recipe.edit" : "ui.structures.edit")} title={uiText(quest.recipes ? "ui.recipe.edit" : "ui.structures.edit")}
        style={at(177, DESCRIPTION.y, 158, DESCRIPTION.height)} onWheel={event => scrollDescription(event.deltaY)}
        onClick={event => {
          // The pictures scroll under this button, so open the one that was pressed.
          const pressed = (name: string, list?: readonly unknown[]) => (list ?? []).findIndex((_, i) => {
            const rect = document.querySelector(`.package-shell [data-ui-control="${name}_${i}"]`)?.getBoundingClientRect();
            return rect && event.clientY <= rect.bottom;
          });
          const recipeAt = pressed("recipe", quest.recipes), structureAt = pressed("structure", structures);
          if (structures.length && recipeAt < 0) openStructure(structureAt < 0 ? structures.length - 1 : structureAt);
          else openRecipe(Math.max(0, recipeAt));
        }} />}
      {hasRelated && !hasRecipes && <button type="button" className="detail-hotspot" data-detail-related="" aria-label={uiText("ui.related.edit")} title={uiText("ui.related.edit")}
        style={at(177, DESCRIPTION.y, 158, DESCRIPTION.height)} onWheel={event => scrollDescription(event.deltaY)}
        onClick={event => openRelated(event.currentTarget.getBoundingClientRect())} />}
      {extras}
      {row("conditions", 91)}
      {row("rewards", 259)}
    </div>, document.body)}
    {popover && content && createPortal(<Popover phone={phone} close={() => setPopover(undefined)} anchor={popover.anchor} refObject={popoverRef}
      label={uiText(popover.kind === "props" ? target ? "ui.bounty.settings" : "ui.questProperties" : popover.kind === "related" ? "ui.related" : popover.group === "conditions" ? "ui.editCondition" : "ui.editReward")}>
      {content}
    </Popover>, document.body)}
    {actions.dialogs}
    {structure !== undefined && <StructureDialog owner={structureOwner} start={structure} onClose={() => setStructure(undefined)} />}
    {recipe !== undefined && <RecipeDialog owner={recipeOwner} start={recipe} onClose={() => setRecipe(undefined)} />}
  </FieldIssues.Provider>;
}

export function Popover({ anchor, refObject, label, children, phone, close }: {
  phone: boolean; close: () => void;
  anchor: DOMRect; refObject: React.RefObject<HTMLDivElement | null>; label: string; children: ReactNode;
}) {
  useLayoutEffect(() => {
    const element = refObject.current;
    if (!element || phone) return;
    // Below the anchor (above when there is no room), so the icon row and its "+" stay reachable.
    const place = () => {
      // onAdded initially only has the plus button. After the commit the row
      // has re-centred and the new entry is the actual trigger.
      const trigger = demoFrame && document.querySelector('.detail-editor [data-detail-entry][aria-expanded="true"]');
      const rect = trigger ? trigger.getBoundingClientRect() : anchor;
      if (demoFrame) {
        // Let tall choice cards scroll instead of covering the dismiss target.
        element.style.maxHeight = Math.floor(Math.max(rect.top, innerHeight - rect.bottom) - 14) + "px";
      }
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      const x = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), innerWidth - width - 8);
      const below = rect.bottom + 6;
      const y = below + height <= innerHeight - 8 ? below : Math.max(8, rect.top - height - 6);
      element.style.left = `${Math.max(8, x)}px`;
      element.style.top = `${y}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(element);
    return () => observer.disconnect();
  }, [anchor, refObject, phone]);
  return <div ref={refObject} className="detail-popover" role="dialog" aria-label={label}
    data-sheet={phone || undefined} style={phone ? undefined : { width: `min(${POPOVER_WIDTH}px, calc(100vw - 16px))`, maxHeight: "calc(100vh - 16px)" }}>
    {phone && <div className="detail-sheet-header">
      <strong>{label}</strong>
      <button type="button" aria-label={uiText("ui.close")} onClick={close}>×</button>
    </div>}
    {children}
  </div>;
}
