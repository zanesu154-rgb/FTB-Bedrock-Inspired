import { BringProjects, MoveBar } from "./site/move/MoveBar";
import { AccountDialog, AccountMenu } from "./account/AccountDialog";
import { returnedView, type AccountView } from "./account/parts";
import { carried, carry } from "./account/session";
import { ACCOUNTS } from "./account/api";
import { deflateSync, strFromU8, strToU8, unzipSync } from "fflate";
import { GameEditsButton, GameEditsLink } from "./editor/GameEditsImport";
import type { CheckProject } from "./store/gameEdits";
import { backupAddons, readPackBackup } from "./store/packBackup";
import { useMissingJournalAssets } from "./editor/useJournalAssets";
import { journalColor, JOURNAL_FRAME } from "./export/journal";
import { UpdateBanner } from "./whatsNew/UpdateBanner";
import { transfer } from "./whatsNew/transfers";
import { revealIds, separateReveal } from "./schema/reveal";
import { MiddleSelect } from "./ui/MiddleSelect";
import { Switch } from "./ui/Switch";
import { useCanvasLayout } from "./editor/useCanvasLayout";
import { MiddleText, useTextHint } from "./ui/MiddleText";
import "./community/community.css";
import { c as communityText } from "./community/labels";
import { Catalog } from "./community/Catalog";
import { Submit } from "./community/Submit";
import { Template as CommunityTemplate } from "./community/Template";
import type { Item as CommunityItem } from "./community/api";
import { needsTourPreview } from "./editor/tour/steps";
import { ClaimExclusion } from "./editor/forms/ClaimExclusion";
import { createPortal } from "react-dom";
import { usePhoneLayout, type Phone } from "./ui/phoneLayout";
import { projectBook, bookFitSize } from "./editor/canvasFit";
import { phoneFit } from "./export/chestUi";
import { TouchGraph, useTouchTools } from "./editor/TouchGraph";
import { repairProject, type NumberChange } from "./store/repairProject";
import { packRemovalReferences } from "./editor/packReferences";
import locales from "./i18n/locales.json";
import { defaultText, message } from "./i18n/messages";
import { ProjectTranslations } from "./editor/ProjectTranslations";
import { downloadFile } from "./ui/download";
import type { Guide } from "./guide/schema";
import { GuideCenter } from "./editor/guide/GuideCenter";
import { GuideExportDialog } from "./editor/guide/GuideExport";
import { GuideSettings } from "./editor/guide/GuideSettings";
import { GuideTree } from "./editor/guide/GuideTree";
import { openGuideIssue } from "./editor/guide/place";
import "./editor/guide/guide.css";
import { formatLanguageCaption, languageCaption } from "./editor/languageCaption";
import { newPageTitleKey, pageName, projectKeys, resolveProjectText } from "./schema/projectText";
import { baseLocales, registered, isProjectLocale, projectLabels, siteLanguages, type SiteLocale } from "./i18n/registry";
import { ChapterRequirements } from "./editor/forms/ChapterRequirements";
import { questIdLimit } from "./schema/propertyKeys";
import { addonLabels, chapterRequirements } from "./export/chapterRequirements";
import { withoutRecipes } from "./schema/recipe";
import { StationManagerButton } from "./editor/StationManager";
import { requiredMainPacks, usedImportedResources } from "./export/importedIcons";
import { ThemeSettings } from "./ui/ThemeSettings";
import { darkSkin, type SkinId } from "./skin/frames";
import { canvasClear } from "./skin/blueprint";
import { BackdropCard } from "./editor/BackdropCard";
import { ToastCard, toastSummary } from "./editor/ToastCard";
import { BookColorsCard } from "./editor/BookColorsCard";
import { ColorCodes } from "./editor/ColorCodes";
import { StatusBarToggle } from "./editor/CanvasStatusBar";
import { currentLayout, useLayout, useTouch } from "./ui/layout";
import { PropertiesModeToggle, usePropertiesMode } from "./editor/propertiesMode";
import { QuestSwitches } from "./editor/forms/QuestSwitches";
import { questKey } from "./editor/questIdentity";
import { InsertLink, RelatedQuests, RelatedToggle } from "./editor/forms/RelatedQuests";
import { editorArtwork, getReleaseArt, loadPackReleaseIcons, releaseItemIconIds, retryReleaseArt, useReleaseArt, useReleaseArtProblem } from "./editor/releaseArt";
import { EntryToolbar } from "./editor/forms/EntryToolbar";
import { AppearancePresets } from "./editor/forms/AppearancePresets";
import { QuestSearch } from "./editor/QuestSearch";
import { QuestLinks } from "./editor/QuestLinks";
import { nodeAt, pageNodes, type PageNode } from "./schema/links";
import { adminCommandMenu } from "./editor/adminCommand";
import { closeContextMenu, ContextMenu, openContextMenu, useMenuLongPress } from "./editor/ContextMenu";
import { conditionSummary, listSummary, resourceName, rewardSummary } from "./editor/forms/summaries";
import { Dependencies } from "./editor/forms/Dependencies";
import { exclusivePeers } from "./schema/exclusive";
import { ExclusiveGroup } from "./editor/forms/ExclusiveGroup";
import { Appearance, IconField, IconGrid, IconUpload, ShapePicker, missingIconWarning, shapeLabels } from "./editor/forms/Appearance";
import { FieldIssues } from "./editor/forms/FieldIssues";
import { Conditions, Rewards } from "./editor/forms/EntryCards";
import { RecipeList, useQuestRecipes } from "./editor/RecipeDialog";
import { StructureList, useQuestStructures } from "./editor/StructureDialog";
import { BookItemPanel } from "./editor/BookItemPanel";
import { ProjectSounds, SoundPicker } from "./editor/SoundPicker";
import { BookBackgroundCard, ChapterBackgroundCard, PageBackgroundCard } from "./editor/forms/BackgroundCard";
import { Caption, Field, projectField } from "./editor/forms/Field";
import { publicUrl } from "./publicUrl";
import { uiText as dictionaryText } from "./i18n/messages";
import { chosenLockedProgress, effectiveLockedProgress, lockedProgressSource } from "./schema/lockedProgress";
import type { BountyBoard, LockedProgress } from "./schema/quest";
import { uiText } from "./ui/siteLanguage";
import { useSiteNotice, useTransientError } from "./ui/useSiteNotice";
import { useComparison } from "./editor/useComparison";
import { DEFAULT_SIMULATION, computeGuiLayout } from "./editor/guiLayout";
import { pageEdges } from "./schema/edges";
import { firstSafeCenter } from "./editor/safeArea";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FeedbackDialog, SiteLinkButtons, SponsorDialog, useSponsorMenu } from "./site/SiteExtras";
import { Modal } from "./ui/Modal";
import JSZip from "jszip";
import { acceptsDrop, type TreeItem, type TreePosition } from "./store/outline";
import { BountyEditor } from "./editor/BountyEditor";
import { addBoard, addBounty, addPool, bountiesFull, defaultBoardTitleKey, moveBoard, POOL_LIMIT, poolName, removeBoard } from "./editor/bountyFields";
import { selectBounty, useBoard, useBountySelection } from "./editor/bountySelection";
import { BOARD_LIMIT, bountyArtConfig } from "./schema/bounty";
import { PackagePreview } from "./editor/PackagePreview";
import { inputInteger } from "./schema/numeric";
import { NODE_SIZE } from "./editor/geometry";
import { MAX_ROW_STEP, NODE_STEP, STARTER_PAGE, WIDE_PAGE } from "./editor/editGeometry";
import { localized, nodeVisual, type PreviewMode } from "./editor/preview";
import { ACTIVE, CLAIMABLE, COMPLETE, LOCKED, PROGRESS_MODE_MIGRATION } from "./export/contract";
import { buildPack, controlsWarning, estimateBookControls } from "./export/mcaddon";
import { createExportJob, exportVersion } from "./editor/exportJob";
import { exportPreviewKey, useDebouncedPreview, useDownloadLinks } from "./editor/exportPreview";
import { nextPackVersion, type PackKind } from "./export/packIdentity";
import { loadTemplate, fetchAsset } from "./export/loadTemplate";
import { gameLocales } from "./export/gameLanguages";
import { loadNameShards } from "./editor/resourceNames";
import { dependencyWarning, exportGate, validate, type Issue } from "./schema/validate";
import { questDepMode, questShape, type Campaign, type Chapter, type ChapterGroup, type Quest } from "./schema/quest";
import { skinView } from "./skin/vanilla-icons";
import { selectedIds, useEditor, projectUpdates } from "./store/editorStore";
import { newIdentity } from "./store/progressMode";
import { StartupNotes, WhatsNew } from "./whatsNew/WhatsNew";
import { Tour, TourEntry } from "./editor/tour/Tour";
import { Workshop } from "./editor/tour/workshop";
import { newPracticeProject, resetEvent, supplyFile } from "./editor/tour/session";
import { demoFrame, loadDemo } from "./editor/tour/demo";
import { LANGUAGES as MANUAL_LANGUAGES } from "./manual/languages";

const PREVIEW: { id: PreviewMode; label: string }[] = [
  { id: "derived", label: "ui.byDependency" },
  { id: LOCKED, label: "ui.locked" },
  { id: ACTIVE, label: "ui.active" },
  { id: CLAIMABLE, label: "ui.claimable2" },
  { id: COMPLETE, label: "ui.complete" },
  { id: "cooldown", label: "ui.cooldown2" },
];

export function App() {
  const corrupt = useEditor(state => state.corrupt);
  const boot = useEditor((state) => state.boot);
  const ready = useEditor((state) => state.ready);
  const [searching, setSearching] = useState(false);
  const siteLocale = useEditor((state) => state.siteLocale);
  useEffect(() => { document.documentElement.lang = locales[siteLocale].html; document.title = uiText("ui.btbQuestEditor", siteLocale); }, [siteLocale]);
  useEffect(() => {
    let live = true;
    const mark = () => { if (live) document.documentElement.dataset.fonts = "ready"; };
    if (document.fonts?.status === "loaded") mark();
    else void document.fonts?.ready.then(mark);
    return () => { live = false; };
  }, []);
  const [demoStep, setDemoStep] = useState("");
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    if (!demoFrame) { void boot(); return; }
    const controller = new AbortController();
    window.addEventListener(resetEvent, event => {
      closeContextMenu();
      const step = (event as CustomEvent<string>).detail;
      setEpoch(n => n + 1);
      setSearching(false);
      setDemoStep(step);
    }, { signal: controller.signal });
    void loadDemo(controller.signal).catch(() => {
      if (!controller.signal.aborted) document.body.dataset.tourError = "true";
    });
    return () => controller.abort();
  }, [boot]);
  useEffect(() => {
    const find = () => setSearching(true);
    window.addEventListener("tzgq:find-quest", find);
    return () => window.removeEventListener("tzgq:find-quest", find);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (demoFrame || useEditor.getState().corrupt) return;
      if (document.querySelector(".modal-root[open], .editor-context-menu, .tour-dialog[open]")) return;
      const reading = !!useEditor.getState().config.guide;
      if (!reading && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        setSearching(true);
        return;
      }
      const typing = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement;
      const store = useEditor.getState();
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void exportBackup().catch(error => window.alert(errorMessage(error)));
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        document.querySelector<HTMLButtonElement>(".backup-import")?.click();
        return;
      }
      if (reading || typing || (event.target instanceof Element && event.target.closest("[contenteditable=true]"))) return;
      if (store.display === "graph" && event.key === "Tab" && store.selection?.kind === "quest"
        && !(event.target instanceof Element && event.target.closest("button, a, summary"))) {
        event.preventDefault();
        if (!store.generateChain(1, event.shiftKey ? "y" : "x", store.selection.id)) store.notifyPlacement();
        return;
      }
      if (store.display === "graph" && (event.ctrlKey || event.metaKey)) {
        if (event.key.toLowerCase() === "c" && (store.selection?.kind === "quest" || store.selection?.kind === "quests") && !window.getSelection()?.toString()) {
          event.preventDefault();
          store.copyNodes();
          return;
        }
        if (event.key.toLowerCase() === "v" && store.clipboard) {
          event.preventDefault();
          if (!store.pasteNodes(!event.shiftKey)) store.notifyPlacement();
          return;
        }
      }
      if (store.display !== "graph") return;
      if (event.key === "Enter" && store.selection?.kind === "quest"
        && !(event.target instanceof Element && event.target.closest("button, a, summary, select"))) {
        event.preventDefault();
        window.dispatchEvent(new Event("tzgq:edit-detail"));
        return;
      }
      if (event.target instanceof Element && event.target.closest(".detail-editor, .detail-popover")) return;
      if (event.key === "Delete" || event.key === "Backspace") store.deleteSelection();
      if (event.key === "ArrowLeft") store.nudge(-1, 0);
      if (event.key === "ArrowRight") store.nudge(1, 0);
      if (event.key === "ArrowUp") store.nudge(0, -1);
      if (event.key === "ArrowDown") store.nudge(0, 1);
      if (event.key === "[") store.setPreview(LOCKED);
      if (event.key === "]") store.setPreview(ACTIVE);
      if (event.key === "0") store.resetView();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const screen = !ready || (demoFrame && !demoStep)
    ? <div className="grid h-full place-items-center text-[var(--text)]">{uiText("ui.restoringLocalProject")}</div>
    : corrupt ? <Corrupt key={corrupt} />
    : demoFrame
      ? <div style={{ height: "100%" }} data-demo-step={demoStep} data-tour-epoch={epoch}>
          <Shell demoStep={demoStep} epoch={epoch} />
          {demoStep.endsWith("install") && <Workshop key={epoch} />}
          {searching && demoStep === "m-search" && <QuestSearch key={epoch} close={() => setSearching(false)} />}
        </div>
      : <><Shell /><Tour />{searching && <QuestSearch close={() => setSearching(false)} />}</>;
  return <>{screen}<StartupNotes ready={ready} corrupt={!!corrupt} /></>;
}

type Panel = "tree" | "details";
type DetailsTab = "quest" | "issues" | "lang" | "skin";

function Shell({ demoStep, epoch }: { demoStep?: string; epoch?: number }) {
  const projectId = useEditor(state => state.projectId);
  const [bountyOpen, setBountyOpen] = useState(false);
  useLayoutEffect(() => {
    setBountyOpen(demoStep === "pool" || demoStep === "refresh");
    if (!demoStep) return;
    setTab(["skin","background"].includes(demoStep) ? "skin" : "quest");
    setPhonePanel(["p-title","p-collect","p-reward","p-target"].includes(demoStep) ? "details" : "tree");
    setAdvanced(demoStep !== "mode");
  }, [projectId, demoStep, epoch]);
  useLayoutEffect(() => {
    if (!demoStep || bountyOpen) return;
    const sectionId = demoStep === "collect" ? "conditions" : ["reward","choice","random","rarity"].includes(demoStep) ? "rewards" : ["item","block","icon"].includes(demoStep) ? "appearance" : demoStep === "m-recipe" ? "recipes" : "";
    for (const section of document.querySelectorAll<HTMLDetailsElement>(
      'details[data-tour="conditions"], details[data-tour="rewards"], details[data-tour="appearance"], details[data-tour="recipes"]'
    )) section.open = section.dataset.tour === sectionId;
  }, [demoStep, bountyOpen, epoch]);
  const selection = useEditor((state) => state.selection);
  const display = useEditor((state) => state.display);
  const [ordinary, setOrdinary] = useState<Panel | null>(null);
  const [phonePanel, setPhonePanel] = useState<Panel>(() => localStorage.getItem("tzgq.phonePanel") === "detail" ? "details" : "tree");
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<DetailsTab>("quest");
  const navigatingIssue = useRef(false);
  const [advanced, setAdvanced] = useState(() => localStorage.getItem("tzgq.advanced") !== "false");
  const issues = useIssues();
  const guide = useEditor(state => state.config.guide);
  const base = useLayout();
  const touch = useTouch();
  const { phone, keyboard, visible, full } = usePhoneLayout(touch);
  const layout = phone === "landscape" ? "compact" : phone ?? base;
  const panel = phone ? phonePanel : ordinary;
  const setPanel = (next: Panel | null) => {
    if (!phone) return setOrdinary(next);
    if (next) {
      setPhonePanel(next);
      if (!demoFrame) localStorage.setItem("tzgq.phonePanel", next === "tree" ? "overview" : "detail");
    }
  };
  const propertiesMode = usePropertiesMode();
  // Drawers only exist in the wide layout; portrait and compact have their own panels (spec mobile §4.1).
  const drawerMode = !demoFrame && !guide && layout === "wide" && propertiesMode === "drawer";
  const treeDrawer = layout === "wide" && touch;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [treeOpen, setTreeOpen] = useState(false);
  const openDrawer = () => setDrawerOpen(true);
  // Drawer mode: Esc or a click on the canvas folds the drawer away again.
  useEffect(() => {
    const properties = drawerMode && drawerOpen;
    const tree = treeDrawer && treeOpen;
    if (!properties && !tree) return;
    const fold = () => {
      if (properties) setDrawerOpen(false);
      if (tree) setTreeOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (document.querySelector("dialog.modal-root[open], .editor-context-menu, .detail-editor")) return;
      fold();
    };
    const outside = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest(".package-viewport, .quest-map-stage, .canvas-col") && !target.closest("#details-panel, #tree-panel")) fold();
    };
    window.addEventListener("keydown", key);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", outside);
    };
  }, [drawerMode, drawerOpen, treeDrawer, treeOpen]);
  useEffect(() => {
    if (navigatingIssue.current) { navigatingIssue.current = false; return; }
    if (display === "graph" && (selection?.kind === "quest" || phone && selection?.kind === "quests") && (phone || currentLayout() !== "wide")) {
      setTab("quest");
      setPanel("details");
    }
  }, [display, selection]);
  useEffect(() => {
    const inspect = () => { setTab("quest"); setPanel("details"); setDrawerOpen(true); };
    const showBookBackground = () => { setTab("skin"); setPanel("details"); };
    const editLockedProgress = () => {
      setTab("quest");
      setPanel("details");
      setDrawerOpen(true);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.querySelector<HTMLElement>("#details-panel [data-locked-progress]")?.scrollIntoView({ block: "nearest" });
      }));
    };
    window.addEventListener("tzgq:show-book-background", showBookBackground);
    window.addEventListener("tzgq:inspect-quest", inspect);
    window.addEventListener("tzgq:edit-locked-progress", editLockedProgress);
    return () => {
      window.removeEventListener("tzgq:inspect-quest", inspect);
      window.removeEventListener("tzgq:show-book-background", showBookBackground);
      window.removeEventListener("tzgq:edit-locked-progress", editLockedProgress);
    };
  }, [phone]);
  const jumpToIssue = (issue: Issue) => {
    if (guide) {
      openGuideIssue(issue);
      setTab(issue.loc?.guide ? "quest" : "lang");
      setPanel("details");
      return;
    }
    const bounty = issue.code.startsWith("bounty.");
    setBountyOpen(bounty);
    if (bounty) selectBounty(issue.loc?.questId ? { kind: "bounty", id: issue.loc.questId } : undefined, issue.loc?.boardId);
    const field = issue.loc?.field;
    openDrawer();
    navigatingIssue.current = !!issue.loc;
    locateIssue(issue);
    if (field === "id" || field === "x" || field === "y") setAdvanced(true);
    setTab(field || phone && issue.loc ? "quest" : "issues");
    setPanel("details");
    requestAnimationFrame(() => {
      const target = field && document.querySelector<HTMLElement>(`#details-panel [data-issue-field="${CSS.escape(field)}"]`);
      if (!target) {
        if (phone && issue.loc) return;
        setTab("issues");
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".issues-list button")?.focus());
        return;
      }
      for (let parent = target.parentElement; parent; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      target.focus();
      target.scrollIntoView({ block: "nearest" });
    });
  };
  const toggle = (next: Panel) => setPanel(panel === next ? null : next);
  return (
    <div className="shell" data-phone={phone} data-keyboard={keyboard || undefined} style={phone ? { height: visible } : undefined} data-layout={layout} data-touch={touch || undefined}>
      <ContextMenu />
      <TopBar onMenu={() => setTreeOpen(false)} layout={layout} phone={phone} setHost={setHost} onReference={jumpToIssue} epoch={epoch} demoStep={demoStep} issues={issues} advanced={advanced} setAdvanced={value => {
        setAdvanced(value);
        if (!demoFrame) localStorage.setItem("tzgq.advanced", String(value));
      }} showIssues={() => {
        setTab("issues");
        setPanel("details");
        setTreeOpen(false);
        openDrawer();
        requestAnimationFrame(() => {
          const list = document.querySelector<HTMLElement>('#details-panel [data-tab="issues"]');
          list?.scrollTo({ top: 0 });
          list?.querySelector<HTMLButtonElement>(".issues-list button")?.focus({ preventScroll: true });
        });
      }} />
      {!demoFrame && <UpdateBanner />}
      {!demoFrame && <MoveBar />}
      {!demoFrame && <GameEditsFromLink />}
      <ReleaseArtBanner />
      <nav className="mobile-panel-tabs" aria-label={uiText("ui.editorPanels")}>
        <button aria-controls="tree-panel" aria-expanded={panel === "tree"} onClick={() => toggle("tree")}><MiddleText>{uiText(guide ? "ui.guide.tree" : "ui.projectChapters")}</MiddleText></button>
        <button aria-controls="details-panel" aria-expanded={panel === "details"} onClick={() => toggle("details")}><MiddleText>{uiText("ui.propertiesValidation")}</MiddleText></button>
      </nav>
      <div className="workspace" data-properties={drawerMode ? "drawer" : "docked"} data-drawer-open={drawerMode && drawerOpen}
        data-tree={treeDrawer ? "drawer" : undefined} data-tree-open={treeDrawer ? treeOpen : undefined}>
        <BottomPanel id="tree-panel" title={uiText(guide ? "ui.guide.tree" : "ui.projectChapters")} open={panel === "tree"} onClose={() => setPanel(null)}>
          {guide ? <GuideTree guide={guide} issues={issues} onOpen={() => { setTab("quest"); setTreeOpen(false); if (!phone) setPanel(null); }} /> : <Tree issues={issues} bountyOpen={bountyOpen} onBounty={properties => {
            setBountyOpen(true);
            // On a phone the list and the properties share one place: the list stays until the properties are asked for.
            if (phone && !properties) return;
            setTab("quest"); setPanel("details"); openDrawer(); setTreeOpen(false);
          }}
            onNavigate={(inspect) => { setBountyOpen(false); setTab("quest"); setPanel(phone && useEditor.getState().selection?.kind !== "quest" ? "tree" : inspect ? "details" : null); }} />}
        </BottomPanel>
        {phone && <nav className="phone-tabs" aria-label={uiText("ui.editorPanels")}>
          <button aria-pressed={panel === "tree"} onClick={() => setPanel("tree")}><MiddleText>{uiText(guide ? "ui.guide.tree" : phone === "portrait" ? "ui.phoneOverview" : "ui.overview")}</MiddleText></button>
          {phone === "portrait" ? <button aria-pressed={panel === "details"} onClick={() => setPanel("details")}><MiddleText>{uiText(guide ? "ui.properties" : "ui.phoneDetails")}</MiddleText></button> :
            ([["quest","ui.properties"],["issues","ui.validation"],["lang","ui.language"],...guide ? [] : [["skin","ui.appearance"]] as const] as const).map(([key,label]) =>
              <button key={key} aria-pressed={panel === "details" && tab === key} onClick={() => { setTab(key); setPanel("details"); }}><MiddleText>{uiText(label)}</MiddleText></button>)}
        </nav>}
        {guide ? <GuideCenter guide={guide} /> : <Center fullHeight={full} liveOnly={!!demoStep && !needsTourPreview(demoStep)} phone={phone} host={host} bountyOpen={bountyOpen} onBounty={setBountyOpen} issues={issues} />}
        <BottomPanel id="details-panel" title={uiText("ui.editorPanels")} open={panel === "details"} onClose={() => setPanel(null)}>
          {guide ? <GuideAside guide={guide} tab={tab} setTab={setTab} issues={issues} onIssue={jumpToIssue} /> : <Aside phone={!!phone} bountyOpen={bountyOpen} onIssue={jumpToIssue} tab={tab} setTab={setTab} advanced={advanced} issues={issues} />}
        </BottomPanel>
        {drawerMode && <button type="button" className="properties-drawer-handle" aria-controls="details-panel"
          aria-expanded={drawerOpen} aria-label={uiText("ui.propertiesPanel")} title={uiText("ui.propertiesPanel")} onClick={() => setDrawerOpen(open => !open)}>
          {drawerOpen ? "»" : "«"}
        </button>}
        {treeDrawer && <button type="button" className="tree-drawer-handle" aria-controls="tree-panel"
          aria-expanded={treeOpen} aria-label={uiText("ui.projectChapters")} title={uiText("ui.projectChapters")} onClick={() => setTreeOpen(open => !open)}>
          {treeOpen ? "«" : "»"}
        </button>}
        {phone === "landscape" ? <PortraitSplit key="landscape" landscape /> : !phone && layout === "portrait" && <PortraitSplit />}
      </div>
    </div>
  );
}

const SPLIT_KEYS = { row: "tzgq.portraitSplit", column: "tzgq.portraitColumns" } as const;
const SPLIT_DEFAULTS = { row: 0.42, column: 0.45 };
const readSplit = (axis: keyof typeof SPLIT_KEYS, landscape = false) => {
  const value = Number(localStorage.getItem(SPLIT_KEYS[axis]));
  return value >= 0.2 && value <= 0.8 ? value : landscape ? 0.62 : SPLIT_DEFAULTS[axis];
};

/** Draggable dividers of the portrait layout: preview above, tree and properties side by side below (spec mobile §4.2). */
function PortraitSplit({ landscape = false }) {
  const [split, setSplit] = useState(() => ({ row: readSplit("row"), column: readSplit("column", landscape) }));
  useLayoutEffect(() => {
    const workspace = document.querySelector<HTMLElement>(".workspace");
    workspace?.style.setProperty("--portrait-row", `${split.row * 100}%`);
    workspace?.style.setProperty("--portrait-column", `${split.column * 100}%`);
    return () => {
      workspace?.style.removeProperty("--portrait-row");
      workspace?.style.removeProperty("--portrait-column");
    };
  }, [split]);
  const divider = (axis: "row" | "column") => <div className={`portrait-divider portrait-divider-${axis}`} role="separator"
    aria-orientation={axis === "row" ? "horizontal" : "vertical"} aria-label={uiText(axis === "row" ? "ui.resizePreviewHeight" : "ui.resizeColumnWidth")}
    aria-valuenow={Math.round(split[axis] * 100)} aria-valuemin={20} aria-valuemax={80} tabIndex={0}
    onDoubleClick={() => { localStorage.removeItem(SPLIT_KEYS[axis]); setSplit(current => ({ ...current, [axis]: landscape ? 0.62 : SPLIT_DEFAULTS[axis] })); }}
    onKeyDown={event => {
      const step = event.key === (axis === "row" ? "ArrowUp" : "ArrowLeft") ? -0.05 : event.key === (axis === "row" ? "ArrowDown" : "ArrowRight") ? 0.05 : 0;
      if (!step) return;
      event.preventDefault();
      const value = Math.min(0.8, Math.max(0.2, split[axis] + step));
      localStorage.setItem(SPLIT_KEYS[axis], String(value));
      setSplit(current => ({ ...current, [axis]: value }));
    }}
    onPointerDown={event => {
      const workspace = event.currentTarget.closest<HTMLElement>(".workspace");
      if (!workspace) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      const rect = workspace.getBoundingClientRect();
      const move = (next: PointerEvent) => {
        const ratio = axis === "row" ? (next.clientY - rect.top) / rect.height : (next.clientX - rect.left) / rect.width;
        const value = Math.min(0.8, Math.max(0.2, ratio));
        setSplit(current => ({ ...current, [axis]: value }));
        localStorage.setItem(SPLIT_KEYS[axis], String(value));
      };
      const element = event.currentTarget;
      const end = () => {
        element.removeEventListener("pointermove", move);
        element.removeEventListener("pointerup", end);
        element.removeEventListener("pointercancel", end);
      };
      element.addEventListener("pointermove", move);
      element.addEventListener("pointerup", end);
      element.addEventListener("pointercancel", end);
    }} />;
  return <>{!landscape && divider("row")}{divider("column")}</>;
}

function BottomPanel({ id, title, open, onClose, children }: {
  id: string; title: string; open: boolean; onClose: () => void; children: ReactNode;
}) {
  const swipeStart = useRef<number | null>(null);
  return (
    <section id={id} className="bottom-panel" data-open={open} aria-label={title}>
      <div className="bottom-panel-header"
        onPointerDown={(event) => {
          if (event.pointerType !== "touch" || (event.target as Element).closest("button")) return;
          swipeStart.current = event.clientY;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerUp={(event) => {
          if (swipeStart.current !== null && event.clientY - swipeStart.current > 48) onClose();
          swipeStart.current = null;
        }}
        onPointerCancel={() => { swipeStart.current = null; }}
      >
        <span>{title}</span>
        <button className="ghost" onClick={onClose}>{uiText("ui.collapse")}</button>
      </div>
      {children}
    </section>
  );
}

function shortcut(keys: string) {
  const modifier = /Mac|iPhone|iPad/i.test(navigator.platform) ? "Command" : "Ctrl";
  return [modifier, ...keys.split(" ")].join(" + ");
}


function useTopbarMenus(onMenu: () => void) {
  const header = useRef<HTMLElement>(null);
  const opened = useRef(onMenu);
  opened.current = onMenu;
  useEffect(() => {
    const bar = header.current!;
    const menus = () => Array.from(bar.querySelectorAll<HTMLDetailsElement>("details.project-picker[open]"));
    const closeOutside = (target: Node) => {
      for (const menu of menus()) if (!menu.contains(target)) menu.open = false;
    };
    const pointer = (event: PointerEvent) => {
      if (!document.querySelector("dialog[open], .editor-context-menu")) closeOutside(event.target as Node);
    };
    // Native summary activation also dispatches click for Enter and Space.
    // toggle is deferred, so a late open event must not close a newer menu.
    const place = () => {
      bar.style.setProperty("--menu-top", bar.getBoundingClientRect().bottom + "px");
      // On computers the drawer covers the chapter column exactly, whose width follows the window.
      const column = document.querySelector('.workspace:not([data-tree="drawer"]) > #tree-panel > .pack-col')?.getBoundingClientRect();
      if (column?.width) bar.style.setProperty("--menu-width", column.width + "px");
    };
    const activate = (event: MouseEvent) => {
      place();
      const summary = (event.target as Element).closest(".project-picker > summary");
      if (summary) closeOutside(summary);
    };
    const toggle = (event: Event) => {
      const menu = event.target;
      if (!(menu instanceof HTMLDetailsElement) || !menu.matches(".project-picker")) return;
      if (!menu.open) menu.querySelectorAll<HTMLDetailsElement>("details[open]").forEach(child => { child.open = false; });
      if (!menu.matches(".main-menu") || demoFrame || document.querySelector("dialog[open]")) return;
      // The drawer takes the focus, and gives it back unless something else has it by now.
      if (menu.open) {
        opened.current();
        menu.querySelector(".main-drawer")?.scrollTo(0, 0);
        menu.querySelector<HTMLElement>(".main-drawer")?.focus({ preventScroll: true });
      } else if (document.activeElement === document.body || menu.contains(document.activeElement)) menu.querySelector("summary")?.focus({ preventScroll: true });
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open], .editor-context-menu")) return;
      const menu = menus().at(-1);
      if (!menu) return;
      event.preventDefault();
      event.stopPropagation();
      menu.open = false;
      menu.querySelector("summary")?.focus();
    };
    place();
    const sizes = new ResizeObserver(place);
    sizes.observe(bar);
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", key, true);
    bar.addEventListener("click", activate, true);
    bar.addEventListener("toggle", toggle, true);
    return () => {
      sizes.disconnect();
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", key, true);
      bar.removeEventListener("click", activate, true);
      bar.removeEventListener("toggle", toggle, true);
    };
  }, []);
  return header;
}

type ListedProject = { id: string; name: string; updatedAt: number };
type ProjectDialog = { action: "rename" | "delete"; project: ListedProject };

const RECENT_PROJECTS = 5;

function ProjectList() {
  const saved = useEditor(state => state.projects);
  const current = useEditor(state => state.projectId);
  const [all, setAll] = useState(false);
  const projects = useMemo(() => [...saved].sort((a, b) => Number(b.id === current) - Number(a.id === current) || b.updatedAt - a.updatedAt), [saved, current]);
  const site = useEditor(state => state.siteLocale);
  const [dialog, setDialog] = useState<ProjectDialog>();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const press = useMenuLongPress(500);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
      setDialog(undefined);
    } catch (error) {
      window.alert(errorMessage(error));
    } finally { setBusy(false); }
  }
  return <>
    {(all ? projects : projects.slice(0, RECENT_PROJECTS)).map(project => {
      const { id } = project;
      const duplicateName = projects.some(other => other.id !== id && other.name === project.name);
      const when = duplicateName ? new Date(project.updatedAt).toLocaleString(locales[site].tag, {
        hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
      }) : "";
      const open = () => void run(() => useEditor.getState().selectProject(id));
      const menu = (x: number, y: number) => openContextMenu(x, y, [
        ...(current === id ? [] : [{ label: uiText("ui.projects.open"), run: open }]),
        { label: uiText("ui.rename"), run: () => { setName(project.name); setDialog({ action: "rename", project }); } },
        { label: uiText("ui.copy"), run: () => void run(() => transfer(useEditor.getState().duplicate(id))) },
        { label: uiText("ui.projects.backup"), run: () => void run(() => exportBackup(id)) },
        { label: uiText("ui.delete"), run: () => setDialog({ action: "delete", project }) },
      ]);
      return <div key={id} className="project-list-row"
        onPointerDown={event => { if (!busy) press.begin(event, menu); }}
        onPointerMove={press.move} onPointerCancel={press.clear} onPointerUp={press.clear}
        onContextMenu={event => event.preventDefault()}
        onClickCapture={event => {
          if (event.detail && press.suppressClick()) { event.preventDefault(); event.stopPropagation(); }
        }}>
        <button disabled={busy} aria-current={current === id || undefined} title={project.name} onClick={event => {
          event.currentTarget.closest("details")?.removeAttribute("open");
          if (id !== current) open();
        }}>{current === id ? "✓ " : ""}{project.name}{when && " · " + when}</button>
        <button disabled={busy} aria-label={uiText("ui.projects.actions") + " " + project.name} aria-haspopup="menu"
          onClick={event => {
            const rect = event.currentTarget.getBoundingClientRect();
            menu(rect.left, rect.bottom);
          }}>⋯</button>
      </div>;
    })}
    {projects.length > RECENT_PROJECTS && <button type="button" className="all-projects" aria-expanded={all} onClick={() => setAll(!all)}>
      {uiText("ui.allProjects").replace("{n}", String(projects.length))}<span aria-hidden="true">{all ? "▴" : "▾"}</span></button>}
    {dialog && <Modal busy={busy} title={uiText(dialog.action === "rename" ? "ui.renameProject" : "ui.deleteProject")}
      onClose={() => setDialog(undefined)} onSubmit={() => {
        if (dialog.action === "rename" && !name.trim()) return;
        void run(() => dialog.action === "rename" ? useEditor.getState().setName(name, dialog.project.id)
          : useEditor.getState().removeProject(dialog.project.id));
      }} footer={dialog.action === "rename"
        ? <button className="modal-action" disabled={busy || !name.trim()}>{uiText("ui.confirm")}</button>
        : <button className="danger" disabled={busy}>{uiText("ui.delete")}</button>}>
      {dialog.action === "rename"
        ? <label className="field">{uiText("ui.projectName")}<input autoFocus required value={name} onChange={event => setName(event.target.value)} /></label>
        : <><strong style={{ overflowWrap: "anywhere" }}>{dialog.project.name}</strong><p>{uiText("ui.deleteThisProjectThisCannotBeUndone")}</p></>}
    </Modal>}
  </>;
}

function TopBar({ layout, phone, setHost, issues, advanced, setAdvanced, showIssues, demoStep, epoch, onReference, onMenu }: {
  onMenu: () => void;
  layout: ReturnType<typeof useLayout>; phone: Phone; setHost: (element: HTMLDivElement | null) => void;
  epoch?: number;
  onReference: (issue: Issue) => void;
  demoStep?: string;
  issues: Issue[]; advanced: boolean; setAdvanced: (value: boolean) => void; showIssues: () => void;
}) {
  const state = useEditor();
  const [exporting, setExporting] = useState(false);
  const [sourceLocale, setSourceLocale] = useState(state.siteLocale);
  const [posting, setPosting] = useState(() => {
    const entry = new URLSearchParams(location.search).get("community");
    return !demoFrame && !new URLSearchParams(location.search).has("template") && (entry === "submit" || entry === "history") ? entry : "";
  });
  const [communityTab, setCommunityTab] = useState(false);
  const [communitySource, setCommunitySource] = useState<CommunityItem | string | null>(() =>
    demoFrame ? null : new URLSearchParams(location.search).get("template"));
  const [accountView, setAccountView] = useState<AccountView | null>(() => demoFrame || !ACCOUNTS ? null : returnedView());
  useEffect(() => {
    // Signing in with Discord started in the submission window: go back there.
    const posting = carried("btb.posting");
    carry("btb.posting", null);
    if (posting && accountView?.note === "account.signedIn") { setAccountView(null); setPosting("submit"); }
  }, []);
  const [creating, setCreating] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [codes, setCodes] = useState(false);
  const [extra, setExtra] = useState<"sponsor" | "feedback" | null>(null);
  const sponsors = useSponsorMenu();
  const [newName, setNewName] = useState("");
  const [template, setTemplate] = useState<"blank" | "sample" | "guide" | "guideSample">("blank");
  const { guide } = state.config;
  const blocking = issues.filter(issue => issue.severity === "error");
  const warningCount = issues.filter(issue => issue.severity === "warning").length;
  const hintsOnly = issues.length > 0 && !blocking.length && !warningCount;
  const save = state.saveStates[state.projectId ?? ""];
  const exportLabel = blocking.length ? blocking[0].message : uiText("ui.exportAddOn");
  const wide = !phone && layout === "wide";
  const saveText = uiText(save === "saving" ? "ui.saving" : save === "failed" ? "ui.saveFailed" : "ui.savedInThisBrowser");
  // docs/spec/menu-drawer.md. The page below dims on phones and portrait tablets.
  const mainMenu = () => (
      <details key="menu" className="main-menu project-picker" data-dim={!wide || undefined}>
        <summary data-tour="file-toggle" role="button" aria-label={uiText("ui.menu")} title={uiText("ui.menu")}>☰</summary>
        <div className="main-drawer" data-tour="file" tabIndex={-1}>
          {!demoFrame && <div className="menu-group">
            <button data-manual onClick={() => window.open(publicUrl(`manual/${MANUAL_LANGUAGES[state.siteLocale === "zh_CN" ? "zh_CN" : "en_US"].path}/`), "_blank", "noopener,noreferrer")}>{uiText("ui.openManual")}</button>
          </div>}
          <div className="menu-group">
            <p className="menu-label">{uiText("ui.myProjects")}
              {!wide && <small data-save={save ?? "saved"} role="status">{saveText}</small>}</p>
            <ProjectList />
            {!demoFrame && <BringProjects />}
          </div>
          <div className="menu-group">
            <button data-tour="new-project" onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); setTemplate("blank"); setNewName(""); setSourceLocale(state.siteLocale); setCommunityTab(false); setCreating(true); }}>{uiText("ui.new")}</button>
            <button onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); setTemplate("sample"); setNewName(""); setSourceLocale(state.siteLocale); setCommunityTab(false); setCreating(true); }}>{uiText("ui.startFromATemplate")}</button>
            <button onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); void transfer(state.duplicate()).catch(error => window.alert(errorMessage(error))); }}>{uiText("ui.duplicateThisProject")}</button>
          </div>
          <div className="menu-group"><Backup epoch={epoch} />{!demoFrame && !guide && <GameEditsMenu />}{ACCOUNTS && (demoFrame ? <button type="button" data-tour="account-entry">{dictionaryText("account.menu")}</button> : <AccountMenu open={setAccountView} />)}</div>
          <div className="menu-group"><MainPackImport onReference={onReference} key={state.projectId} step={demoStep} epoch={epoch} /><StationManagerButton className="tree-btn" /></div>
          <div className="menu-group">
            {!guide && <BookItemPanel />}
            <button disabled={!!blocking.length} title={exportLabel} onClick={() => setExporting(true)}>{uiText("ui.exportAddOn")}</button>
          </div>
          <div className="menu-group"><p className="menu-label">{uiText("ui.view")}</p>
            {viewItems}
            {!wide && !guide && <div className="menu-row"><span>{uiText("ui.editorMode")}</span>{editorLevel}</div>}
          </div>
          {!wide && <div className="menu-group">{siteLanguage}</div>}
          <div className="menu-group">
            {!demoFrame && <>
              {!guide && <button onClick={event => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                setPosting("submit");
              }}>{communityText("submit")}</button>}
              <button onClick={() => window.open(publicUrl("community/"), "_blank", "noopener,noreferrer")}>{communityText("browse")}</button>
            </>}
            <TourEntry />
            {!demoFrame && <button onClick={event => {
              event.currentTarget.closest("details")?.removeAttribute("open");
              setHistoryOpen(true);
            }}>{dictionaryText("news.menu")}</button>}
            <button onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); setShortcuts(true); }}>{uiText("ui.keyboardShortcuts")}</button>
            <button onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); setCodes(true); }}>{uiText("ui.codes.title")}</button>
          </div>
          {!wide && <div className="menu-group">{linkButtons}</div>}
        </div>
      </details>
  );
  const closeMenu = (event: React.MouseEvent) => event.currentTarget.closest("details")?.removeAttribute("open");
  const editorLevel = <div data-tour="mode" className="segments editor-level" role="group" aria-label={uiText("ui.editorMode")}>
    <button aria-pressed={!advanced} onClick={() => setAdvanced(false)}>{uiText("ui.simple")}</button>
    <button data-tour="advanced" aria-pressed={advanced} onClick={() => setAdvanced(true)}>{uiText("ui.advanced")}</button>
  </div>;
  const viewItems = guide ? <ThemeSettings /> : <><button onClick={event => { closeMenu(event); state.setDisplay("list"); }}>{uiText("ui.list")}</button>
    <StatusBarToggle /><PropertiesModeToggle /><ThemeSettings /></>;
  const header = useTopbarMenus(onMenu);
  const linkButtons = <SiteLinkButtons sponsor={sponsors.length > 0} onSponsor={() => setExtra("sponsor")} onFeedback={() => setExtra("feedback")} />;
  useLayoutEffect(() => {
    if (!demoStep) return;
    setCreating(false); setNewName(""); setExporting(false);
    const file = header.current?.querySelector('[data-tour="file"]')?.closest("details");
    header.current?.querySelectorAll("details").forEach(menu => {
      menu.open = menu === file ? ["create","backup","restore","main","append","addons","theme"].includes(demoStep) : false;
    });
  }, [demoStep, epoch, header]);
  const siteLanguage = <details data-tour="site-language" className={phone || layout !== "wide" ? "language-menu project-picker" : "more-menu language-menu project-picker"}>
    <summary data-tour="language-toggle" className="site-language" title={uiText(phone || layout !== "wide" ? "ui.chooseSiteLanguage" : "ui.more")} role="button" aria-label={uiText("ui.siteLanguage")}>
      {phone && <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M2 5h12M8 2v3M12 5Q10 14 2 17M5 8q2 5 7 7M12 22l5-13 5 13M14 18h6" />
      </svg>}
      {siteLanguages.find(item => item.id === state.siteLocale)?.label}
    </summary>
    <div>
      {!phone && layout === "wide" && <>
        {linkButtons}
        {!demoFrame && <button onClick={() => window.open(publicUrl("community/"), "_blank", "noopener,noreferrer")}>{communityText("browse")}</button>}
        <p className="menu-label">{uiText("ui.siteLanguage")}</p>
      </>}
      {siteLanguages.map(({ id, label }) =>
      <button data-tour={id === siteLanguages.find(row => row.id !== state.siteLocale)?.id ? "other-language" : undefined} key={id} type="button" lang={id.replace("_", "-")} aria-pressed={state.siteLocale === id}
        onClick={event => {
          state.setSiteLocale(id);
          const menu = event.currentTarget.closest("details")!;
          const parent = menu.closest("details.main-menu") ?? menu;
          menu.open = false;
          parent.removeAttribute("open");
          parent.querySelector("summary")?.focus();
        }}>
        <span aria-hidden="true">{state.siteLocale === id ? "✓" : ""}</span>{label}
      </button>)}</div>
  </details>;
  const dialogs = <>
    {historyOpen && <WhatsNew close={() => setHistoryOpen(false)} />}
    {accountView && <AccountDialog start={accountView} close={() => setAccountView(null)} />}
    {exporting && (guide ? <GuideExportDialog guide={guide} issues={issues} explain={errorMessage} backup={<EmbedBackup pictures={false} />} onClose={() => setExporting(false)} />
      : <ExportDialog onClose={() => setExporting(false)} />)}
    {extra === "sponsor" && <SponsorDialog onClose={() => setExtra(null)} />}
    {extra === "feedback" && <FeedbackDialog onClose={() => setExtra(null)} />}
    {posting && <Submit historyOnly={posting === "history"} close={() => {
      setPosting("");
      const url = new URL(location.href);
      url.searchParams.delete("community");
      window.history.replaceState(window.history.state, "", url);
    }} />}
    {communitySource !== null && <CommunityTemplate source={communitySource} close={() => {
      setCommunitySource(null);
      const url = new URL(location.href);
      url.searchParams.delete("template");
      window.history.replaceState(window.history.state, "", url);
    }}/>}
    {creating && <Modal tour="project-form" title={uiText("ui.newProject")} onClose={() => setCreating(false)} onSubmit={() => {
      if (communityTab) return;
      setCreating(false);
      if (demoFrame) newPracticeProject(newName.trim());
      else void state.createProject(newName.trim() || undefined, template, sourceLocale);
    }} footer={!communityTab && <button data-tour="create-submit" className="modal-action" disabled={demoFrame && !newName.trim()}>{uiText("ui.new")}</button>}>
      {!demoFrame && <div className="co-bar">
        <button type="button" aria-pressed={!communityTab} onClick={() => setCommunityTab(false)}>{uiText("ui.projectTemplate")}</button>
        <button type="button" aria-pressed={communityTab} onClick={() => setCommunityTab(true)}>{communityText("templates")}</button>
      </div>}
      {communityTab ? <Catalog choose={item => { setCreating(false); setCommunitySource(item); }} /> : <>
        <label className="field">{uiText("ui.projectName")}<input data-tour="create-name" value={newName} onChange={event => setNewName(event.target.value)} /></label>
        <label className="field">{uiText("ui.projectTemplate")}<MiddleSelect disabled={demoFrame} value={template} onChange={event => setTemplate(event.target.value as typeof template)}>
          <option value="blank">{uiText("ui.blank")}</option><option value="sample">{uiText("ui.sampleTemplate")}</option>
          <option value="guide">{uiText("ui.guide")}</option><option value="guideSample">{uiText("ui.guide.sample")}</option>
        </MiddleSelect></label>
        {!demoFrame && template !== "sample" && template !== "guideSample" && <label className="field">{dictionaryText("csv.sourceLocale")}
          <MiddleSelect value={sourceLocale} onChange={event => {
            if (isProjectLocale(event.target.value)) setSourceLocale(event.target.value);
          }}>{siteLanguages.map(({ id, label, notice }) => <option key={id} value={id}>
            {label}{notice && " · " + uiText(notice)}
          </option>)}</MiddleSelect>
        </label>}
        {template === "sample" && <a className="ghost" href={publicUrl("downloads/tzgq-tree-preview.mcaddon")} download>{uiText("ui.downloadOriginalTestPack")}</a>}
      </>}
    </Modal>}
    {codes && <ColorCodes onClose={() => setCodes(false)} />}
    {shortcuts && <Modal title={uiText("ui.keyboardShortcuts")} onClose={() => setShortcuts(false)} onSubmit={() => setShortcuts(false)} footer={<button className="modal-action">{uiText("ui.close")}</button>}>
      <dl className="shortcut-list">
        {([["ui.undo", shortcut("Z")], ["ui.redo", shortcut("Shift Z")], ["ui.exportJSONBackup", shortcut("S")], ["ui.restoreBackup", shortcut("O")], ["ui.copyNode", shortcut("C")],
          ["ui.pasteNodesWithInternalDependencies", shortcut("V")], ["ui.pasteNodesWithoutDependencies", shortcut("Shift V")], ["ui.delete", "Delete"], ["ui.addSuccessor", "Tab"], ["ui.findQuests", shortcut("F")], ["ui.temporarilyShowQuestAndConnectionIDs", "Ctrl + Shift"]] as const)
          .map(([label, key]) => <div key={key}><dt>{uiText(label)}</dt><dd><kbd>{key}</kbd></dd></div>)}
      </dl>
    </Modal>}
  </>;
  // Phones and portrait tablets: everything on one row (spec mobile §4.3).
  if (phone || layout !== "wide") return (
    <header data-tour="topbar" ref={header} className="topbar topbar-compact">
      {mainMenu()}
      <ToolIcon label={uiText("ui.undo")} icon="undo" onClick={state.undo} />
      <ToolIcon label={uiText("ui.redo")} icon="redo" onClick={state.redo} />
      {phone === "landscape" && <div className="phone-tools-host" ref={setHost} />}
      <span className="topbar-spacer project-current-name" title={state.name}>{state.name}</span>
      <button className="issue-dot" data-issues={issues.length > 0} data-severity={blocking.length ? "error" : hintsOnly ? "info" : "warning"} onClick={showIssues}
        aria-label={hintsOnly ? uiText("ui.hint") : issues.length ? `${blocking.length ? uiText("ui.nToReview").replace("{n}", String(blocking.length)) : ""} ${warningCount ? uiText("ui.nWarnings").replace("{n}", String(warningCount)) : ""}`.trim() : uiText("ui.noIssues")}>
        {issues.length ? (blocking.length || warningCount || issues.length) : "✓"}
      </button>
      <button data-tour="open-export" className="primary export-icon" disabled={!!blocking.length} aria-label={uiText("ui.exportAddOn")} title={exportLabel} onClick={() => setExporting(true)}>
        {uiText("ui.exportShort")}
      </button>
      {dialogs}
    </header>
  );
  return (
    <header data-tour="topbar" ref={header} className="topbar">
      {mainMenu()}
      <strong className="wordmark"><img src={publicUrl("favicon.svg")} width="22" height="22" alt="" />{uiText("ui.btbQuestEditor")}</strong>
      <ToolIcon label={uiText("ui.undo")} icon="undo" onClick={state.undo} />
      <ToolIcon label={uiText("ui.redo")} icon="redo" onClick={state.redo} />
      <span className="save-status" role="status">{saveText}</span>
      <span className="topbar-spacer project-current-name" title={state.name}>{state.name}</span>
      {!guide && editorLevel}
      <div className="topbar-actions">
        <button data-tour="validation" className="issue-count" data-issues={issues.length > 0} data-severity={blocking.length ? "error" : hintsOnly ? "info" : "warning"} onClick={showIssues}>
          {blocking.length > 0 && uiText("ui.nToReview").replace("{n}", String(blocking.length))}
          {blocking.length > 0 && warningCount > 0 && " · "}
          {warningCount > 0 && uiText("ui.nWarnings").replace("{n}", String(warningCount))}
          {hintsOnly && uiText("ui.hint")}
          {!issues.length && uiText("ui.noIssues")}
        </button>
        <span title={exportLabel}><button data-tour="open-export" className="primary" disabled={!!blocking.length} onClick={() => setExporting(true)}>{uiText("ui.exportAddOn")}</button></span>
        {siteLanguage}
      </div>
      {dialogs}
    </header>
  );
}

const toolPaths = {
  new: "M8 3v10M3 8h10",
  copy: "M6 5h7v8H6zM3 10V2h7",
  delete: "M3 4h10M5 4v9h6V4M6 4V2h4v2",
  undo: "M6 3 2 7l4 4M2 7h7a4 4 0 0 1 4 4v2",
  redo: "m10 3 4 4-4 4m4-4H7a4 4 0 0 0-4 4v2",
};

function ToolIcon({ label, icon, onClick }: { label: string; icon: keyof typeof toolPaths; onClick: () => void }) {
  return <button className="ghost tool-icon" aria-label={label} title={label} onClick={onClick}>
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={toolPaths[icon]} />
    </svg>
  </button>;
}

function Center({ fullHeight, liveOnly, phone, host, bountyOpen, onBounty, issues }: { issues: Issue[]; fullHeight: number; liveOnly: boolean; phone: Phone; host: HTMLDivElement | null; bountyOpen: boolean; onBounty: (open: boolean) => void }) {
  const state = useEditor();
  const previewLocale = state.locale;
  const fallbackSources = useMemo(() => {
    const sources = new Set<string>();
    if (state.display !== "package") return [];
    for (const key of projectKeys(state.config, state.lang)) {
      const { source } = resolveProjectText(state.lang, previewLocale, key);
      if (source && !resolveProjectText(state.lang, "en_US", key).source) sources.add("");
      else if (source && source !== previewLocale) sources.add(projectLabels[source]);
    }
    return [...sources];
  }, [state.display, state.config, state.lang, previewLocale]);
  const [simulation, setSimulation] = useState(DEFAULT_SIMULATION);
  const input = useTouchTools(JSON.stringify([state.campaignId, state.chapterId, state.pageId]));
  const openBoard = useBoard();
  const boardError = bountyOpen && issues.find(issue => issue.severity === "error" && issue.code.startsWith("bounty.") && (!issue.loc?.boardId || issue.loc.boardId === openBoard?.id));
  const touchGraph = (phone || input.touch) && !bountyOpen && state.display === "graph";
  const [zoom, setZoom] = useState<"fit" | "100" | "200">("fit");
  const [reference, setReference] = useState<string | null>(null);
  useEffect(() => () => { if (reference) URL.revokeObjectURL(reference); }, [reference]);
  const [bookFit, setBookFit] = useState(() => localStorage.getItem("tzgq.touchFit") === "book");
  const column = useCanvasLayout(!!phone);
  const [proofPanel, setProofPanel] = useState<HTMLDivElement | null>(null);
  const [proofHost, setProofHost] = useState<HTMLDivElement | null>(null);
  const chapter = state.config.campaigns.find(c => c.id === state.campaignId)?.chapters.find(c => c.id === state.chapterId);
  const page = chapter?.pages.find(p => p.id === state.pageId);
  const comparison = useComparison(state.projectId);
  const overlay = comparison.settings;
  const [proofOpen, setProofOpen] = useState(() => localStorage.getItem("tzgq.proofOpen") === "true");
  const pageView = !bountyOpen && state.display === "graph" && !!page;
  const allowTaskFit = !proofOpen && pageView;
  const taskFit = !!phone && !bookFit && allowTaskFit;
  // The proof simulation can change the inner frame, never the outer canvas.
  const bookFrame = useMemo(() => {
    if (!phone) return;
    const book = projectBook(state.config.campaigns, state.bookTarget, state.skinId);
    return phoneFit(book, state.skinId);
  }, [phone, state.config.campaigns, state.bookTarget, state.skinId]);
  const canvasFrame = pageView && !bookFit ? page : bookFrame;
  const frame = useMemo(() => {
    if (!bookFrame || taskFit) return page;
    if (!proofOpen) return bookFrame;
    const book = projectBook(state.config.campaigns, state.bookTarget, state.skinId);
    const shell = bookFrame;
    const screen = overlay?.enabled ? overlay : simulation.resolution;
    const scale = overlay?.enabled ? overlay.scale : simulation.guiScale;
    const fit = darkSkin(state.skinId) && (state.bookTarget.kind === "phone" || state.bookTarget.kind === "full") ? shell : bookFitSize(book);
    const gui = computeGuiLayout(screen, scale, fit);
    return { width: Math.max(shell.width, gui.screen.width), height: Math.max(shell.height, gui.screen.height) };
  }, [bookFrame, page, taskFit, state.config.campaigns, state.bookTarget, state.skinId, proofOpen, overlay, simulation]);
  // The journal book opens over any page, so its canvas is never shorter than the book needs.
  const phoneRatio = canvasFrame && Math.max(canvasFrame.height / canvasFrame.width,
    state.skinId === "journal" ? JOURNAL_FRAME.height / JOURNAL_FRAME.width : 0);
  // Uses the height without the soft keyboard (dvh follows the keyboard), so typing never shrinks the canvas.
  const phoneCanvas = (ratio: number) => `min(${100 * ratio}vw, ${Math.round(0.55 * fullHeight)}px)`;
  const phoneHeight = phone === "portrait" && phoneRatio ? phoneCanvas(phoneRatio) : undefined;
  const [skippedPages, setSkippedPages] = useState<string[]>([]);
  const [resetSimulation, setResetSimulation] = useState(0);
  const simulationMenu = !bountyOpen && state.display === "package" && <div className="canvas-secondary">
    <label><span>{uiText("ui.simulateProgress")}</span> <MiddleSelect value={state.preview} aria-label={uiText("ui.simulateProgress")}
      onChange={event => state.setPreview(event.target.value as typeof state.preview)}>
      {PREVIEW.map(({ id, label }) => <option key={id} value={id}>{uiText(label)}</option>)}
    </MiddleSelect></label>
    <button type="button" aria-label={uiText("ui.resetSimulation")} title={uiText("ui.resetSimulation")}
      onClick={() => setResetSimulation(value => value + 1)}>
      {phone ? "↺" : uiText("ui.resetSimulation")}
    </button>
  </div>;
  const fallbackLabels = fallbackSources.map(language => <small key={language} data-project-fallback>
    {language ? dictionaryText("project.fallback", { language }) : dictionaryText("project.missingBase")}
  </small>);
  const tools = <div className="canvas-tools">
        <div className="segments" role="group" aria-label={uiText("ui.view")}>
          <button data-tour="edit-toggle" aria-pressed={state.display === "graph"} onClick={() => state.setDisplay("graph")}>{uiText("ui.edit")}</button>
          <button data-tour="player-toggle" aria-pressed={state.display === "package"} onClick={() => state.setDisplay("package")}>{uiText("ui.playerView")}</button>
        </div>
        {!phone && !bountyOpen && chapter && <label className="page-choice">{uiText("ui.page")}
          <MiddleSelect aria-label={uiText("ui.page")} value={state.pageId}
            onChange={event => state.openPage(state.campaignId, chapter.id, event.target.value)}>
            {chapter.pages.filter(p => state.display === "graph" || !skippedPages.includes(p.id)).map(p => <option key={p.id} value={p.id}>{pageName(state.lang, state.locale, p)}</option>)}
          </MiddleSelect>
        </label>}
        {(!bountyOpen || state.config.bounties) && <MiddleSelect className="canvas-zoom" aria-label={uiText("ui.zoom")} value={phone && !taskFit && zoom === "fit" ? "book" : zoom} onChange={event => {
          state.resetView();
          const value = event.target.value;
          if (phone && (value === "book" || value === "fit")) {
            setBookFit(value === "book");
            localStorage.setItem("tzgq.touchFit", value === "book" ? "book" : "page");
          }
          setZoom(value === "book" ? "fit" : value as typeof zoom);
        }}>
          {(!phone || allowTaskFit) && <option value="fit">{uiText(phone ? "ui.fitTasks" : "ui.fit")}</option>}
          {phone && <option value="book">{uiText("ui.fitBook")}</option>}
          <option value="100">100%</option><option value="200">200%</option>
        </MiddleSelect>}
        {touchGraph && <button className="touch-multi" aria-label={uiText("ui.multipleSelection")} aria-pressed={input.multi} onClick={() => input.setMulti(!input.multi)}>
          {phone === "portrait" ? <svg width="16" height="16" viewBox="0 0 20 20" stroke="currentColor" fill="none" strokeWidth="1.6" aria-hidden="true">
            <rect x="6" y="6" width="12" height="12" rx="2" /><path d="M3 14H2V2h12v1M8 12l3 3 5-6" />
          </svg> : uiText("ui.multipleSelection")}
        </button>}
        <label className="preview-locale"><span>{uiText("ui.previewLanguage")}</span><MiddleSelect data-tour="preview-language" className="locale-picker" aria-label={uiText("ui.previewLanguage")} title={uiText("ui.previewLanguage")} value={previewLocale} onChange={({ target: { value } }) => {
          if (isProjectLocale(value)) state.setLocale(value);
        }}>
          {registered.filter(row => row.published || Object.hasOwn(state.lang, row.id)).map(row =>
            <option key={row.id} value={row.id}>{phone === "portrait" ? row.id.split("_")[0].toUpperCase() :
              projectLabels[row.id] + (row.notice ? " · " + uiText(row.notice) : "")}</option>)}
        </MiddleSelect></label>
        {phone !== "portrait" && fallbackLabels}
        {simulationMenu}
        <div className={phone ? "phone-proof-host" : "desktop-proof-host"} ref={setProofHost} />
      </div>;
  return (
    <main ref={column} className="canvas-col" style={{ "--phone-canvas-height": phoneHeight,
      "--phone-journal-height": phoneHeight && phoneCanvas(JOURNAL_FRAME.height / JOURNAL_FRAME.width) } as React.CSSProperties} onContextMenu={event => {
      if (input.touch && !(event.target as Element).closest("input, textarea, [contenteditable], .detail-inline")) {
        event.preventDefault();
      }
    }}>
      {phone === "landscape" && host ? createPortal(tools, host) : tools}
      {!phone && <div ref={setProofPanel} className="proof-panel" />}
      {phone === "portrait" && fallbackLabels}
      {state.placementMessage && <p role="status" className="editor-status">{uiText(state.placementMessage)}</p>}
      {boardError && <p role="alert" className="editor-status">{boardError.message}</p>}
      <div className="canvas-content" style={phoneHeight ? { height: phoneHeight, flex: "none" } : undefined}>
        {bountyOpen && !state.config.bounties ? <p className="preview-message">{uiText("ui.enableTheBountyBoardInProperties")}</p> :
          !bountyOpen && state.display === "list" ? <ListPreview /> : <TouchGraph.Provider
            value={{ touch: input.touch, multi: input.multi, taskFit, frame: phone ? frame : undefined, fit: zoom === "fit" && !(phone && proofOpen), detail: false }}>
          <PackagePreview onSkippedPages={setSkippedPages} resetSimulation={resetSimulation} liveOnly={liveOnly} proofOpen={proofOpen} setProofOpen={setProofOpen} comparison={comparison} proofPanel={proofPanel}
          proofHost={proofHost} phone={!!phone} previewLocale={previewLocale} reference={reference} zoom={zoom} bountyOpen={bountyOpen} onBounty={onBounty}
          simulation={simulation} setSimulation={setSimulation} referenceControls={<>
            <label className="ghost reference-picker">{uiText("ui.referenceImage")}<input type="file" accept="image/*" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file?.type.startsWith("image/")) setReference(URL.createObjectURL(file));
              event.target.value = "";
            }} /></label>
            {reference && <button onClick={() => setReference(null)}>{uiText("ui.clearReference")}</button>}
          </>} /></TouchGraph.Provider>}
      </div>
      <div className="canvas-tail" aria-hidden={!phone && state.display === "package"}>
        {phone && <div ref={setProofPanel} className="proof-panel" />}
        {/* Keep the desktop viewport height stable when the edit actions disappear. */}
        {!bountyOpen && (state.display === "graph" || (!phone && state.display === "package")) && <div className="canvas-actionbar quest-actions">
          <SearchButton />
          {phone ? <PhoneNodeActions ids={selectedIds(state.selection)} /> :
            <QuestChainButtons id={state.selection?.kind === "quest" ? state.selection.id : undefined} />}
        </div>}
        {/* The journal bounty board shares the quest book's position, so reserve the same bar for it. */}
        {bountyOpen && !phone && state.config.bounties && state.skinId === "journal" &&
          <div className="canvas-actionbar quest-actions" inert><QuestChainButtons id={undefined} /></div>}
      </div>
    </main>
  );
}

const rowPreference = "tzgq.rowGenerator";

function readRowPreference(): { axis: "x" | "y"; step: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(rowPreference) ?? "null");
    if (saved && (saved.axis === "x" || saved.axis === "y") &&
        Number.isInteger(saved.step) && saved.step >= NODE_SIZE && saved.step <= MAX_ROW_STEP) return saved;
  } catch { /* Preferences are optional. */ }
  return { axis: "x", step: NODE_STEP };
}

function RowGenerator() {
  const [generator, setGenerator] = useState(false);
  const [row, setRow] = useState({ count: 5, ...firstSafeCenter });
  const [settings, setSettings] = useState(readRowPreference);
  const [spacing, setSpacing] = useState(String(settings.step));
  const step = inputInteger(spacing, NODE_SIZE, MAX_ROW_STEP);
  const [error, setError] = useSiteNotice();
  const generateChain = useEditor(state => state.generateChain);
  function remember(next: typeof settings) {
    setSettings(next);
    if (!demoFrame) {
      try { localStorage.setItem(rowPreference, JSON.stringify(next)); } catch { /* Keep in memory. */ }
    }
  }
  return <>
    <button className="ghost" onClick={() => {
      setError(undefined);
      setSpacing(String(settings.step));
      setGenerator(true);
    }}>{uiText("ui.generateRow")}</button>
    {generator && <Modal title={uiText("ui.generateRow")} onClose={() => setGenerator(false)} onSubmit={() => {
      if (step === undefined) return;
      if (generateChain(row.count, settings.axis, undefined, row, step)) setGenerator(false);
      else setError({ key: "ui.theRowDoesNotFitHereChangeThe" });
    }} footer={<button className="modal-action">{uiText("ui.generate")}</button>}>
      <label className="field">{uiText("ui.count")}
        <input type="number" required min={1} max={100} value={row.count}
          onChange={event => setRow({ ...row, count: event.target.valueAsNumber })} />
      </label>
      <label className="field">{uiText("ui.direction")}
        <MiddleSelect value={settings.axis} onChange={event => remember({ ...settings, axis: event.target.value === "y" ? "y" : "x" })}>
          <option value="x">{uiText("ui.row.horizontal")}</option>
          <option value="y">{uiText("ui.row.vertical")}</option>
        </MiddleSelect>
      </label>
      <label className="field">{uiText("ui.row.spacing")}
        <input type="number" required min={NODE_SIZE} max={MAX_ROW_STEP} step={1} value={spacing}
          aria-invalid={step === undefined} aria-label={uiText("ui.row.spacing")} onChange={event => {
            const value = event.target.value;
            setSpacing(value);
            const valid = inputInteger(value, NODE_SIZE, MAX_ROW_STEP);
            if (valid !== undefined) remember({ ...settings, step: valid });
          }} />
        <small className="field-hint">{uiText("ui.row.help")}</small>
        {step === undefined && <small role="alert">{dictionaryText("ui.integerBounds", { min: NODE_SIZE, max: MAX_ROW_STEP })}</small>}
      </label>
      {([["x", uiText("ui.startX")], ["y", uiText("ui.startY")]] as const).map(([key, label]) => <label key={key} className="field">{label}
        <input type="number" required min={0} max={4096} value={row[key]}
          onChange={event => setRow({ ...row, [key]: event.target.valueAsNumber })} />
      </label>)}
      {error && step !== undefined && <p role="alert">{error}</p>}
    </Modal>}
  </>;
}

function ListPreview() {
  const locale = useEditor((state) => state.locale);
  const lang = useEditor((state) => state.lang);
  const config = useEditor((state) => state.config);
  const campaignId = useEditor((state) => state.campaignId);
  const preview = useEditor((state) => state.preview);
  const openPage = useEditor((state) => state.openPage);
  const select = useEditor((state) => state.select);
  const campaign = config.campaigns.find((entry) => entry.id === campaignId);
  if (!campaign) return null;
  return (
    <div className="h-full overflow-auto p-4">
      {[...campaign.chapters].sort((a, b) => a.order - b.order).map((chapter) => (
        <section key={chapter.id} className="mb-4">
          <h3 className="mb-2 text-[var(--text)]">{localized(lang, locale, chapter.titleKey)}</h3>
          {chapter.pages.map((page) => (
            <div key={page.id} className="mb-2 rounded border border-stone-700">
              <button className="w-full px-3 py-1 text-left text-[var(--muted)]" onClick={() => openPage(campaign.id, chapter.id, page.id)}>{uiText("ui.pages")} <MiddleText>{pageName(lang, locale, page)}</MiddleText></button>
              {pageNodes(campaign, chapter.id, page.id).map((quest) => (
                <button key={quest.id} className="flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-[var(--panel-2)]" onClick={() => { openPage(campaign.id, chapter.id, page.id); select({ kind: "quest", id: quest.id }); }}>
                  <span className="w-12 text-xs text-[var(--muted)]">{nodeVisual(preview, quest.deps)}</span>
                  <span>{localized(lang, locale, quest.titleKey)}<small className="block text-[var(--muted)]">{localized(lang, locale, quest.descriptionKey)}</small></span>
                </button>
              ))}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function currentPackName(state: ReturnType<typeof useEditor.getState>) {
  return resolveProjectText(state.lang, state.locale, "pack.name").value.trim() || state.identity?.name.trim() || state.name.trim() || "BTB Quests";
}

function ProjectTitle({ title }: { title: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const hint = useTextHint(ref);
  return <span ref={ref} title={title}>{title}{hint}</span>;
}

function PackTitle() {
  const state = useEditor();
  const title = currentPackName(state);
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) return <strong data-tour="project-name" tabIndex={0} role="button" title={title} aria-description={uiText("ui.doubleClickToEditThePackName")}
    onDoubleClick={() => setDraft(title)}
    onKeyDown={event => {
      if (event.key === "Enter" || event.key === "F2" || event.key === " ") {
        event.preventDefault();
        setDraft(title);
      }
    }}><ProjectTitle title={title} /></strong>;
  return <input data-tour="name-input" autoFocus className="tree-rename" aria-label={uiText("ui.packName")} value={draft}
    onFocus={event => event.target.select()} onChange={event => setDraft(event.target.value)}
    onKeyDown={event => {
      event.stopPropagation();
      if (event.nativeEvent.isComposing) return;
      if (event.key === "Enter") event.currentTarget.blur();
      if (event.key === "Escape") setDraft(null);
    }}
    onBlur={() => {
      setDraft(null);
      const value = draft.trim();
      if (!value || value === title) return;
      // Preserve legacy pack names on first rename without copying fallback translations.
      const lang = { ...state.lang };
      for (const other of baseLocales) {
        if (other !== state.locale && !lang[other]?.["pack.name"]?.trim()) {
          lang[other] = { ...lang[other], "pack.name": state.identity?.name.trim() || state.name.trim() || "BTB Quests" };
        }
      }
      state.setLang(state.locale, "pack.name", value, { config: state.config, lang });
    }} />;
}

function Tree({ issues, onNavigate, bountyOpen, onBounty }: {
  issues: Issue[]; onNavigate: (inspect: boolean) => void; bountyOpen: boolean; onBounty: (properties?: boolean) => void;
}) {
  const state = useEditor();
  const release = useReleaseArt();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [iconPicker, setIconPicker] = useState<{ value: string; choose: (id: string) => void }>();
  const press = useMenuLongPress();
  const [insertion, setInsertion] = useState<{ key: string; position: TreePosition }>();
  const dragged = useRef<TreeItem | null>(null);
  const [foldedGroups, setFoldedGroups] = useState<Record<string, boolean>>({});
  const aside = useRef<HTMLElement>(null);
  // Follow navigation from the canvas: unfold the current chapter's group, then bring its entry into view.
  useEffect(() => {
    const campaign = state.config.campaigns.find(entry => entry.id === state.campaignId);
    const group = campaign?.chapters.find(entry => entry.id === state.chapterId)?.group;
    if (group) setFoldedGroups(current => {
      const key = `group/${state.campaignId}/${group}`;
      return current[key] ? { ...current, [key]: false } : current;
    });
    const frame = requestAnimationFrame(() => {
      const root = aside.current;
      const active = root?.querySelector(".tree-entry.active");
      if (!root || !active || !root.clientHeight) return;
      const box = root.getBoundingClientRect();
      const row = active.getBoundingClientRect();
      if (row.top < box.top) root.scrollTop += row.top - box.top;
      else if (row.bottom > box.bottom) root.scrollTop += row.bottom - box.bottom;
    });
    return () => cancelAnimationFrame(frame);
  }, [state.campaignId, state.chapterId, state.pageId]);
  const boards = state.config.bounties ?? [];
  const openBoard = useBoard();
  const boardProblems = issues.filter(issue => issue.code.startsWith("bounty."));
  /** One entry per board. Before the first board exists, the entry is a built-in action, not a project reference. */
  const boardEntry = (board?: BountyBoard, index = 0) => {
    const key = board?.titleKey ?? defaultBoardTitleKey;
    const title = (board ? resolveProjectText(state.lang, state.locale, key).value : state.lang[state.locale]?.[key]) || uiText("ui.bountyBoard", state.locale);
    const id = "bounty/" + (board?.id ?? "");
    if (renaming === id) return renameInput(title, value => state.setLang(state.locale, key, value));
    const active = bountyOpen && board === openBoard;
    // Without a board the properties have the button that makes one.
    const open = () => { selectBounty(undefined, board?.id); onBounty(!board); };
    const rename = () => { setName(title); setRenaming(id); };
    const menu = (x: number, y: number) => board && openContextMenu(x, y, [
      { label: uiText("ui.moveUp"), disabled: !index, run: () => moveBoard(board.id, -1) },
      { label: uiText("ui.moveDown"), disabled: index === boards.length - 1, run: () => moveBoard(board.id, 1) },
      { label: uiText("ui.rename"), run: rename },
      { label: uiText("ui.delete"), run: () => removeBoard(board) },
    ]);
    return <button key={id} data-tour={index ? undefined : "bounty"} data-board={board?.id} type="button" className={`tree-entry ${active ? "active" : ""}`} aria-current={active}
      onClick={() => { if (!press.suppressClick()) open(); }} onDoubleClick={rename}
      onContextMenu={event => { if (board) { event.preventDefault(); menu(event.clientX, event.clientY); } }}
      onPointerDown={event => press.begin(event, menu)} onPointerMove={press.move} onPointerUp={press.clear} onPointerCancel={press.clear}>
      <span>{title}</span><IssueBadge issues={boardProblems.filter(issue => !issue.loc?.boardId ? !index : issue.loc.boardId === board?.id)} count />
    </button>;
  };
  const renameInput = (original: string, rename: (title: string) => void) =>
    <input className="tree-rename" aria-label={uiText("ui.rename")} autoFocus value={name} onChange={event => setName(event.target.value)}
      onBlur={() => { if (name.trim() && name.trim() !== original) rename(name.trim()); setRenaming(null); }}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setRenaming(null);
      }} />;
  function dragProps(target: TreeItem) {
    const key = [target.kind, target.parent, target.id].join("/");
    function position(event: React.DragEvent<HTMLButtonElement>): TreePosition {
      if (dragged.current?.kind !== target.kind) return "inside";
      const rect = event.currentTarget.getBoundingClientRect();
      return event.clientY < rect.top + rect.height / 2 ? "before" : "after";
    }
    const clear = () => { dragged.current = null; setInsertion(undefined); };
    return {
      draggable: true,
      "data-insertion": insertion?.key === key ? insertion.position : undefined,
      onDragStart(event: React.DragEvent<HTMLButtonElement>) {
        press.clear();
        dragged.current = target;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", target.id);
      },
      onDragEnd: clear,
      onDragOver(event: React.DragEvent<HTMLButtonElement>) {
        if (!dragged.current || !acceptsDrop(dragged.current, target)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        const side = position(event);
        if (insertion?.key !== key || insertion.position !== side) setInsertion({ key, position: side });
      },
      onDragLeave(event: React.DragEvent<HTMLButtonElement>) {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setInsertion(current => current?.key === key ? undefined : current);
      },
      onDrop(event: React.DragEvent<HTMLButtonElement>) {
        event.preventDefault();
        const source = dragged.current;
        if (!source || !acceptsDrop(source, target)) return;
        const side = position(event);
        clear();
        if (!state.dropTree(source, target, side)) {
          window.alert(uiText("ui.cannotMoveCheckDependenciesDuplicateIDsAndPublished"));
        } else if (target.kind === "group" && side === "inside") {
          setFoldedGroups(current => ({ ...current, [key]: false }));
        }
      },
    };
  }
  const entry = (kind: "campaign" | "chapter" | "page", parent: string, id: string, caption: string,
    activate: () => void, rename: (value: string) => void, active: boolean, icon?: string | null, count?: number, problems: Issue[] = []) => {
    const key = `${kind}/${parent}/${id}`;
    if (key === renaming) return renameInput(caption, rename);
    const context = (x: number, y: number) => {
      if (kind === "campaign") return;
      const campaign = state.config.campaigns.find(entry => entry.id === parent.split("/")[0])!;
      const chapter = campaign.chapters.find(entry => entry.id === (kind === "page" ? parent.split("/")[1] : id))!;
      const siblings = kind === "chapter" ? [...campaign.chapters].sort((a, b) => a.order - b.order) : chapter.pages;
      const index = siblings.findIndex(entry => entry.id === id);
      openContextMenu(x, y, [
        { label: uiText("ui.moveUp"), disabled: index === 0, run: () => { activate(); state.reorder(kind, id, siblings[index - 1].id); } },
        { label: uiText("ui.moveDown"), disabled: index === siblings.length - 1, run: () => { activate(); state.reorder(kind, id, siblings[index + 1].id); } },
        { label: uiText("ui.rename"), run: () => { activate(); setName(caption); setRenaming(key); } },
        ...(kind === "chapter" ? [{ label: uiText("ui.setIcon"), run: () => {
          activate();
          setIconPicker({ value: chapter.icon, choose: selected => state.setChapterIcon(id, selected) });
        } }, chapter.group ? { label: uiText("ui.removeFromGroup"), run: () => { activate(); state.setChapterGroup(id, undefined); } }
          : { label: uiText("ui.moveIntoANewGroup"), run: () => { activate(); newGroup(id); } },
          adminCommandMenu("chapter", id, campaign.id)] : []),
        { label: uiText("ui.delete"), disabled: siblings.length < 2, run: () => {
          const message = uiText("ui.deleteThisEntryAndItsQuests") + (state.progressModeLocked || state.frozenQuestIds.length
            ? "\n\n" + uiText("ui.progressForTheseQuestsWillBeLostIn") : "");
          if (window.confirm(message)) { activate(); state.deleteTreeEntry(kind); }
        } },
      ]);
    };
    return <button data-tour={kind === "page" && !active ? "other-page" : undefined} aria-label={caption} {...dragProps({ kind, parent, id })}
      className={`tree-entry ${active && !bountyOpen ? "active" : ""}`} title={caption}
      onContextMenu={event => { if (kind !== "campaign") { event.preventDefault(); context(event.clientX, event.clientY); } }}
      onPointerDown={event => press.begin(event, context)} onPointerMove={press.move} onPointerUp={press.clear} onPointerCancel={press.clear}
      onClick={(event) => { if (!press.suppressClick()) { activate(); if (event.detail <= 1) onNavigate(true); } }}
      onDoubleClick={() => { setName(caption); setRenaming(key); }}
    >{icon && <img draggable={false} className="tree-icon editor-icon" src={icon} alt="" />}<MiddleText>{caption}</MiddleText>{count !== undefined && <small title={uiText("ui.questCount")}>{count}</small>}<IssueBadge issues={problems} count /></button>;
  };
  const newGroup = (chapterId?: string) => {
    const title = defaultText("group", state.locale);
    const id = state.addChapterGroup(title, chapterId);
    if (!id) return;
    setName(title);
    setRenaming(`group/${state.campaignId}/${id}`);
  };
  /** Sidebar group header in the tree: folds only here; its menu edits the group (chapter-sidebar.md §4). */
  const groupEntry = (campaign: Campaign, group: ChapterGroup) => {
    const key = `group/${campaign.id}/${group.id}`;
    const caption = localized(state.lang, state.locale, group.titleKey);
    if (key === renaming) return renameInput(caption, title => state.setLang(state.locale, group.titleKey, title));
    const groups = campaign.chapterGroups ?? [];
    const index = groups.findIndex(entry => entry.id === group.id);
    const enter = () => { if (state.campaignId !== campaign.id) { const first = [...campaign.chapters].sort((a, b) => a.order - b.order)[0]; state.openPage(campaign.id, first.id, first.pages[0].id); } };
    const menu = (x: number, y: number) => openContextMenu(x, y, [
      { label: uiText("ui.rename"), run: () => { enter(); setName(localized(state.lang, state.locale, group.titleKey)); setRenaming(key); } },
      { label: uiText(group.collapsed ? "ui.expandByDefault" : "ui.collapseByDefault"), run: () => { enter(); state.updateChapterGroup(group.id, { collapsed: !group.collapsed }); } },
      { label: uiText("ui.moveUp"), disabled: index === 0, run: () => { enter(); state.moveChapterGroup(group.id, -1); } },
      { label: uiText("ui.moveDown"), disabled: index === groups.length - 1, run: () => { enter(); state.moveChapterGroup(group.id, 1); } },
      { label: uiText("ui.deleteGroup"), run: () => { enter(); state.deleteChapterGroup(group.id); } },
    ]);
    const folded = foldedGroups[key] === true;
    return <button className="tree-entry tree-group" aria-expanded={!folded} aria-label={caption} title={caption}
      {...dragProps({ kind: "group", parent: campaign.id, id: group.id })}
      onDoubleClick={() => { setName(caption); setRenaming(key); }}
      onClick={() => { if (!press.suppressClick()) setFoldedGroups(current => ({ ...current, [key]: !folded })); }}
      onContextMenu={event => { event.preventDefault(); menu(event.clientX, event.clientY); }}
      onPointerDown={event => press.begin(event, menu)} onPointerMove={press.move} onPointerUp={press.clear} onPointerCancel={press.clear}>
      <span className="tree-group-caret" aria-hidden="true">{folded ? "▸" : "▾"}</span>
      <MiddleText>{caption}</MiddleText>
      {group.collapsed && <small title={uiText("ui.collapsedInGameByDefault")}>{uiText("ui.collapsed")}</small>}
    </button>;
  };
  const go = (campaign: string, chapter: string, page: string, kind: "campaign" | "chapter" | "page") => {
    state.openPage(campaign, chapter, page);
    state.select({ kind });
  };
  const chapters = state.config.campaigns.flatMap(campaign => campaign.chapters);
  const quests = state.config.campaigns.flatMap(campaign => campaign.quests);
  const current = pageNodes(state.config.campaigns.find(campaign => campaign.id === state.campaignId), state.chapterId, state.pageId);
  return <aside ref={aside} data-tour="tree" className="pack-col editor-tree">
    {iconPicker && <IconGrid value={iconPicker.value} close={() => setIconPicker(undefined)} choose={icon => {
      iconPicker.choose(icon);
      setIconPicker(undefined);
    }} />}
    <div className="project-card" data-issues={issues.some(issue => issue.severity !== "info")}>
      <PackTitle key={state.projectId + state.locale} />
      <small>{chapters.length} {uiText("ui.chapters2")} · {chapters.flatMap(chapter => chapter.pages).length} {uiText("ui.pages")} · {quests.length} {uiText("ui.quests")}</small>
    </div>
    <div className="tree-tools">
      <button className="ghost" onClick={() => { state.addChapter(); state.select({ kind: "chapter" }); }}>+ {uiText("ui.newChapter")}</button>
      <button className="ghost" onClick={() => { state.addPage(); state.select({ kind: "page" }); }}>+ {uiText("ui.newPage")}</button>
      <button className="ghost" onClick={() => newGroup(state.chapterId)} title={uiText("ui.createAGroupAndMoveTheCurrentChapter")}>+ {uiText("ui.newGroup")}</button>
      {state.display === "graph" && <RowGenerator />}
    </div>
    {state.config.campaigns.map((campaign) => {
      const chapters = [...campaign.chapters].sort((a, b) => a.order - b.order);
      const first = chapters[0];
      return <div key={campaign.id} className="tree-campaign">
        {entry("campaign", "", campaign.id, localized(state.lang, state.locale, campaign.titleKey),
          () => go(campaign.id, first.id, first.pages[0].id, "campaign"), (title) => state.setLang(state.locale, campaign.titleKey, title),
          state.campaignId === campaign.id && state.selection?.kind === "campaign", undefined, undefined, [])}
        <div className="tree-children">
          {sidebarTree(chapters, campaign.chapterGroups).map(part => part.group
            ? <div key={`group/${part.group.id}`} className="tree-group-block">
              {groupEntry(campaign, part.group)}
              {!foldedGroups[`group/${campaign.id}/${part.group.id}`] && <div className="tree-children">{part.chapters.map(chapterNode)}</div>}
            </div>
            : part.chapters.map(chapterNode))}
        </div>
      </div>;
      function chapterNode(chapter: Chapter) {
        return <div key={chapter.id}>
            {entry("chapter", campaign.id, chapter.id, localized(state.lang, state.locale, chapter.titleKey),
              () => go(campaign.id, chapter.id, chapter.pages[0].id, "chapter"), (title) => state.setLang(state.locale, chapter.titleKey, title),
              state.campaignId === campaign.id && state.chapterId === chapter.id && state.selection?.kind === "chapter",
              editorArtwork(chapter.icon, state.iconUrls, release, state.uploadedIconIds), campaign.quests.filter(q => q.chapterId === chapter.id).length, issues.filter(({ loc }) => loc?.campaignId === campaign.id && loc.chapterId === chapter.id))}
            <div className="tree-children">{chapter.pages.map((page) => <div key={page.id}>
              {entry("page", `${campaign.id}/${chapter.id}`, page.id, pageName(state.lang, state.locale, page),
                () => go(campaign.id, chapter.id, page.id, "page"), title => state.setPageTitle(campaign.id, chapter.id, page.id, title),
                state.campaignId === campaign.id && state.chapterId === chapter.id && state.pageId === page.id,
                undefined,
                pageNodes(campaign, chapter.id, page.id).length,
                issues.filter(({ loc }) => loc?.campaignId === campaign.id && loc.chapterId === chapter.id && loc.pageId === page.id))}
            </div>)}</div>
          </div>;
      }
    })}
    {boards.length ? boards.map(boardEntry) : boardEntry()}
    {boards.length > 0 && <button type="button" className="tree-entry bounty-add" data-board-add="" disabled={boards.length >= BOARD_LIMIT || bountiesFull(state.config)}
      onClick={() => { addBoard(); onBounty(true); }}><span>+ {uiText("ui.bountyBoard")}</span></button>}
    {bountyOpen && state.config.bounties ? <BountyTree issues={issues} onOpen={onBounty} /> : <section className="current-tasks">
      <h3>{uiText("ui.questsOnThisPage")}</h3>
      {current.length ? current.map(quest => <button className="tree-btn" key={quest.id}
        aria-current={state.selection?.kind === "quest" && state.selection.id === quest.id}
        onClick={() => {
          state.setDisplay("graph");
          state.select({ kind: "quest", id: quest.id });
          onNavigate(true);
          requestAnimationFrame(() => document.querySelector(`[data-quest="${CSS.escape(quest.id)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
        }}>{localized(state.lang, state.locale, quest.titleKey)}<IssueBadge issues={issues.filter(({ loc }) => loc?.campaignId === state.campaignId && loc.questId === quest.id)} /></button>) :
        <p>{uiText("ui.addedQuestsWillAppearHere")}</p>}
    </section>}
  </aside>;
}

/** The open bounty board by pool. It takes the place of the page's quest list (journal-layout.md §7.2). */
function BountyTree({ issues, onOpen }: { issues: Issue[]; onOpen: (properties?: boolean) => void }) {
  const tapped = useRef<{ row: string; at: number }>(undefined);
  const { config, lang, locale, setDisplay, skinId } = useEditor();
  const board = useBoard()!;
  const selection = useBountySelection(board);
  const full = bountiesFull(config);
  const list = useRef<HTMLElement>(null);
  const id = selection.kind === "info" ? undefined : selection.id;
  useEffect(() => {
    // The book can open a bounty that is scrolled out of this list.
    const root = list.current?.closest<HTMLElement>(".editor-tree");
    const row = list.current?.querySelector('[aria-current="true"]');
    if (!id || !root?.clientHeight || !row) return;
    const box = root.getBoundingClientRect(), area = row.getBoundingClientRect();
    if (area.top < box.top) root.scrollTop += area.top - box.top;
    else if (area.bottom > box.bottom) root.scrollTop += area.bottom - box.bottom;
  }, [id]);
  /** One press shows the entry on the canvas. A second one edits it: a bounty in its detail, the rest in the properties. */
  const press = (key: string, open: () => void) => {
    const again = tapped.current?.row === key && Date.now() - tapped.current.at < 400;
    tapped.current = again ? undefined : { row: key, at: Date.now() };
    open();
    // The journal's bounties are edited in the book and the properties, so both show.
    const offer = skinId !== "journal" && key.startsWith("bounty/") && key.slice("bounty/".length);
    onOpen(again && !offer);
    if (again && offer) {
      setDisplay("graph");
      // The canvas listens once it shows this board in the edit view.
      requestAnimationFrame(() => requestAnimationFrame(() => window.dispatchEvent(new CustomEvent("tzgq:edit-bounty", { detail: offer }))));
    }
  };
  const row = (current: boolean, caption: React.ReactNode, open: () => void,
    props: React.ComponentPropsWithoutRef<"button"> & { "data-bounty-pool"?: string; "data-bounty"?: string } = {}, extra?: React.ReactNode) =>
    <button type="button" className={"tree-entry" + (current ? " active" : "") + ("disabled" in props ? " bounty-add" : "")} aria-current={current}
      onClick={() => {
        // Something just added is there to be filled in.
        if ("disabled" in props) { open(); return onOpen(true); }
        press("data-bounty" in props ? "bounty/" + props["data-bounty"] : props["data-bounty-pool"] ?? "info", open);
      }} {...props}><span>{caption}</span>{extra}</button>;
  return <section className="current-tasks bounty-tree" ref={list}>
    <h3>{uiText("ui.bounty.tree")}</h3>
    <div className="tree-children">
      <div>{row(selection.kind === "info", uiText("ui.journal.board_info"), () => selectBounty())}</div>
      {board.pools.map(pool => <div key={pool.id}>
        {row(selection.kind === "pool" && id === pool.id, <strong>{poolName(board, pool)}</strong>, () => selectBounty({ kind: "pool", id: pool.id }),
          { "data-bounty-pool": pool.id, title: pool.id }, <small>{pool.bounties.length}</small>)}
        <div className="tree-children">
          {pool.bounties.map(offer => <div key={offer.id}>
            {row(selection.kind === "bounty" && id === offer.id, localized(lang, locale, offer.titleKey), () => selectBounty({ kind: "bounty", id: offer.id }),
              { "data-bounty": offer.id }, <IssueBadge issues={issues.filter(issue => issue.code.startsWith("bounty.") && issue.loc?.questId === offer.id)} />)}
          </div>)}
          <div>{row(false, "+ " + uiText("ui.bounty"), () => addBounty(pool.id), { disabled: full || pool.bounties.length >= POOL_LIMIT })}</div>
        </div>
      </div>)}
      <div>{row(false, "+ " + uiText("ui.bounty.newPool"), addPool, { disabled: full })}</div>
    </div>
  </section>;
}

/** Chapters in sidebar order: ungrouped first, then each group with its chapters (chapter-sidebar.md §2). */
function sidebarTree(chapters: Chapter[], groups: readonly ChapterGroup[] = []): { group?: ChapterGroup; chapters: Chapter[] }[] {
  const known = new Set(groups.map(group => group.id));
  return [
    { chapters: chapters.filter(chapter => !chapter.group || !known.has(chapter.group)) },
    ...groups.map(group => ({ group, chapters: chapters.filter(chapter => chapter.group === group.id) })),
  ];
}

function IssueBadge({ issues, count = false }: { issues: Issue[]; count?: boolean }) {
  if (!issues.length) return null;
  const errors = issues.filter(issue => issue.severity === "error").length;
  const warnings = issues.filter(issue => issue.severity === "warning").length;
  if (!errors && !warnings) return null;
  const label = uiText("ui.errorsErrorsWarningsWarnings").replace("{errors}", String(errors)).replace("{warnings}", String(warnings));
  return <span className="outline-issues" title={label} aria-label={label}>
    {errors > 0 && <i className="tree-warning" data-severity="error" />}
    {warnings > 0 && <i className="tree-warning" data-severity="warning" />}
    {count && <small>{errors + warnings}</small>}
  </span>;
}

function GuideAside({ guide, tab, setTab, issues, onIssue }: { guide: Guide; tab: DetailsTab; setTab: (tab: DetailsTab) => void; issues: Issue[]; onIssue: (issue: Issue) => void }) {
  const errors = issues.filter(issue => issue.severity === "error").length;
  const shown = tab === "skin" ? "quest" : tab;
  return <aside className="prop-col">
    <div className="prop-tabs">{([["quest", "ui.properties"], ["issues", "ui.validation"], ["lang", "ui.language"]] as const).map(([key, label]) =>
      <button key={key} className={shown === key ? "on" : ""} onClick={() => setTab(key)}><MiddleText>{uiText(label)}</MiddleText>{key === "issues" && errors ? ` (${errors})` : ""}</button>)}</div>
    <div className="prop" data-tab={shown}>
      {shown === "quest" && <GuideSettings guide={guide} />}
      {shown === "issues" && <Issues issues={issues} onIssue={onIssue} />}
      {shown === "lang" && <LangEditor />}
    </div>
  </aside>;
}

function Aside({ phone, bountyOpen, tab, setTab, advanced, issues, onIssue }: { phone: boolean; bountyOpen: boolean; onIssue: (issue: Issue) => void; tab: DetailsTab; setTab: (tab: DetailsTab) => void; advanced: boolean; issues: Issue[] }) {
  const prop = useRef<HTMLDivElement>(null);
  const projectId = useEditor(state => state.projectId);
  useEffect(() => { prop.current?.scrollTo({ top: 0 }); }, [bountyOpen]);
  const selectedQuest = useEditor((state) => state.selection?.kind === "quest" ? state.selection.id : null);
  useEffect(() => {
    if (tab === "quest" && selectedQuest && currentLayout() !== "wide") {
      prop.current?.scrollTo({ top: 0 });
    }
  }, [tab, selectedQuest]);
  const errors = issues.filter((issue) => issue.severity === "error").length;
  return (
    <aside className="prop-col">
      <div className="prop-tabs">
        <button className={tab === "quest" ? "on" : ""} onClick={() => setTab("quest")}><MiddleText>{uiText("ui.properties")}</MiddleText></button>
        <button className={tab === "issues" ? "on" : ""} onClick={() => setTab("issues")}><MiddleText>{uiText("ui.validation")}</MiddleText> {errors ? `(${errors})` : ""}</button>
        <button className={tab === "lang" ? "on" : ""} onClick={() => setTab("lang")}><MiddleText>{uiText("ui.language")}</MiddleText></button>
        <button data-tour="tab-skin" className={tab === "skin" ? "on" : ""} onClick={() => setTab("skin")}><MiddleText>{uiText("ui.appearance")}</MiddleText></button>
      </div>
      <div className="prop" ref={prop} data-tour="properties" data-tab={tab}>
        {tab === "quest" && (bountyOpen ? <BountyEditor key={projectId} phone={phone} /> : <Inspector phone={phone} advanced={advanced} issues={issues} />)}
        {tab === "issues" && <Issues issues={issues} onIssue={onIssue} />}
        {tab === "lang" && <LangEditor />}
        {tab === "skin" && <SkinPanel />}
        {(tab !== "quest" || bountyOpen || !selectedQuest) && <NextVersion />}
      </div>
    </aside>
  );
}

function NextVersion() {
  return <p className="next-version">{uiText("ui.nextExportVersion")} {uiText("ui.versionDecidedAtExport")}</p>;
}

function useChapterRequirements() {
  const config = useEditor(state => state.config);
  const resources = useEditor(state => state.importedResources);
  return useMemo(() => chapterRequirements(config, resources), [config, resources]);
}

function packNames(packs: Parameters<typeof addonLabels>[0], locale: SiteLocale) {
  return addonLabels(packs).join(message(locale, "validation.separator"));
}

function ChapterPackHint({ campaignId, chapterId }: { campaignId: string; chapterId: string }) {
  const site = useEditor(state => state.siteLocale);
  const requirement = useChapterRequirements()[campaignId]?.[chapterId];
  return requirement?.packs ? <p className="field-hint">
    {message(site, "ui.addons.chapter", { packs: packNames(requirement.packs, site) })}
  </p> : null;
}

function Inspector({ phone, advanced, issues }: { phone: boolean; advanced: boolean; issues: Issue[] }) {
  const state = useEditor();
  const release = useReleaseArt();
  const [unlocking, setUnlocking] = useState(false);
  const [linking, setLinking] = useState(false);
  const [message, setMessage] = useTransientError();
  const campaign = state.config.campaigns.find(({ id }) => id === state.campaignId);
  const chapter = campaign?.chapters.find(({ id }) => id === state.chapterId);
  const page = chapter?.pages.find(({ id }) => id === state.pageId);
  if (!campaign || !chapter || !page) return null;
  const text = (key: string) => localized(state.lang, state.locale, key);
  const selection = state.selection;
  const original = selection?.kind === "quest" ? campaign.quests.find(({ id }) => id === selection.id) : undefined;
  const quest: PageNode | undefined = original && (nodeAt(original, chapter.id, page.id) ?? original);
  const toolbar = quest && <EntryToolbar key={questKey(quest.id)} quest={quest} onChange={patch => state.updateQuest(quest.id, patch)} />;
  if (quest) return <FieldIssues.Provider value={issues.filter(({ loc }) => loc?.campaignId === campaign.id && loc.questId === quest.id)}><div className="inspector-quest">
    <div className="quest-overview">
      <div className="inspector-heading">
        <img className="editor-icon" width="44" height="44" alt="" src={editorArtwork(quest.icon, state.iconUrls, release, state.uploadedIconIds) ?? undefined} />
        <div><strong className="quest-title"><MiddleText>{text(quest.titleKey) || quest.id}</MiddleText></strong>
          <small><MiddleText>{quest.id + " · " + quest.pageId}</MiddleText></small></div>
      </div>
      {!phone && toolbar}
    </div>
    <QuestLinks campaign={campaign} node={quest} />
    <QuestForm toolbar={phone && toolbar} key={questKey(quest.id)} quest={quest} campaignId={campaign.id} advanced={advanced} onChange={(patch) => state.updateQuest(quest.id, patch)} />
  </div></FieldIssues.Provider>;
  if (selection?.kind === "quests") return <div className="multi-tools">
    <ClaimExclusion quests={campaign.quests.filter(q => selection.ids.includes(q.id))} change={state.setClaimExclusion} />
    <RelatedToggle quests={campaign.quests.filter(q => selection.ids.includes(q.id))} change={state.setRelated} />
    <p>{uiText("ui.selectedNodesN").replace("{n}", String(selection.ids.length))}</p>
    {state.dragPreview?.kind === "nodes" && <>
      <output>Δx {state.dragPreview.delta.x}, Δy {state.dragPreview.delta.y}</output>
      {Object.entries(state.dragPreview.positions).map(([id, point]) => <fieldset key={id} className="multi-tools">
        <legend>{id}</legend>
        {(["x", "y"] as const).map(axis => <label className="field" key={axis}>{axis.toUpperCase()}
          <input readOnly value={point[axis]} />
        </label>)}
      </fieldset>)}
    </>}
    <MultiShape ids={selection.ids} />
    <AppearancePresets />
    {([["y", false, "ui.alignHorizontally"], ["x", false, "ui.alignVertically"], ["x", true, "ui.distributeHorizontally"], ["y", true, "ui.distributeVertically"]] as const)
      .map(([axis, distribute, label]) => <button key={label} className="ghost" onClick={() => {
        if (!state.arrangeNodes(axis, distribute)) state.notifyPlacement();
      }}>{uiText(label)}</button>)}
    <button className="ghost" onClick={state.copyNodes}>{uiText("ui.copyNode")}</button>
    <button className="ghost" onClick={() => { if (!state.pasteNodes()) state.notifyPlacement(); }}>{uiText("ui.pasteNodes")}</button>

  </div>;
  if (selection?.kind === "edge") {
    const edge = pageEdges(state.config, state.campaignId, state.chapterId, state.pageId)[selection.index];
    return <div>
    <p className="pack-label">{uiText("ui.connection")}</p>
    {state.dragPreview?.kind === "waypoint" && state.dragPreview.edge === selection.index &&
      <div className="multi-tools">{(["x", "y"] as const).map(axis =>
        <label key={axis} className="field">{axis.toUpperCase()}<input readOnly value={state.dragPreview?.kind === "waypoint" ? state.dragPreview.point[axis] : ""} /></label>)}</div>}
    <label className="field">{uiText("ui.routeType")}
      <MiddleSelect value={edge?.route ?? (edge?.waypoints?.length ? "manual" : "tree")} onChange={event => {
        const route = event.target.value;
        if (route === "tree" || route === "diagonal" || route === "angled" || route === "orthogonal" || route === "manual") state.setEdgeRoute(selection.index, route);
      }}>
        <option value="diagonal">{uiText("ui.45Diagonal")}</option><option value="angled">{uiText("ui.freeAngleDiagonal")}</option>
        <option value="tree">{uiText("ui.treeBranches")}</option><option value="orthogonal">{uiText("ui.orthogonal2")}</option><option value="manual">{uiText("ui.manual2")}</option>
      </MiddleSelect>
    </label>
    <p>{uiText("ui.doubleClickTheConnectionToAddAWaypoint")}</p>
    <button className="danger" onClick={state.deleteSelection}>{uiText("ui.deleteConnection")}</button>
  </div>;
  }
  if (selection?.kind === "chapter") return <>
    <p className="pack-label">{uiText("ui.chapter")}</p>
    <ChapterPackHint campaignId={campaign.id} chapterId={chapter.id} />
    <Field label={uiText("ui.chapterName")} {...projectField(state.lang, state.locale, chapter.titleKey)} onCommit={(value) => state.setLang(state.locale, chapter.titleKey, value)} />
    {state.skinId === "journal" && <div className="flex items-center gap-2">
      <label>{uiText("ui.journal.ribbonColor")}
        <input type="color" value={journalColor([...campaign.chapters].sort((a, b) => a.order - b.order).indexOf(chapter), chapter.color)}
          onChange={event => state.updateChapter(chapter.id, { color: event.target.value })} />
      </label>
      <button disabled={!chapter.color} onClick={() => state.updateChapter(chapter.id, { color: undefined })}>{uiText("ui.reset")}</button>
    </div>}
    <IconField key={`chapter-icon-${campaign.id}-${chapter.id}`} label={uiText("ui.chapterIcon")} hint={uiText("ui.shownInTheInGameChapterList")}
      value={chapter.icon} onCommit={icon => state.setChapterIcon(chapter.id, icon)}
      liveWarning={text => missingIconWarning(text, skinView(state.skinId, Object.keys(state.iconUrls)).icons, chapter.id, true)} />
    <label className="field">{uiText("ui.group")}
      <MiddleSelect aria-label={uiText("ui.group")} value={chapter.group ?? ""} onChange={event => {
        const value = event.target.value;
        if (value === "+") {
          const title = window.prompt(uiText("ui.groupName"), defaultText("group", state.locale));
          if (title?.trim()) state.addChapterGroup(title.trim(), chapter.id);
          return;
        }
        state.setChapterGroup(chapter.id, value || undefined);
      }}>
        <option value="">{uiText("ui.ungrouped")}</option>
        {(campaign.chapterGroups ?? []).map(group => <option key={group.id} value={group.id}>{text(group.titleKey)}</option>)}
        <option value="+">{uiText("ui.newGroup2")}</option>
      </MiddleSelect>
      <Caption text="ui.collapsibleChapterGroupsInTheGameSidebarUngrouped" />
    </label>
    <FieldIssues.Provider value={issues.filter(issue => issue.loc?.campaignId === campaign.id && issue.loc.chapterId === chapter.id && !issue.loc.questId)}>
      <ChapterRequirements key={chapter.id} campaign={campaign} chapter={chapter} />
    </FieldIssues.Provider>
    <label className="field">{uiText("ui.completionNotice")}
      <MiddleSelect aria-label={uiText("ui.completionNotice")} value={chapter.completionToast ?? "inherit"} onChange={event => {
        const value = event.target.value;
        state.updateChapter(chapter.id, { completionToast: value === "on" || value === "off" ? value : undefined });
      }}>
        <option value="inherit">{uiText("ui.followTheBook")}</option>
        <option value="on">{uiText("ui.onForThisChapter")}</option>
        <option value="off">{uiText("ui.offForThisChapter")}</option>
      </MiddleSelect>
      <Caption text="ui.followTheBookUsesTheCompletionNoticeSwitch" />
    </label>
    <SoundPicker key={"sound/" + chapter.id} event="chapterSound" value={chapter.completionSound}
      onChange={completionSound => state.updateChapter(chapter.id, { completionSound })} />
    <LockedProgressField level="chapter" value={chapter.lockedProgress} campaign={campaign} chapter={chapter} />
    <ChapterBackgroundCard key={chapter.id} chapterId={chapter.id} value={chapter.background} />
  </>;
  if (selection?.kind === "campaign") return <>
    <p className="pack-label">{uiText("ui.campaign2")}</p>
    <Field hint={uiText("ui.shownAsAHeadingInTheChapterList")} label={uiText("ui.title")} {...projectField(state.lang, state.locale, campaign.titleKey)} onCommit={(value) => state.setLang(state.locale, campaign.titleKey, value)} />
    <LockedProgressField level="campaign" value={campaign.lockedProgress} campaign={campaign} />
    <LockedProgressHint campaign={campaign} />
    <Switch checked={state.config.pinActionBar !== false} onChange={state.setPinActionBar}>{uiText("ui.pinActionBar")}</Switch>
    <label className="field">{uiText("ui.addons.policy")}
      <MiddleSelect aria-label={uiText("ui.addons.policy")} value={state.config.missingChapterPolicy ?? "satisfied"}
        onChange={event => state.setMissingChapterPolicy(event.target.value === "blocked" ? "blocked" : "satisfied")}>
        <option value="satisfied">{uiText("ui.addons.satisfied")}</option>
        <option value="blocked">{uiText("ui.addons.blocked")}</option>
      </MiddleSelect>
    </label>
    {advanced && <details><SectionSummary label="ui.technical" value={campaign.id} /><label className="field">{uiText("ui.campaignID")}<input aria-label={uiText("ui.campaignID")} readOnly value={campaign.id} /><Caption text="ui.usedForDependenciesAndSavedProgress" /></label>
    <label className="field">{uiText("ui.progressMode")}
      <MiddleSelect aria-label={uiText("ui.progressMode")} value={campaign.progressMode} onChange={(event) => setMessage(state.setProgress(event.target.value as "solo" | "team"))}>
        <option value="solo">{uiText("ui.solo")}</option><option value="team">{uiText("ui.team")}</option>
      </MiddleSelect>
      <Caption text="ui.chooseIndividualOrSharedTeamProgress" />
    </label>
    {message && <p role="alert">{message}</p>}
    {state.progressModeLocked && <button className="ghost" onClick={() => setUnlocking(true)}>{uiText("ui.unlockProgressMode")}</button>}
    {unlocking && <Unlock onClose={() => { setUnlocking(false); setMessage(null); }} />}
    </details>}
  </>;
  return <>
    <p className="pack-label">{uiText("ui.page")}</p>
    <Field label={uiText("ui.pageName")} {...projectField(state.lang, state.locale, page.titleKey, page.id)}
      onCommit={value => state.setPageTitle(campaign.id, chapter.id, page.id, value)} />
    <PageBackgroundCard />
    <label className="field">{uiText("ui.pageVisibility")}
      <MiddleSelect aria-label={uiText("ui.pageVisibility")} value={page.visibilityMode ?? "all"} onChange={event => {
        state.setPageVisibilityMode(event.target.value as "all" | "lookahead");
      }}>
        <option value="all">{uiText("ui.showAll")}</option>
        <option value="lookahead">{uiText("ui.lookAhead")}</option>
      </MiddleSelect>
      <Caption text="ui.showStartingQuestsAndUpToTwoSteps" />
    </label>
    <Switch checked={!!page.skipWhenEmpty} onChange={state.setPageSkipWhenEmpty}>{uiText("ui.page.skip")}</Switch>
    <Caption text="ui.page.skipHelp" />
    {advanced && <details><SectionSummary label="ui.technical" value={`${page.id} · ${page.width}×${page.height}`} /><Field label={uiText("ui.pageID")} value={page.id} onCommit={(value) => state.rename("page", page.id, value)} />
    <Field hint={uiText("ui.horizontalSpaceAvailableForNodes")} label={uiText("ui.width")} value={String(page.width)} onCommit={(value) => state.resizePage(Number(value), page.height)} />
    <Field hint={uiText("ui.verticalSpaceAvailableForNodes")} label={uiText("ui.height")} value={String(page.height)} onCommit={(value) => state.resizePage(page.width, Number(value))} />
    <div className="multi-tools">
      <button className="ghost" onClick={state.tightenPage}>{uiText("ui.fitPageToContent")}</button>
      <button className="ghost" onClick={() => state.resizePage(STARTER_PAGE.width, STARTER_PAGE.height)}>{uiText("ui.starterPage158120")}</button>
      <button className="ghost" onClick={() => state.resizePage(WIDE_PAGE.width, WIDE_PAGE.height)}>{uiText("ui.widePage512200")}</button>
    </div>
    </details>}
    <button className="ghost" data-link-quest="" disabled={pageNodes(campaign, chapter.id, page.id).length === campaign.quests.length} onClick={() => setLinking(true)}>{uiText("ui.link.here")}</button>
    {linking && <QuestSearch title={uiText("ui.link.here")} close={() => setLinking(false)} accepts={quest => !nodeAt(quest, chapter.id, page.id)}
      choose={quest => { if (!state.addLinks([quest])) state.notifyPlacement(); }} />}
    {state.clipboard && <button className="ghost" onClick={() => { if (!state.pasteNodes()) state.notifyPlacement(); }}>{uiText("ui.pasteNodes")}</button>}
    {state.linkable().length > 0 && <button className="ghost" onClick={() => { if (!state.pasteLinks()) state.notifyPlacement(); }}>{uiText("ui.link.paste")}</button>}
  </>;
}

function QuestForm({ toolbar, quest, campaignId, advanced, onChange }: { toolbar: ReactNode; quest: Quest; campaignId: string; advanced: boolean; onChange: (patch: Partial<Quest>) => void }) {
  const campaign = useEditor(state => state.config.campaigns.find(entry => entry.id === campaignId));
  const recipeOwner = useQuestRecipes(quest), structureOwner = useQuestStructures(quest);
  const drag = useEditor(state => state.dragPreview);
  const position = drag?.kind === "nodes" ? drag.positions[quest.id] ?? quest : quest;
  const locale = useEditor((state) => state.locale);
  const lang = useEditor((state) => state.lang);
  const setLang = useEditor((state) => state.setLang);
  const itemNames = useEditor(state => state.itemNames);
  const siteLocale = useEditor(state => state.siteLocale);
  const summaryContext = { locale: siteLocale, projectLocale: locale, lang, itemNames };
  const title = localized(lang, locale, quest.titleKey);
  const icon = resourceName(quest.icon, "item", summaryContext);
  const appearance = uiText("ui.shapeIconIcon").replace("{shape}", uiText(shapeLabels[questShape(quest)])).replace("{icon}", () => icon);
  const dependencyMode = questDepMode(quest);
  const summarize = (ids: string[], rule = dependencyMode === "count" ? quest.depCount ?? 1 : dependencyMode) => {
    if (!ids.length) return uiText("ui.none");
    const mode = typeof rule === "number" ? uiText("ui.completeCount").replace("{count}", String(Math.min(ids.length, rule))) :
      uiText(rule === "all" ? "ui.allComplete" : "ui.anyComplete");
    return uiText("ui.countMode").replace("{count}", String(ids.length)).replace("{mode}", () => mode);
  };
  const dependency = separateReveal(quest) && (quest.reveal || quest.revealEmpty)
    ? message(siteLocale, "ui.reveal.summary", { unlock: summarize(quest.deps), display: summarize(revealIds(quest), quest.reveal?.mode) })
    : summarize(quest.deps);
  return (
    <div className="quest-sections space-y-2">
      {toolbar}
    <details open><SectionSummary label="ui.content" value={title || uiText("ui.none")} />
      <Field key={locale} tour="quest-title" debounce={500} hint={uiText("ui.shownInTheQuestDetailTitleBar")} label={uiText("ui.title")} {...projectField(lang, locale, quest.titleKey)} onCommit={value => void useEditor.getState().setQuestTitle(quest.id, locale, value)} />
      <Field multiline tour="description" field="description" hint={uiText("ui.describeTheQuestGoalsAndContext")} label={uiText("ui.description")} {...projectField(lang, locale, quest.descriptionKey)} onCommit={(value) => setLang(locale, quest.descriptionKey, value)} />
      <InsertLink quest={quest} field={() => document.querySelector<HTMLTextAreaElement>(".quest-sections textarea")} />
      <h3 className="quest-options-title">{uiText("ui.questOptions")}</h3>
      <QuestSwitches quest={quest} onChange={onChange}>
        <Switch checked={Boolean(quest.hideIncomingEdges)}
          onChange={enabled => onChange({ hideIncomingEdges: enabled || undefined })}>{uiText("ui.edges.incoming")}</Switch>
        <label className="field">{uiText("ui.visibility")}
          <MiddleSelect data-tour="visibility" aria-label={uiText("ui.visibility")} value={quest.visibility ?? "visible"} onChange={event => {
            const value = event.target.value as "visible" | "secret" | "hidden";
            onChange({ visibility: value === "visible" ? undefined : value });
          }}>
            <option value="visible">{uiText("ui.visible")}</option>
            <option value="secret">{uiText("ui.secretQuestionMark")}</option>
            <option value="hidden">{uiText("ui.hide")}</option>
          </MiddleSelect>
        </label>
        {campaign && <LockedProgressField level="quest" value={quest.lockedProgress} campaign={campaign} quest={quest} />}
      </QuestSwitches>
      <SoundPicker event="completionSound" value={quest.completionSound} onChange={completionSound => onChange({ completionSound })} />
      </details>
      <details data-toast=""><SectionSummary label="ui.toast.title" value={toastSummary(quest, lang, locale)} /><ToastCard quest={quest} /></details>
      <details><SectionSummary label="ui.dependencies" value={dependency} /><Dependencies quest={quest} onChange={onChange} /><ExclusiveGroup quest={quest} /></details>
      <details data-related=""><SectionSummary label="ui.related" value={uiText(quest.related ? "ui.related.on" : "ui.none")} /><RelatedQuests quest={quest} onChange={onChange} /></details>
      <details data-tour="conditions"><SectionSummary label="ui.conditions" value={listSummary(quest.conditions, entry => conditionSummary(entry, summaryContext), siteLocale)} /><Conditions advanced={advanced} quest={quest} onChange={onChange} /></details>
      <details data-tour="rewards"><SectionSummary label="ui.rewards" value={listSummary(quest.rewards, entry => rewardSummary(entry, summaryContext), siteLocale)} /><Rewards advanced={advanced} quest={quest} onChange={onChange} /></details>
      <details data-tour="recipes"><SectionSummary label="ui.recipes" value={quest.recipes?.length ? String(quest.recipes.length) : uiText("ui.none")} /><RecipeList owner={recipeOwner} /></details>
      <details data-structures=""><SectionSummary label="ui.guide.structure" value={quest.structures?.length ? String(quest.structures.length) : uiText("ui.none")} /><StructureList owner={structureOwner} /></details>
      <details data-tour="appearance"><SectionSummary label="ui.appearance" value={appearance} />
      <Appearance quest={quest} onChange={onChange} />
      {advanced && <label className="field">{uiText("ui.frameSize")}
        <input type="number" min={16} max={96} step={1} key={quest.frameSize ?? 34} defaultValue={quest.frameSize ?? 34}
          onBlur={event => {
            const size = event.currentTarget.valueAsNumber;
            if (event.currentTarget.validity.valid && Number.isInteger(size) && size !== (quest.frameSize ?? 34)) onChange({ frameSize: size });
            else event.currentTarget.value = String(quest.frameSize ?? 34);
          }} />
        <small className="field-hint">{uiText("ui.setsTheNodeSizeInGUIUnits")}</small>
      </label>}

      </details>
      {advanced && <details><SectionSummary label="ui.technical" value={`${quest.id} · ${position.x}, ${position.y}`} />
      <Field field="id" label="ID" value={quest.id} onCommit={(value) => useEditor.getState().rename("quest", quest.id, value)} />
      {campaign && quest.id.length > questIdLimit(campaign) && <button className="ghost" type="button"
        onClick={() => void useEditor.getState().shortenQuestId(quest.id)}>{uiText("ui.shortenQuestID")}</button>}
      <Field field="x" label="X" value={String(position.x)} onCommit={(value) => onChange({ x: Number(value) })} />
      <Field field="y" label="Y" value={String(position.y)} onCommit={(value) => onChange({ y: Number(value) })} />
      {quest.conditions.map((entry, index) => <div key={entry.id} className="condition-technical">
        <Field label={uiText("ui.conditionNID").replace("{n}", String(index + 1))} value={entry.id}
          onCommit={id => useEditor.getState().rename("condition", entry.id, id, quest.id)} />
        {entry.textKey && <label className="field">{uiText("ui.displayTextKey")}<input readOnly value={entry.textKey} /></label>}
      </div>)}
      <p className="text-xs" style={{ color: "var(--muted)" }}>{uiText("ui.key")} {quest.titleKey}</p>
      <p className="text-xs" style={{ color: "var(--muted)" }}>{uiText("ui.campaign")} {campaignId}</p></details>}
      <div className="quest-actions">
        <QuestChainButtons id={quest.id} />
        <button className="ghost" title={`${shortcut("C")} / ${shortcut("V")}`} onClick={() => {
          const state = useEditor.getState();
          state.copyNodes();
          if (!state.pasteNodes()) state.notifyPlacement();
        }}>{uiText("ui.copy")}</button>
        <button className="danger" title="Delete" onClick={() => useEditor.getState().deleteSelection()}>{uiText("ui.delete")}</button>
      </div>
      <NextVersion />
    </div>
  );
}

const lockedProgressLabels: Record<LockedProgress, string> = {
  complete: "ui.lockedProgressComplete",
  remember: "ui.lockedProgressRemember",
  afterUnlock: "ui.lockedProgressAfterUnlock",
};

function LockedProgressField({ level, value, campaign, chapter, quest }: {
  level: "campaign" | "chapter" | "quest";
  value: LockedProgress | undefined;
  campaign: Campaign;
  chapter?: Chapter;
  quest?: Quest;
}) {
  const siteLocale = useEditor(state => state.siteLocale);
  const published = useEditor(state => state.progressModeLocked);
  const [warn, setWarn] = useState(false);
  const effective = effectiveLockedProgress(campaign, quest, chapter);
  // Branches override the choice: their quests only count once unlocked, and what follows cannot finish early.
  const limited = effective !== chosenLockedProgress(campaign, quest, chapter) || Boolean(quest && exclusivePeers(campaign, quest).length);
  const source = lockedProgressSource(campaign, quest, chapter);
  const apply = (next: string) => {
    if (published) setWarn(true);
    const stored = (next || undefined) as LockedProgress | undefined;
    const editor = useEditor.getState();
    if (level === "campaign") editor.setCampaignLockedProgress(stored ?? "complete");
    else if (level === "chapter" && chapter) editor.updateChapter(chapter.id, { lockedProgress: stored });
    else if (quest) void editor.updateQuest(quest.id, { lockedProgress: stored });
  };
  const inherited = level !== "campaign" && !value;
  const valueText = uiText(lockedProgressLabels[effective], siteLocale);
  const sourceText = !inherited ? ""
    : source === "chapter" ? message(siteLocale, "ui.lockedProgressFromChapter", { value: valueText })
    : campaign.lockedProgress ? message(siteLocale, "ui.lockedProgressFromCampaign", { value: valueText })
    : message(siteLocale, "ui.lockedProgressDefault", { value: valueText });
  const editCampaign = () => {
    const editor = useEditor.getState();
    const first = [...campaign.chapters].sort((a, b) => a.order - b.order)[0];
    editor.openPage(campaign.id, first.id, first.pages[0].id);
    editor.select({ kind: "campaign" });
    window.dispatchEvent(new Event("tzgq:edit-locked-progress"));
  };
  return <label className="field" data-locked-progress={level === "campaign" ? "" : undefined}>{uiText("ui.lockedProgress")}
    <MiddleSelect aria-label={uiText("ui.lockedProgress")} disabled={limited && effective === "afterUnlock"}
      value={limited ? effective : value ?? (level === "campaign" ? "complete" : "")} onChange={event => apply(event.target.value)}>
      {level !== "campaign" && <option value="">{uiText("ui.inheritSetting")}</option>}
      <option value="complete">{uiText("ui.lockedProgressComplete")}</option>
      <option value="remember">{uiText("ui.lockedProgressRemember")}</option>
      <option value="afterUnlock">{uiText("ui.lockedProgressAfterUnlock")}</option>
    </MiddleSelect>
    {limited ? <small className="field-hint">{uiText(effective === "afterUnlock" ? "ui.exclusiveProgress" : "ui.exclusiveFollower")}</small>
      : sourceText && <small className="field-hint">{sourceText} <button type="button" className="ghost" onClick={event => { event.preventDefault(); editCampaign(); }}>{uiText("ui.lockedProgressEditCampaign")}</button></small>}
    {warn && <small className="field-hint">{uiText("ui.lockedProgressPublished")}</small>}
  </label>;
}

function LockedProgressHint({ campaign }: { campaign: Campaign }) {
  const projectId = useEditor(state => state.projectId);
  const key = projectId ? `tzgq.lockedProgressHint:${projectId}` : "";
  const [open, setOpen] = useState(() => !campaign.lockedProgress && Boolean(key) && localStorage.getItem(key) !== "1");
  if (!open || campaign.lockedProgress) return null;
  return <p className="field-hint" role="status">{uiText("ui.lockedProgressHint")} <button type="button" className="ghost" onClick={() => {
    if (key) localStorage.setItem(key, "1");
    setOpen(false);
  }}>{uiText("ui.close")}</button></p>;
}

/** Changes the shape of the selected quests on this page and keeps their sizes. */
function MultiShape({ ids }: { ids: string[] }) {
  const state = useEditor();
  const campaign = state.config.campaigns.find(entry => entry.id === state.campaignId);
  const used = new Set(campaign ? pageNodes(campaign, state.chapterId, state.pageId).filter(node => ids.includes(node.id)).map(questShape) : []);
  return <div className="multi-shape">
    <h3 className="quest-options-title">{uiText("ui.shape")}</h3>
    <ShapePicker value={used.size === 1 ? [...used][0] : undefined} choose={shape => state.applyAppearancePreset({ shape })} />
    <small className="field-hint">{uiText("ui.shape.only")}</small>
  </div>;
}

function SectionSummary({ label, value }: { label: string; value: string }) {
  return <summary><span className="section-summary">
    <span>{uiText(label)}</span><span className="section-summary-value" title={value}><MiddleText>{value}</MiddleText></span>
  </span></summary>;
}

/** Opens the same search as Ctrl+F, which phones and tablets cannot press. */
function SearchButton() {
  const label = uiText("ui.findQuests");
  return <button type="button" data-tour="quest-search" className="ghost quest-search-open" aria-label={label} title={label + " (Ctrl+F)"}
    onClick={() => window.dispatchEvent(new Event("tzgq:find-quest"))}>
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 4 4" />
    </svg>
  </button>;
}

function PhoneNodeActions({ ids }: { ids: string[] }) {
  const single = ids.length === 1;
  return <>
    {ids.length > 1 ? <>
      <button className="ghost" onClick={useEditor.getState().copyNodes}>{uiText("ui.copy")}</button>
      <button className="ghost" onClick={() => useEditor.getState().setExclusive(ids)}>{uiText("ui.exclusive")}</button>
    </> : <>
      <button data-tour="phone-connect" className="ghost" disabled={!single} onClick={() => window.dispatchEvent(new Event("tzgq:connect-node"))}>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5">
          <circle cx="3" cy="12" r="2" /><path d="M5 12h3V4h3" /><circle cx="13" cy="4" r="2" />
        </svg>{uiText("ui.connection")}
      </button>
      <QuestChainButtons id={ids[0]} />
    </>}
    <button className="ghost danger" disabled={!ids.length} onClick={useEditor.getState().deleteSelection}>
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M3 5h14M7 5V2h6v3M5 5l1 13h8l1-13M8 8v7m4-7v7"/>
      </svg>{uiText("ui.delete")}
    </button>
  </>;
}

function QuestChainButtons({ id }: { id?: string }) {
  const add = (axis: "x" | "y") => {
    const state = useEditor.getState();
    if (id && !state.generateChain(1, axis, id)) state.notifyPlacement();
  };
  return <>
    <button className="ghost" disabled={!id} title="Tab" onClick={() => add("x")}>+ {uiText("ui.successor")}</button>
    <button className="ghost" disabled={!id} title="Shift + Tab" onClick={() => add("y")}>+ {uiText("ui.branch")}</button>
  </>;
}

function locateIssue(issue: Issue) {
  const { loc } = issue;
  const state = useEditor.getState();
  const campaign = state.config.campaigns.find(entry => entry.id === loc?.campaignId);
  const chapter = campaign?.chapters.find(entry => entry.id === loc?.chapterId) ?? campaign?.chapters[0];
  const page = chapter?.pages.find(entry => entry.id === loc?.pageId) ?? chapter?.pages[0];
  if (!campaign || !chapter || !page) return;
  state.openPage(campaign.id, chapter.id, page.id);
  if (!loc?.questId) state.select({ kind: loc?.pageId ? "page" : loc?.chapterId ? "chapter" : "campaign" });
  if (loc?.questId) state.select({ kind: "quest", id: loc.questId });
  if (loc?.edgeIndex !== undefined) state.select({ kind: "edge", index: loc.edgeIndex });
}

function Issues({ issues, onIssue }: { issues: Issue[]; onIssue: (issue: Issue) => void }) {
  if (!issues.length) return <p className="text-[var(--muted)]">{uiText("ui.noIssues2")}</p>;
  const ordered = [...issues.filter(issue => issue.severity === "error"), ...issues.filter(issue => issue.severity === "warning"), ...issues.filter(issue => issue.severity === "info")];
  return <ul className="space-y-2 issues-list">{ordered.map((issue, index) => (
    <li data-severity={issue.severity} key={`${issue.code}-${index}`}><button className="text-left" onClick={() => onIssue(issue)}>
      <span className={issue.severity === "info" ? "text-[var(--muted)]" : issue.severity === "error" ? "text-[var(--error)]" : "text-[var(--warning)]"}>{uiText(issue.severity === "info" ? "ui.hint" : issue.severity === "error" ? "ui.error" : "ui.warning")}</span> {issue.message}
    </button>
    {issue.code === "id.keylength" && issue.loc?.questId && <button className="ghost" type="button" onClick={() => {
      locateIssue(issue);
      void useEditor.getState().shortenQuestId(issue.loc!.questId!);
    }}>{uiText("ui.shortenQuestID")}</button>}</li>
  ))}</ul>;
}

function LangEditor() {
  const { config, lang, locale, setLang, setPageTitle } = useEditor();
  // Existing projects acquire the optional key only when a title is first edited.
  const pages = new Map(config.campaigns.flatMap(c => c.chapters.flatMap(ch => ch.pages.map(p =>
    [p.titleKey ?? newPageTitleKey(config, c.id, ch.id, p.id), [c.id, ch.id, p.id]] as const))));
  const keys = [...new Set([...projectKeys(config, lang), ...pages.keys()])].sort();
  const copyKey = (key: string) => void navigator.clipboard?.writeText(key);
  return <div className="space-y-2">
    <ProjectTranslations />
    <p className="field-hint">{uiText("ui.previewLanguage")} · {projectLabels[locale]}</p>
    {keys.map(key => {
      const page = pages.get(key);
      const parts = languageCaption(config, lang, locale, key) ?? (page && { type: "ui.page", name: page[2], field: "ui.title" } as const);
      const caption = parts ? formatLanguageCaption(parts, uiText) : key;
      return <div key={`${locale}-${key}`} data-lang-key={key}>
        <Field label={caption} title={key} {...projectField(lang, locale, key)} onCommit={value => page ? setPageTitle(...page, value) : setLang(locale, key, value)}
          labelExtra={<button type="button" className="ghost" data-copy-lang-key="" aria-label={uiText("ui.copyKey")} title={key}
            onMouseDown={event => event.preventDefault()} onClick={() => copyKey(key)}>{uiText("ui.copy")}</button>} />
      </div>;
    })}
  </div>;
}

function CanvasGlass() {
  const saved = useEditor(state => canvasClear(state.config, state.skinId));
  const save = useEditor(state => state.setCanvasTransparency);
  const night = useEditor(state => state.previewNight);
  const setNight = useEditor(state => state.setPreviewNight);
  // One undo step per drag, not one per notch.
  const [value, setValue] = useState(saved);
  useEffect(() => setValue(saved), [saved]);
  const commit = () => save(value);
  return <div className="canvas-glass">
    <label className="field">{uiText("ui.glass.title")} {value}%
      <input type="range" data-glass min={0} max={100} step={5} value={value} onChange={event => setValue(Number(event.target.value))}
        onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
    </label>
    <p className="text-xs text-[var(--muted)]">{uiText("ui.glass.help")}</p>
    {saved > 0 && <div className="segments" role="group" aria-label={uiText("ui.glass.scene")}>
      {[false, true].map(time => <button key={String(time)} type="button" data-glass-time={time ? "night" : "day"} aria-pressed={night === time} onClick={() => setNight(time)}>{uiText(time ? "ui.night" : "ui.day2")}</button>)}
    </div>}
  </div>;
}

export function SkinPanel() {
  const showFlowchart = useEditor(state => state.config.journalFlowchart !== false);
  const setJournalFlowchart = useEditor(state => state.setJournalFlowchart);
  const edgeWidth = useEditor(state => state.edgeWidth);
  const bookTarget = useEditor(state => state.bookTarget);
  const setBookTarget = useEditor(state => state.setBookTarget);
  const setEdgeWidth = useEditor(state => state.setEdgeWidth);
  const skinId = useEditor((state) => state.skinId);
  const setSkin = useEditor((state) => state.setSkin);
  const importBlobs = useEditor((state) => state.importBlobs);
  return (
    <div className="space-y-3">
      {skinId !== "journal" && <>
      <label className="field">{uiText("ui.targetDevice")}
        <MiddleSelect data-tour="book-target" value={bookTarget.kind} onChange={event => {
          const kind = event.target.value;
          setBookTarget(kind === "custom" ? { kind, width: 360, height: 170 } : { kind: kind === "phone" || kind === "full" ? kind : "desktop" });
        }}>
          <option value="full">{uiText("ui.fullScreenBook")}</option>
          <option value="desktop">{uiText("ui.desktop")}</option>
          <option value="phone">{uiText("ui.phone")}（360×170）</option>
          <option value="custom">{uiText("ui.custom")}</option>
        </MiddleSelect>
      </label>
      {bookTarget.kind === "full" && <p className="text-xs text-[var(--muted)]">{uiText("ui.fullScreenBookHelp")}</p>}
      {bookTarget.kind === "desktop" && <p className="text-xs text-[var(--muted)]">{uiText("ui.desktopCanvasIsAtMost512292At")}</p>}
      {bookTarget.kind === "custom" && (["width", "height"] as const).map(axis =>
        <Field key={axis} label={uiText(axis === "width" ? "ui.canvasWidth" : "ui.canvasHeight")} value={String(bookTarget[axis])} onCommit={value => {
          const number = Number(value);
          if (Number.isFinite(number)) setBookTarget({ ...bookTarget, [axis]: Math.max(80, Math.min(1024, Math.round(number))) });
        }} />)}
      </>}
      {skinId !== "journal" && <label className="field">{uiText("ui.connectionWidth")}
        <MiddleSelect value={edgeWidth} onChange={event => setEdgeWidth(Number(event.target.value) as typeof edgeWidth)}>
          <option value={4}>{uiText("ui.thin")}（4）</option><option value={6}>{uiText("ui.medium")}（6）</option><option value={8}>{uiText("ui.thick")}（8）</option>
        </MiddleSelect>
      </label>}
      <label className="block">{uiText("ui.skin")}
        <MiddleSelect data-tour="skin" aria-label={uiText("ui.skin")} className="mt-1 w-full px-2 py-1" value={skinId} onChange={(event) => setSkin(event.target.value as SkinId)}>
          <option value="adrift">{uiText("ui.default")}</option>
          <option value="btb">{uiText("ui.btbMinimal")}</option>
          <option value="blueprint">{uiText("ui.blueprintSkin")}</option>
          <option value="journal">{uiText("ui.journal.title")}</option>
        </MiddleSelect>
      </label>
      <p className="text-xs text-[var(--muted)]">{uiText("ui.windowsFramesAndItemIconsAreBuiltIn")}</p>
      {skinId === "journal"
        ? <Switch checked={showFlowchart} onChange={setJournalFlowchart}>{uiText("ui.journal.showFlowchart")}</Switch>
        : <>{skinId !== "btb" && <BackdropCard />}<CanvasGlass /><BookColorsCard /><BookBackgroundCard /></>}
      <BookItemPanel />
      <section className="icon-assets">
        <h3>{uiText("ui.iconAssets")}</h3>
        <p>{uiText("ui.iconAssetsHint")}</p>
        <div className="flex flex-wrap gap-2">
          <label className="ghost">{uiText("ui.importZIP")}
            <input className="hidden" type="file" accept=".zip,.mcaddon,.mcpack" onChange={(event) => void transfer(importZip(event.target.files?.[0], importBlobs))} />
          </label>
          <label className="ghost">{uiText("ui.importFolder")}
            <input className="hidden" type="file" multiple onChange={(event) => void transfer(importDirectory(event.target.files, importBlobs))} {...{ webkitdirectory: "", directory: "" }} />
          </label>
        </div>
        <IconUpload standalone onSelect={icon => {
          const state = useEditor.getState();
          if (state.selection?.kind === "quest") state.updateQuest(state.selection.id, { icon });
        }} />
      </section>
      <ProjectSounds />
    </div>
  );
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const state = useEditor();
  const name = currentPackName(state);
  const published = state.progressModeLocked || Object.keys(state.lockedModes).length > 0;
  const [manualVersion, setManualVersion] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  useEffect(() => {
    const refresh = async ({ data }: MessageEvent) => {
      const current = useEditor.getState();
      if (data !== current.projectId || !current.projectId || current.saveStates[current.projectId] === "saving") return;
      setRefreshing(true);
      try { await current.selectProject(current.projectId); }
      finally { setRefreshing(false); }
    };
    projectUpdates?.addEventListener("message", refresh);
    return () => projectUpdates?.removeEventListener("message", refresh);
  }, []);
  const [bothTargets, setBothTargets] = useState(false);
  const [downloads, replaceDownloads] = useDownloadLinks();
  const { grantStarterBook, animateIconSequences, setAnimateIconSequences } = state;
  const [copyImportedTextures, setCopyImportedTextures] = useState(false);
  const addonDependencyMode = state.config.addonDependencyMode ?? "optional";
  const requirements = useChapterRequirements();
  const usedResources = usedImportedResources(withoutRecipes(bountyArtConfig(state.config)), state.importedResources, state.uploadedIconIds);
  const mainPacks = requiredMainPacks(usedResources.values());
  const missingMetadata = dependencyWarning(mainPacks, state.siteLocale);
  const [confirmOver, setConfirmOver] = useState(false);
  const [notice, setNotice] = useState<ExportNotice>();
  const message = notice && ("summary" in notice ? exportSummary(notice.summary, state.siteLocale)
    : notice.locale === state.siteLocale ? uiText(notice.error) : "");
  useEffect(() => {
    if (notice && "error" in notice && notice.locale !== state.siteLocale) setNotice(undefined);
  }, [notice, state.siteLocale]);
  const [busy, setBusy] = useState(false);
  const release = useMemo(() => loadPackReleaseIcons(state.config, state.uploadedIconIds), [state.config, state.uploadedIconIds]);
  const [art, setArt] = useState<Awaited<typeof release>>();
  useEffect(() => {
    let canceled = false;
    setArt(undefined);
    void release.then(result => { if (!canceled) setArt(result); }, () => {});
    return () => { canceled = true; };
  }, [release]);
  const releaseIndex = useReleaseArt();
  const releaseIds = useMemo(() => releaseItemIconIds(releaseIndex), [releaseIndex]);
  const iconKey = Object.keys(state.iconUrls).sort().join("\0");
  const skin = useMemo(() => skinView(state.skinId, iconKey ? iconKey.split("\0") : [], releaseIds), [state.skinId, iconKey, releaseIds]);
  const previewKey = exportPreviewKey({
    skin: state.skinId, grantStarterBook, animateIconSequences, copyImportedTextures, addonDependencyMode,
  });
  // Store edits replace these references. Avoid serializing multi-MB project assets per keystroke.
  const job = useMemo(() => {
    const target = state.bookTarget.kind;
    const identity = { ...(state.identity ?? newIdentity(name)), name, rpTarget: state.identity?.rpTarget ?? target };
    return createExportJob(identity, target, async () => {
      const [template, uploads, assets] = await Promise.all([loadTemplate(undefined, state.skinId === "journal"), state.readUploads(),
        release.catch(() => loadPackReleaseIcons(state.config, state.uploadedIconIds))]);
      const names = state.config.ingameEditing ? await Promise.all(gameLocales.map(async locale =>
        [locale, (await loadNameShards(locale))[locale]?.names ?? {}] as const)) : undefined;
      return {
        ...(names ? { resourceNames: Object.fromEntries(names) } : {}),
        siteLocale: state.siteLocale, config: state.config, edgeWidth: state.edgeWidth,
        bookTarget: state.bookTarget, lang: state.lang, itemNames: state.itemNames,
        importedResources: state.importedResources, removedResourceIds: state.packCatalog.removedIds, copyImportedTextures,
        skin, template, uploads, releaseIcons: assets.icons, releaseIconSequences: assets.iconSequences,
        releaseArt: getReleaseArt(), releaseArtFailed: assets.unavailable,
        animateIconSequences, uploadedIconIds: state.uploadedIconIds, loadFrame: fetchAsset,
        confirmOverLimit: true, grantStarterBook, soundFiles: new Map(Object.entries(state.soundFiles)),
        backgrounds: new Map(Object.entries(state.backgroundFiles)),
        progressModeLocked: state.progressModeLocked, lockedModes: state.lockedModes,
      };
    });
  }, [previewKey, name, state.projectId, state.config, state.lang, state.bookTarget, state.edgeWidth,
    state.itemNames, state.importedResources, state.packCatalog, state.skinOverrides, state.iconUrls,
    state.soundFiles, state.backgroundFiles, state.siteLocale, release, skin]);
  const activeJob = useRef<typeof job | null>(job);
  activeJob.current = refreshing ? null : job;
  const { calculating: previewing } = useDebouncedPreview(job, !refreshing, job.preview);
  const previous = published ? state.identity ?? undefined : undefined;
  const same = !!previous?.contentHash && previous.contentHash === job.contentHash;
  const version = manualVersion ?? nextPackVersion(state.identity?.version, published, same).join(".");
  const versionError = exportVersion(version, previous, job.contentHash).error;
  const phone = state.bookTarget.kind === "phone";
  const issues = validate(state.config, { requirements, siteLocale: state.siteLocale, lang: state.lang, itemNames: state.itemNames, importedResources: state.importedResources, removedResourceIds: state.packCatalog.removedIds, uploadedIconIds: state.uploadedIconIds, bookTarget: state.bookTarget, edgeWidth: state.edgeWidth, skin, progressModeLocked: state.progressModeLocked, lockedModes: state.lockedModes, soundFiles: new Map(Object.entries(state.soundFiles)), backgrounds: new Map(Object.entries(state.backgroundFiles)) });
  const [estimate, setEstimate] = useState(0);
  useEffect(() => {
    let current = true;
    setEstimate(0);
    void estimateBookControls(state.config, state.lang, state.skinId, state.bookTarget).then(count => {
      if (current) setEstimate(count);
    }).catch(() => { /* Invalid layouts are reported by the validation gate. */ });
    return () => { current = false; };
  }, [state.config, state.lang, state.skinId, state.bookTarget]);
  const gate = exportGate(issues, confirmOver);
  const over = issues.filter((issue) => issue.code === "budget.nodes" || issue.code === "budget.edges");
  const warnings = issues.filter((issue) => issue.severity === "warning" && issue.code !== "when.art.download");
  const disabled = demoFrame || busy || previewing || !!versionError || !gate.ok || (warnings.length > 0 && !confirmOver);
  return (
    <Modal tour="export" title={uiText("ui.exportMcaddon")} onClose={onClose} busy={busy}
      onSubmit={() => {
        if (!disabled) void transfer(runExport(job, version, previous, bothTargets, copyImportedTextures, () => activeJob.current === job,
          setNotice, setBusy, replaceDownloads));
      }}
      footer={<button className="modal-action" disabled={disabled}>{busy ? uiText("ui.building") : previewing && !demoFrame ? uiText("ui.calculating") + "…" : uiText("ui.download")}</button>}
    >
      {controlsWarning(estimate, state.siteLocale) && <p role="status">{controlsWarning(estimate, state.siteLocale)}</p>}
      {siteLanguages.filter(row => row.notice).map(row => <p key={row.id}>{row.label} · {uiText(row.notice!)}</p>)}
      {/* One full-screen pack suits every device. The journal ignores the target, but its two packs keep their own ids. */}
      {state.bookTarget.kind !== "full" && <><label className="modal-check"><input type="checkbox" checked={bothTargets} onChange={event => setBothTargets(event.target.checked)} />
        {uiText(phone ? "ui.exportAlsoDesktop" : "ui.exportDesktopAndPhone")}</label>
      <Caption text={phone ? "ui.exportDesktopHelp" : "ui.exportPhoneHelp"} /></>}
      <label className="mb-2 block">{uiText("ui.version")}
        <input className="mt-1 w-full px-2 py-1" value={version} aria-invalid={!!versionError}
          aria-describedby={versionError ? "export-version-error" : undefined} onChange={event => setManualVersion(event.target.value)} />
      </label>
      {versionError && <p id="export-version-error" role="alert" className="text-[var(--error)]">{uiText(versionError)}</p>}
      <label className="mb-2 block">{uiText("ui.skin")}
        <MiddleSelect aria-label={uiText("ui.skin")} value={state.skinId} onChange={event => state.setSkin(event.target.value as SkinId)}>
          <option value="adrift">{uiText("ui.default")}</option>
          <option value="btb">{uiText("ui.btbMinimal")}</option>
          <option value="blueprint">{uiText("ui.blueprintSkin")}</option>
          <option value="journal">{uiText("ui.journal.title")}</option>
        </MiddleSelect>
      </label>
      <label className="modal-check"><input type="checkbox" checked={animateIconSequences}
        onChange={event => setAnimateIconSequences(event.target.checked)} />{uiText("ui.animateMultiVariantEntityIcons")}</label>
      <Caption text="ui.animateIconsHelp" />
      <EmbedBackup pictures={copyImportedTextures} />
      <IngameEditing exported={!!notice && !("error" in notice)} />
      <fieldset className="mb-3">
        <legend>{uiText("ui.addons.mode")}</legend>
        {(["required", "optional"] as const).map(mode => <label key={mode} className="modal-check">
          <input type="radio" name="addonDependencyMode" value={mode} checked={addonDependencyMode === mode}
            disabled={mode === "required" && !!missingMetadata}
            aria-describedby={mode === "required" && missingMetadata ? "addon-metadata-warning" : undefined}
            onChange={() => state.setAddonDependencyMode(mode)} />
          {uiText(mode === "required" ? "ui.addons.required" : "ui.addons.optional")}
        </label>)}
        {missingMetadata && <p id="addon-metadata-warning" className="field-hint">{missingMetadata}</p>}
        <ul>{state.config.campaigns.flatMap(campaign => campaign.chapters.map(chapter => {
          const requirement = requirements[campaign.id]?.[chapter.id];
          return requirement?.packs && <li key={campaign.id + "/" + chapter.id}>
            {dictionaryText("ui.addons.list", {
              chapter: localized(state.lang, state.locale, chapter.titleKey) || chapter.id,
              packs: packNames(requirement.packs, state.siteLocale),
            })}
          </li>;
        }))}</ul>
        {mainPacks.length > 0 && addonDependencyMode === "required" && <>
          <p>{uiText("ui.addOnsRequiredInTheWorld")}</p>
          <ul>{addonLabels(mainPacks).map(label => <li key={label}>{label}</li>)}</ul>
        </>}
        {mainPacks.length > 0 && <label className="modal-check"><input type="checkbox" checked={copyImportedTextures}
          onChange={event => setCopyImportedTextures(event.target.checked)} />{uiText("ui.copyAllUsedTexturesIntoThisPack")}</label>}
        {issues.some(issue => issue.code === "world.provider") && <p>{uiText("ui.world.required")}</p>}
      </fieldset>
      <p role="status" className="export-art-status">{art ? <>{iconPackSummary(art.icons.size, art.bytes)}
        {art.unavailable && <><br />{uiText(art.icons.size ? "ui.some3DIconsAreUnavailableUsingFlatTextures" : "ui.3dIconsUnavailableUsingFlatTextures")}</>}</> : "\u00a0"}</p>
      {over.length > 0 && (
        <div className="mb-3 rounded border border-amber-700 p-2">
          <p className="mb-2">{uiText("ui.pagesExceedingTheBudget")}</p>
          <ul className="mb-2 list-disc pl-4">{over.map((issue) => <li key={issue.message}>{issue.loc?.chapterId}/{issue.loc?.pageId}：{issue.message}</li>)}</ul>
          <label className="modal-check"><input type="checkbox" checked={confirmOver} onChange={(event) => setConfirmOver(event.target.checked)} />{uiText("ui.exportDespiteTheBudgetWarning")}</label>
        </div>
      )}
      {warnings.length > 0 && !over.length && <label className="modal-check">
        <input type="checkbox" checked={confirmOver} onChange={event => setConfirmOver(event.target.checked)} />
        {uiText("ui.confirmExportWithWarnings")} ({warnings.length})
      </label>}
      {issues.some((issue) => issue.severity === "error") && <ul className="mb-3 text-[var(--error)]">{issues.filter((issue) => issue.severity === "error").map((issue) => <li key={issue.message}>{issue.message}</li>)}</ul>}
      {downloads.length > 1 && <div className="mb-3">
        <p>{uiText("ui.ifTheBrowserBlockedADownload")}</p>
        {downloads.map(file => <p key={file.name}><a href={file.url} download={file.name}>{file.name}</a></p>)}
      </div>}
      {message && <p className="mb-3 whitespace-pre-wrap" style={{ color: notice && "error" in notice ? "var(--error)" : undefined }}>{message}</p>}
    </Modal>
  );
}

function Unlock({ onClose }: { onClose: () => void }) {
  const [armed, setArmed] = useState(false);
  const unlockModes = useEditor((state) => state.unlockModes);
  return (
    <Modal title={uiText("ui.unlockProgressMode")} onClose={onClose}
      onSubmit={() => { if (armed) { unlockModes(); onClose(); } }}
      footer={<button className="modal-action" disabled={!armed}>{uiText("ui.unlockAnyway")}</button>}
    >
      <p className="mb-3">{message(useEditor.getState().siteLocale, "ui.unlockWarning", { reason: PROGRESS_MODE_MIGRATION })}</p>
      <label className="modal-check"><input type="checkbox" checked={armed} onChange={(event) => setArmed(event.target.checked)} />{uiText("ui.iUnderstandUnlockProgressMode")}</label>
    </Modal>
  );
}

function Corrupt() {
  const { projectId, projects, selectProject, createProject, corruptReason, downloadCorrupt, name } = useEditor();
  const [list, setList] = useState(false);
  const [changes, setChanges] = useState<NumberChange[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  async function repair() {
    if (!projectId) return;
    setBusy(true);
    try {
      const result = await repairProject(projectId, changes.length ? changes : undefined);
      if (result.saved) await selectProject(projectId);
      else {
        setChanges(result.changes);
        setFailed(!result.changes.length);
      }
    } catch {
      setFailed(true);
      setChanges([]);
    } finally {
      setBusy(false);
    }
  }
  if (list) return <main className="mx-auto max-w-lg p-8 overflow-y-auto h-full grid content-start gap-3">
    <h1 className="text-xl">{uiText("ui.myProjects")}</h1>
    <button className="primary" onClick={() => createProject()}>{uiText("ui.newProject")}</button>
    {projects.map(project => <button key={project.id} className="ghost"
      onClick={() => project.id === projectId ? setList(false) : selectProject(project.id)}>{project.name}</button>)}
  </main>;
  return (
    <main className="mx-auto max-w-2xl p-8 overflow-y-auto h-full">
      <h1 className="mb-2 text-xl">{uiText("ui.theLocalProjectCannotBeOpened")} · {name}</h1>
      <p className="mb-4">{uiText("ui.theDamagedRecordIsIntactYouCanDownload")}</p>
      <div className="flex flex-wrap gap-2">
        <button className="primary" disabled={busy || !projectId} onClick={repair}>
          {uiText(changes.length ? "ui.repairConfirm" : "ui.repairOpen")}
        </button>
        {changes.length > 0 && <button className="ghost" disabled={busy} onClick={() => setChanges([])}>{uiText("ui.cancel")}</button>}
        <button className="ghost" disabled={busy} onClick={() => setList(true)}>{uiText("ui.returnProjects")}</button>
        <button className="ghost" onClick={downloadCorrupt}>{uiText("ui.downloadRawData")}</button>
      </div>
      {failed && <p role="alert">{uiText("ui.repairFailed")}</p>}
      {changes.length > 0 && <ul className="my-4 break-all">{changes.map(change =>
        <li key={change.path}><code>{change.path}</code> {change.before} → {change.after}</li>)}</ul>}
      {corruptReason && <pre className="my-3 whitespace-pre-wrap break-all" role="alert">{corruptReason}</pre>}
    </main>
  );
}

function resourceCountKey() {
  const mixed = Object.values(useEditor.getState().importedResources).some(({ kind }) => kind !== "item" && kind !== "block");
  return mixed ? "ui.foundNResources" : "ui.recognizedNItemsOrBlocks";
}

function MainPackImport({ step, epoch, onReference }: { step?: string; epoch?: number; onReference: (issue: Issue) => void }) {
  const [status, setStatus] = useSiteNotice();
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => { if (epoch) { setExpanded(false); setStatus(undefined); } }, [epoch]);
  const [main, ...addons] = useEditor(state => state.packFiles);
  const catalog = useEditor(state => state.packCatalog);
  const projectId = useEditor(state => state.projectId);
  const config = useEditor(state => state.config);
  const [removing, setRemoving] = useState<string | null>(null);
  useEffect(() => setRemoving(null), [projectId]);
  const selectedPack = catalog.packs.find(pack => pack.id === removing);
  const affected = selectedPack ? packRemovalReferences(config, catalog, selectedPack.id, useEditor.getState().uploadedIconIds) : [];
  function askRemove(id: string) {
    const pack = catalog.packs.find(pack => pack.id === id);
    if (!pack) return;
    const missing = packRemovalReferences(config, catalog, id, useEditor.getState().uploadedIconIds);
    if (pack.kind === "main" || missing.length) setRemoving(id);
    else { setStatus(undefined); useEditor.getState().removeImportedPack(id); }
  }
  function removeButton(id?: string) {
    return <button type="button" className="pack-remove" disabled={busy || !id} title={uiText(id ? "ui.packs.remove" : "ui.packs.legacyReimport")}
      aria-label={uiText("ui.packs.remove")} onClick={() => id && askRemove(id)}><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" /></svg></button>;
  }
  const count = useEditor(state => Object.keys(state.itemNames).length);
  const importMainPack = useEditor(state => state.importMainPack);
  async function load(event: React.ChangeEvent<HTMLInputElement>, append = false) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    if (main && !append && !window.confirm(uiText("ui.replaceTheMainPackAndAllItsAdd"))) return;
    setBusy(true);
    setStatus({ key: append ? "ui.readingAddOns" : "ui.readingMainPack" });
    try {
      const imported = await transfer(importMainPack(files, append));
      if (!append) setExpanded(false);
      setStatus({ key: resourceCountKey(), args: { n: imported } });
    } catch (error) {
      setStatus(error instanceof Error && error.message === "ui.siteUpdated" ? undefined : { key: append ? "ui.unableToReadAddOns" : "ui.unableToReadMainPack", error: rawError(error) });
    } finally { setBusy(false); }
  }
  function packInput(kind: "main" | "append") {
    const append = kind === "append";
    const label = <label data-tour={kind + "-file"} className="tree-btn">{uiText(append ? "ui.appendAddOns" : "ui.importMainPack")}
      <input className="sr-only" type="file" multiple={append} accept=".mcaddon,.mcpack,.zip" disabled={busy}
        onChange={event => load(event, append)} />
    </label>;
    if (step !== kind) return label;
    return <div data-tour={kind + "-source"} className="flex">
      {label}
      <button type="button" className="ghost" data-tour="sample" disabled={busy}
        onClick={event => void supplyFile(event.currentTarget.parentElement!.querySelector("input")!)}>
        {uiText("ui.useSample")}
      </button>
    </div>;
  }
  return <div data-tour="catalog" className="pack-catalog-import">
    {packInput("main")}
    <label className="tree-btn">{uiText("ui.importMainPackFolder")}
      <input className="sr-only" type="file" {...{ webkitdirectory: "" }} disabled={busy} onChange={event => load(event)} />
    </label>
    {main && <>
      <small className="pack-name-row">{uiText("ui.mainPackName").replace("{name}", () => main)}{removeButton(catalog.packs[0]?.id)}</small>
      <div className="addon-actions">
        {packInput("append")}
        <button data-tour="addon-toggle" type="button" aria-label={uiText("ui.enabledAddOns")} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {addons.length} {expanded ? "▴" : "▾"}
        </button>
      </div>
      {expanded && <section data-tour="addon-list" className="addon-list">
        <strong>{uiText("ui.enabledAddOns")}</strong>
        {addons.length ? <ul>{addons.map((name, index) => <li className="pack-name-row" key={catalog.packs[index + 1]?.id ?? `legacy-${index}`}>{name}{removeButton(catalog.packs[index + 1]?.id)}</li>)}</ul> : <small>{uiText("ui.noAddOnsYet")}</small>}
      </section>}
    </>}
    {catalog.legacyAddons.length > 0 && <small className="pack-legacy-note">{uiText("ui.packs.legacyReimport")}</small>}
    {selectedPack && <Modal title={uiText("ui.packs.remove")} onClose={() => setRemoving(null)} onSubmit={() => {
      setStatus(undefined); useEditor.getState().removeImportedPack(selectedPack.id); setRemoving(null);
    }} footer={<button className="modal-action">{uiText("ui.delete")}</button>}>
      <p>{uiText(selectedPack.kind === "main" ? "ui.packs.removeMainConfirm" : "ui.packs.removeConfirm").replace("{name}", () => selectedPack.name)}</p>
      {affected.length > 0 && <>
        <p>{uiText("ui.packs.referencesRemain")}</p>
        <ul className="pack-references">{affected.slice(0, 20).map((ref, index) => <li key={index}>
          <button type="button" className="ghost" onClick={() => { document.querySelector(".main-menu")?.removeAttribute("open"); onReference({ code: ref.loc.field?.startsWith("bounty.") ? "bounty.pack.removed" : "pack.removed", severity: "error", message: ref.id, loc: ref.loc }); setRemoving(null); }}>
            {[ref.loc.campaignId, ref.loc.chapterId, ref.loc.pageId, ref.loc.questId, ref.loc.field].filter(Boolean).join(" / ")} · {ref.id}
          </button>
        </li>)}</ul>
        {affected.length > 20 && <p>{uiText("ui.packs.moreReferences").replace("{n}", String(affected.length - 20))}</p>}
      </>}
    </Modal>}
    {(status || count > 0) && <small role="status">{status || dictionaryText(resourceCountKey(), { n: count })}</small>}
  </div>;
}

/** Whether administrators can change quests in the game (docs/spec/ingame-editor.md §5), and how that works. */
function IngameEditing({ exported }: { exported: boolean }) {
  const enabled = useEditor(state => state.config.ingameEditing === true);
  const [steps, showSteps] = useState(false);
  // Right after the first export is when the author needs to know what comes next.
  useEffect(() => { if (exported) showSteps(true); }, [exported]);
  return <>
    <label className="modal-check"><input type="checkbox" checked={enabled} data-ingame-editing=""
      onChange={event => useEditor.getState().setIngameEditing(event.target.checked)} />{uiText("ui.game.option")}</label>
    <small className="field-hint">{uiText("ui.game.optionHelp")}</small>
    {enabled && <details className="game-edit-steps" open={steps} onToggle={event => showSteps(event.currentTarget.open)}><summary>{uiText("ui.game.how")}</summary>
      <ol>{["how1", "how2", "how3", "how4"].map(step => <li key={step}>{uiText("ui.game." + step)}</li>)}</ol></details>}
  </>;
}

/** Whether the add-on carries a backup of the project, and how much that adds (docs/spec/pack-backup.md §4). */
function EmbedBackup({ pictures }: { pictures: boolean }) {
  const config = useEditor(state => state.config);
  const lang = useEditor(state => state.lang);
  const icons = useEditor(state => state.iconUrls);
  const enabled = config.embedBackup !== false;
  const [size, setSize] = useState<number>();
  useEffect(() => {
    setSize(undefined);
    if (!enabled) return;
    let current = true;
    const timer = setTimeout(() => void useEditor.getState().packBackup(null, pictures)
      .then(text => { if (current) setSize(deflateSync(strToU8(text)).length); }, () => { /* The export reports it. */ }), 300);
    return () => { current = false; clearTimeout(timer); };
  }, [enabled, config, lang, icons, pictures]);
  return <>
    <label className="modal-check"><input type="checkbox" checked={enabled}
      onChange={event => useEditor.getState().setEmbedBackup(event.target.checked)} />{uiText("ui.embed.title")}</label>
    <small className="field-hint">{uiText("ui.embed.help")}{enabled && size !== undefined &&
      <> {dictionaryText("ui.embed.size", { size: size < 1024 * 1024 ? `${Math.ceil(size / 1024)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB` })}</>}</small>
  </>;
}

/** One backup, or all projects downloaded from the old address (docs/spec/site-domain.md §5). */
async function restoreFile(file: File) {
  const { restoreProject } = useEditor.getState();
  if (!/\.zip$/i.test(file.name)) return restoreProject(await file.text());
  const files = Object.entries(unzipSync(new Uint8Array(await file.arrayBuffer()))).filter(([name]) => /\.json$/i.test(name));
  if (!files.length) throw Error(dictionaryText("move.emptyZip"));
  const failed: string[] = [];
  for (const [name, bytes] of files.reverse()) {
    try { await restoreProject(strFromU8(bytes)); } catch { failed.push(name.replace(/\.json$/i, "")); }
  }
  if (failed.length) throw Error(dictionaryText("move.failed", { names: failed.join(", ") }));
}

function Backup({ epoch }: { epoch?: number }) {
  useLayoutEffect(() => { if (epoch) { setFile(null); setImporting(false); setMessage(""); } }, [epoch]);
  const [message, setMessage] = useTransientError();
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  /** The backup found in a chosen add-on; undefined for every other kind of file. */
  const [pack, setPack] = useState<string>();
  const [fresh, setFresh] = useState(false);
  const [addons, setAddons] = useState<string[]>([]);
  const chosen = useRef<File | null>(null);
  const choose = async (next: File | null) => {
    chosen.current = next;
    setFile(next);
    setPack(undefined);
    setFresh(false);
    setMessage("");
    if (!next) return;
    try {
      const found = readPackBackup(new Uint8Array(await next.arrayBuffer()));
      if (chosen.current !== next || !found) return;
      if (found.text !== undefined) return setPack(found.text);
      setFile(null);
      setMessage(uiText(found.error === "large" ? "ui.embed.large" : "ui.embed.missing"));
    } catch { /* Importing the file reports what is wrong with it. */ }
  };

  return (

    <>
      <button data-tour="backup-export" className="ghost backup-start" disabled={busy} onClick={async event => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        setBusy(true);
        setMessage("");
        try {
          await exportBackup();
        } catch (error) {
          setMessage(uiText("ui.backupFailed") + " · " + errorMessage(error));
        } finally {
          setBusy(false);
        }
      }}>{uiText("ui.exportJSONBackup")} <kbd>{shortcut("S")}</kbd></button>
      <button data-tour="backup-import" className="ghost backup-import" disabled={busy} onClick={event => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        void choose(null);
        setImporting(true);
      }} aria-label={uiText("ui.restoreBackup")}>{uiText("ui.restoreBackup")} <kbd>{shortcut("O")}</kbd></button>
      {importing && <Modal title={uiText("ui.restoreBackup")} onClose={() => { setImporting(false); setMessage(""); }} busy={busy}
        onSubmit={async () => {
          if (!file) return;
          setBusy(true);
          setMessage("");
          try {
            await transfer(pack === undefined ? restoreFile(file) : useEditor.getState().restoreProject(pack, fresh));
            setImporting(false);
            if (pack !== undefined) setAddons(backupAddons(pack));
          } catch (error) {
            setMessage(uiText("ui.importFailedTheOriginalBackupWasPreserved") + " · " + errorMessage(error));
          } finally {
            setBusy(false);
          }
        }}
        footer={<button data-tour="backup-confirm" className="modal-action" disabled={!file || busy}>{busy ? uiText("ui.importing") : uiText("ui.import")}</button>}
      >
        <label data-tour="backup-file" className="field">{uiText("ui.backupFile")}
          <span className="ghost">{uiText("ui.chooseFile")} · {file?.name || uiText("ui.noFileSelected")}</span>
          <input className="sr-only" type="file" accept=".json,.zip,.mcaddon,application/json,application/zip,application/octet-stream" disabled={busy} onChange={(event) => void choose(event.target.files?.[0] ?? null)} />
        </label>
        {pack !== undefined && <fieldset className="mb-3" data-pack-backup="">
          <legend>{uiText("ui.embed.found")}</legend>
          {[false, true].map(value => <div key={String(value)}>
            <label className="modal-check"><input type="radio" name="packBackup" checked={fresh === value} onChange={() => setFresh(value)} />
              {uiText(value ? "ui.embed.fresh" : "ui.embed.continue")}</label>
            <small className="field-hint">{uiText(value ? "ui.embed.freshHelp" : "ui.embed.continueHelp")}</small>
          </div>)}
        </fieldset>}
        {message && <p role="alert">{message}</p>}
      </Modal>}
      {addons.length > 0 && <Modal title={uiText("ui.embed.restored")} hideCancel onClose={() => setAddons([])} onSubmit={() => setAddons([])}
        footer={<button className="modal-action">{uiText("ui.confirm")}</button>}>
        <p>{uiText("ui.embed.addons")}</p>
        <ul className="list-disc pl-4">{addons.map(name => <li key={name}>{name}</li>)}</ul>
      </Modal>}
      {!importing && message && <span role="alert" title={message}>{message}</span>}
    </>
  );
}

async function exportBackup(id?: string) {
  const json = await transfer(useEditor.getState().backupProject(id));
  downloadFile(new Blob([json], { type: "application/json" }), "tzgq-project.json");
}

function rawError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function errorMessage(error: unknown) {
  return uiText(rawError(error));
}

function useIssues(): Issue[] {
  const check = useIssueCheck();
  const config = useEditor(state => state.config);
  const lang = useEditor(state => state.lang);
  return useMemo(() => check(config, lang), [check, config, lang]);
}

function GameEditsFromLink() {
  return <GameEditsLink check={useIssueCheck()} />;
}

function GameEditsMenu() {
  return <GameEditsButton check={useIssueCheck()} />;
}

/** The project check with everything else the editor knows, for the open project or a changed copy of it. */
function useIssueCheck(): CheckProject {
  const siteLocale = useEditor(state => state.siteLocale);
  const progressModeLocked = useEditor((state) => state.progressModeLocked);
  const lockedModes = useEditor((state) => state.lockedModes);
  const skinId = useEditor((state) => state.skinId);
  const iconUrls = useEditor((state) => state.iconUrls);
  const itemNames = useEditor(state => state.itemNames);
  const importedResources = useEditor(state => state.importedResources);
  const removedResourceIds = useEditor(state => state.packCatalog.removedIds);
  const uploadedIconIds = useEditor(state => state.uploadedIconIds);
  const bookTarget = useEditor(state => state.bookTarget);
  const edgeWidth = useEditor(state => state.edgeWidth);
  const backgroundFiles = useEditor(state => state.backgroundFiles);
  const soundFiles = useEditor(state => state.soundFiles);
  const release = useReleaseArt();
  const artFailed = useReleaseArtProblem();
  const missingJournalAssets = useMissingJournalAssets(skinId);
  return useCallback((config, lang) => validate(config, { missingJournalAssets, missingIconSeverity: "warning", siteLocale, lang, itemNames, importedResources, removedResourceIds, uploadedIconIds, bookTarget, edgeWidth, skin: skinView(skinId, Object.keys(iconUrls), releaseItemIconIds(release)), progressModeLocked, lockedModes, soundFiles: new Map(Object.entries(soundFiles)), backgrounds: new Map(Object.entries(backgroundFiles)), timeIcons: releaseArtTimeIcons(release, artFailed) }),
    [siteLocale, itemNames, importedResources, removedResourceIds, uploadedIconIds, bookTarget, edgeWidth, skinId, iconUrls, progressModeLocked, lockedModes, backgroundFiles, soundFiles, release, artFailed, missingJournalAssets]);
}

function releaseArtTimeIcons(release: ReturnType<typeof useReleaseArt>, artFailed: boolean) {
  // The demo preview always supplies both missing time icons via demoClocks.
  if (demoFrame) return { day: true, night: true };
  if (!release && !artFailed) return undefined;
  if (!release) return { day: false, night: false, downloadFailed: true as const };
  const dayListed = release.items.has("clock");
  const nightListed = release.items.has("clock_32");
  return {
    day: dayListed && !artFailed,
    night: nightListed && !artFailed,
    dayKnownMissing: !dayListed,
    nightKnownMissing: !nightListed,
    downloadFailed: artFailed,
  };
}

function ReleaseArtBanner() {
  const failed = useReleaseArtProblem();
  // The guided demo is a full editor in an iframe. A banner in that document flow
  // shifts the export dialog after the tour has already placed its highlight.
  if (!failed || demoFrame) return null;
  return <p className="release-art-banner" role="status">{uiText("ui.releaseArtFailed")} <button type="button" className="ghost" onClick={() => retryReleaseArt()}>{uiText("ui.retry")}</button></p>;
}

function iconPackSummary(count: number, bytes: number) {
  return uiText("ui.count3DIconsBytesBytes").replace("{count}", String(count)).replace("{bytes}", String(bytes));
}

type ExportSummary = Pick<Awaited<ReturnType<typeof buildPack>>, "uiStats" | "iconStats" | "omittedQuestButtons" | "packDependencies"> & { files: { name: string; target: PackKind; width: number; height: number }[] };
type ExportNotice = { summary: ExportSummary } | { error: string; locale: SiteLocale };

function exportSummary(result: ExportSummary, locale: SiteLocale) {
  const { total, shared, graph, detail, warning, averageDetail, maxDetail, components } = result.uiStats;
  const omitted = result.omittedQuestButtons.map(({ campaignId, chapterId, pageId, questId }) =>
    `${campaignId}/${chapterId}/${pageId} · ${questId}`);
  const mainPacks = result.packDependencies.length ? `\n${uiText("ui.addOnsRequiredInTheWorld")}\n` +
    addonLabels(result.packDependencies).join("\n") : "";
  const clipping = omitted.length ? `\n${uiText("ui.tasksOutsideTheCanvasExportedWithoutButtons")}:\n${omitted.join("\n")}` : "";
  const breakdown = Object.entries(components).map(([key, bytes]) => `${key} ${(bytes / total * 100).toFixed(1)}%`).join(" · ");
  const stats = message(locale, "ui.exportStats", { total, shared, graph, detail, averageDetail, maxDetail });
  const componentText = message(locale, "ui.components", { breakdown });
  const sizes = result.files.map(file => file.target === "full" ? `${file.name} · ${uiText("ui.fullScreenBook")}`
    : `${file.name} · ${uiText("ui." + file.target)} ${file.width}×${file.height}`).join("\n");
  return `${sizes}\n${iconPackSummary(result.iconStats.count, result.iconStats.bytes)}\n${stats}\n${controlsWarning(result.uiStats.controls, locale)}\n${componentText}${warning ? uiText("ui.sizeWarning") : ""}${clipping}${mainPacks}`;
}

async function runExport(job: ReturnType<typeof createExportJob>, version: string,
  previous: Parameters<typeof exportVersion>[1], bothTargets: boolean, pictures: boolean, current: () => boolean,
  setMessage: (value: ExportNotice) => void, setBusy: (value: boolean) => void,
  setDownloads: (files: { name: string; url: string }[]) => void) {
  const state = useEditor.getState();
  setBusy(true);
  try {
    const { packs, stored } = await job.download(version, previous, bothTargets, state.config.embedBackup === false ? undefined : async identity => {
      try { return await state.packBackup(identity, pictures); }
      catch (error) { throw Error(dictionaryText("ui.embed.failed", { reason: errorMessage(error) })); }
    });
    if (!current() || useEditor.getState().projectId !== state.projectId) return;
    state.noteIdentity(stored);
    state.noteExported();
    const saved = packs.map(({ target, result }) => {
      const name = bothTargets ? `${stored.name}_${target}_${stored.version.join(".")}.mcaddon` : `${stored.name}.mcaddon`;
      const blob = new Blob([result.bytes], { type: "application/octet-stream" });
      const url = URL.createObjectURL(blob);
      downloadFile(blob, name);
      const { width, height } = projectBook(state.config.campaigns, target === "custom" ? state.bookTarget : { kind: target }, state.skinId);
      return { name, url, target, width, height };
    });
    setDownloads(saved);
    const { uiStats, iconStats, omittedQuestButtons, packDependencies } = packs[0].result;
    setMessage({ summary: { files: saved, uiStats, iconStats, omittedQuestButtons, packDependencies: state.config.addonDependencyMode === "required" ? packDependencies : [] } });
  } catch (error) {
    setMessage({ locale: state.siteLocale, error: rawError(error) });
  } finally {
    setBusy(false);
  }
}

async function importZip(file: File | undefined, importBlobs: (files: { logicalId: string; blob: Blob }[]) => Promise<void>) {
  if (!file) return;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const files: { logicalId: string; blob: Blob }[] = [];
  for (const [logicalId, entry] of Object.entries(zip.files)) {
    if (entry.dir) continue;
    files.push({ logicalId, blob: await entry.async("blob") });
  }
  await importBlobs(files);
}

async function importDirectory(list: FileList | null, importBlobs: (files: { logicalId: string; blob: Blob }[]) => Promise<void>) {
  if (!list) return;
  await importBlobs([...list].map((file) => ({ logicalId: file.webkitRelativePath || file.name, blob: file })));
}
