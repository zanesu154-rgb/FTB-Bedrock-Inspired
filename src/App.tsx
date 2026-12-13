import { ChapterRequirements } from "./editor/forms/ChapterRequirements";
import { questIdLimit } from "./schema/propertyKeys";
import { requiredMainPacks, usedImportedResources } from "./export/importedIcons";
import { ThemeSettings } from "./ui/ThemeSettings";
import type { SkinId } from "./skin/frames";
import { StatusBarToggle } from "./editor/CanvasStatusBar";
import { currentLayout, useLayout, useTouch } from "./ui/layout";
import { PropertiesModeToggle, usePropertiesMode } from "./editor/propertiesMode";
import { CooldownField } from "./editor/forms/CooldownField";
import { editorArtwork, loadPackReleaseIcons, releaseItemIconIds, useReleaseArt } from "./editor/releaseArt";
import { EntryToolbar } from "./editor/forms/EntryToolbar";
import { AppearancePresets } from "./editor/forms/AppearancePresets";
import { QuestSearch } from "./editor/QuestSearch";
import { closeContextMenu, ContextMenu, openContextMenu, useMenuLongPress } from "./editor/ContextMenu";
import { conditionSummary, listSummary, resourceName, rewardSummary } from "./editor/forms/summaries";
import { Dependencies } from "./editor/forms/Dependencies";
import { Appearance, IconGrid, IconUpload, shapeLabels } from "./editor/forms/Appearance";
import { FieldIssues } from "./editor/forms/FieldIssues";
import { Conditions, Rewards } from "./editor/forms/EntryCards";
import { BookBackgroundCard, ChapterBackgroundCard, PageBackgroundCard } from "./editor/forms/BackgroundCard";
import { Caption, Field } from "./editor/forms/Field";
import { publicUrl } from "./publicUrl";
import { uiText } from "./ui/siteLanguage";
import { DEFAULT_SIMULATION } from "./editor/guiLayout";
import { pageEdges } from "./schema/edges";
import { firstSafeCenter } from "./editor/safeArea";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal } from "./ui/Modal";
import JSZip from "jszip";
import { acceptsDrop, type TreeItem, type TreePosition } from "./store/outline";
import { BountyEditor, defaultBoardTitleKey } from "./editor/BountyEditor";
import { bountyArtConfig } from "./schema/bounty";
import { PackagePreview } from "./editor/PackagePreview";
import { STARTER_PAGE, WIDE_PAGE } from "./editor/editGeometry";
import { localized, nodeVisual, type PreviewMode } from "./editor/preview";
import { ACTIVE, CLAIMABLE, COMPLETE, LOCKED, TOAST_MAX_VISIBLE_DEFAULT, TOAST_MAX_VISIBLE_MAX, TOAST_MAX_VISIBLE_MIN, UNLOCK_WARNING, type ToastStyle } from "./export/contract";
import { buildPack } from "./export/mcaddon";
import { loadTemplate, fetchAsset } from "./export/loadTemplate";
import { exportGate, validate, type Issue } from "./schema/validate";
import { questDepMode, questShape, type Campaign, type Chapter, type ChapterGroup, type Quest } from "./schema/quest";
import { editorIconChoices } from "./skin/itemArt";
import { skinView } from "./skin/vanilla-icons";
import { useEditor } from "./store/editorStore";
import { newIdentity } from "./store/progressMode";
import { Tour, TourEntry } from "./editor/tour/Tour";
import { Workshop } from "./editor/tour/workshop";
import { newPracticeProject, resetEvent, supplyFile } from "./editor/tour/session";
import { demoFrame, loadDemo } from "./editor/tour/demo";

const PREVIEW: { id: PreviewMode; label: string }[] = [
  { id: "derived", label: "按依赖" },
  { id: LOCKED, label: "锁定" },
  { id: ACTIVE, label: "进行" },
  { id: CLAIMABLE, label: "可领" },
  { id: COMPLETE, label: "完成" },
  { id: "cooldown", label: "冷却中" },
];

export function App() {
  const boot = useEditor((state) => state.boot);
  const ready = useEditor((state) => state.ready);
  const [searching, setSearching] = useState(false);
  const siteLocale = useEditor((state) => state.siteLocale);
  useEffect(() => { document.documentElement.lang = siteLocale === "zh_CN" ? "zh-CN" : "en"; document.title = uiText("BTB 任务编辑器", siteLocale); }, [siteLocale]);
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
      setDemoStep(step);
    }, { signal: controller.signal });
    void loadDemo(controller.signal).catch(() => {
      if (!controller.signal.aborted) document.body.dataset.tourError = "true";
    });
    return () => controller.abort();
  }, [boot]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (demoFrame) return;
      if (document.querySelector(".modal-root[open], .editor-context-menu, .tour-dialog[open]")) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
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
      if (typing || (event.target instanceof Element && event.target.closest("[contenteditable=true]"))) return;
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
  if (!ready) return <div className="grid h-full place-items-center text-[var(--text)]">{uiText("正在恢复本地项目…")}</div>;
  if (demoFrame) return <div style={{ height: "100%" }} data-demo-step={demoStep} data-tour-epoch={epoch}>
    <Shell demoStep={demoStep} epoch={epoch} />
    {demoStep === "install" && <Workshop key={epoch} />}
  </div>;
  return <><Shell /><Tour />{searching && <QuestSearch close={() => setSearching(false)} />}</>;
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
    setAdvanced(demoStep !== "mode");
  }, [projectId, demoStep, epoch]);
  useLayoutEffect(() => {
    if (!demoStep || bountyOpen) return;
    const sectionId = demoStep === "collect" ? "conditions" : ["reward","choice","random","rarity"].includes(demoStep) ? "rewards" : ["item","block","icon"].includes(demoStep) ? "appearance" : "";
    for (const section of document.querySelectorAll<HTMLDetailsElement>(
      'details[data-tour="conditions"], details[data-tour="rewards"], details[data-tour="appearance"]'
    )) section.open = section.dataset.tour === sectionId;
  }, [demoStep, bountyOpen, epoch]);
  const corrupt = useEditor((state) => state.corrupt);
  const selection = useEditor((state) => state.selection);
  const display = useEditor((state) => state.display);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [tab, setTab] = useState<DetailsTab>("quest");
  const navigatingIssue = useRef(false);
  const [advanced, setAdvanced] = useState(() => localStorage.getItem("tzgq.advanced") !== "false");
  const issues = useIssues();
  const layout = useLayout();
  const touch = useTouch();
  const propertiesMode = usePropertiesMode();
  // Drawers only exist in the wide layout; portrait and compact have their own panels (spec mobile §4.1).
  const drawerMode = !demoFrame && layout === "wide" && propertiesMode === "drawer";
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
    if (display === "graph" && selection?.kind === "quest" && currentLayout() !== "wide") {
      setTab("quest");
      setPanel("details");
    }
  }, [display, selection]);
  useEffect(() => {
    const inspect = () => { setTab("quest"); setPanel("details"); setDrawerOpen(true); };
    const showBookBackground = () => { setTab("skin"); setPanel("details"); };
    window.addEventListener("tzgq:show-book-background", showBookBackground);
    window.addEventListener("tzgq:inspect-quest", inspect);
    return () => {
      window.removeEventListener("tzgq:inspect-quest", inspect);
      window.removeEventListener("tzgq:show-book-background", showBookBackground);
    };
  }, []);
  if (corrupt) return <Corrupt />;
  const jumpToIssue = (issue: Issue) => {
    setBountyOpen(issue.code.startsWith("bounty."));
    const field = issue.loc?.field;
    openDrawer();
    navigatingIssue.current = !!issue.loc;
    locateIssue(issue);
    if (field === "id" || field === "x" || field === "y") setAdvanced(true);
    setTab(field ? "quest" : "issues");
    setPanel("details");
    requestAnimationFrame(() => {
      const target = field && document.querySelector<HTMLElement>(`#details-panel [data-issue-field="${CSS.escape(field)}"]`);
      if (!target) {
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
  const toggle = (next: Panel) => setPanel((open) => open === next ? null : next);
  return (
    <div className="shell" data-layout={layout} data-touch={touch || undefined}>
      <ContextMenu />
      <TopBar epoch={epoch} demoStep={demoStep} issues={issues} advanced={advanced} setAdvanced={value => {
        setAdvanced(value);
        if (!demoFrame) localStorage.setItem("tzgq.advanced", String(value));
      }} showIssues={() => {
        const first = issues.find(issue => issue.severity === "error") ?? issues[0];
        if (first) jumpToIssue(first);
        else { setTab("issues"); setPanel("details"); openDrawer(); }
      }} />
      <nav className="mobile-panel-tabs" aria-label={uiText("编辑面板")}>
        <button aria-controls="tree-panel" aria-expanded={panel === "tree"} onClick={() => toggle("tree")}>{uiText("项目 / 章节")}</button>
        <button aria-controls="details-panel" aria-expanded={panel === "details"} onClick={() => toggle("details")}>{uiText("属性 / 校验")}</button>
      </nav>
      <div className="workspace" data-properties={drawerMode ? "drawer" : "docked"} data-drawer-open={drawerMode && drawerOpen}
        data-tree={treeDrawer ? "drawer" : undefined} data-tree-open={treeDrawer ? treeOpen : undefined}>
        <BottomPanel id="tree-panel" title={uiText("项目 / 章节")} open={panel === "tree"} onClose={() => setPanel(null)}>
          <Tree issues={issues} bountyOpen={bountyOpen} onBounty={() => { setBountyOpen(true); setTab("quest"); setPanel("details"); openDrawer(); setTreeOpen(false); }}
            onNavigate={(inspect) => { setBountyOpen(false); setTab("quest"); setPanel(inspect ? "details" : null); }} />
        </BottomPanel>
        <Center bountyOpen={bountyOpen} onBounty={setBountyOpen} />
        <BottomPanel id="details-panel" title={uiText("编辑面板")} open={panel === "details"} onClose={() => setPanel(null)}>
          <Aside bountyOpen={bountyOpen} onIssue={jumpToIssue} tab={tab} setTab={setTab} advanced={advanced} issues={issues} />
        </BottomPanel>
        {drawerMode && <button type="button" className="properties-drawer-handle" aria-controls="details-panel"
          aria-expanded={drawerOpen} aria-label={uiText("属性面板")} title={uiText("属性面板")} onClick={() => setDrawerOpen(open => !open)}>
          {drawerOpen ? "»" : "«"}
        </button>}
        {treeDrawer && <button type="button" className="tree-drawer-handle" aria-controls="tree-panel"
          aria-expanded={treeOpen} aria-label={uiText("项目 / 章节")} title={uiText("项目 / 章节")} onClick={() => setTreeOpen(open => !open)}>
          {treeOpen ? "«" : "»"}
        </button>}
        {layout === "portrait" && <PortraitSplit />}
      </div>
    </div>
  );
}

const SPLIT_KEYS = { row: "tzgq.portraitSplit", column: "tzgq.portraitColumns" } as const;
const SPLIT_DEFAULTS = { row: 0.42, column: 0.45 };
const readSplit = (axis: keyof typeof SPLIT_KEYS) => {
  const value = Number(localStorage.getItem(SPLIT_KEYS[axis]));
  return value >= 0.2 && value <= 0.8 ? value : SPLIT_DEFAULTS[axis];
};

/** Draggable dividers of the portrait layout: preview above, tree and properties side by side below (spec mobile §4.2). */
function PortraitSplit() {
  const [split, setSplit] = useState(() => ({ row: readSplit("row"), column: readSplit("column") }));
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
    aria-orientation={axis === "row" ? "horizontal" : "vertical"} aria-label={uiText(axis === "row" ? "调整预览高度" : "调整栏宽")}
    aria-valuenow={Math.round(split[axis] * 100)} aria-valuemin={20} aria-valuemax={80} tabIndex={0}
    onDoubleClick={() => { localStorage.removeItem(SPLIT_KEYS[axis]); setSplit(current => ({ ...current, [axis]: SPLIT_DEFAULTS[axis] })); }}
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
  return <>{divider("row")}{divider("column")}</>;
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
        <button className="ghost" onClick={onClose}>{uiText("收起")}</button>
      </div>
      {children}
    </section>
  );
}

function shortcut(keys: string) {
  const modifier = /Mac|iPhone|iPad/i.test(navigator.platform) ? "Command" : "Ctrl";
  return [modifier, ...keys.split(" ")].join(" + ");
}

const siteLanguages = [
  { id: "zh_CN", label: "简体中文" },
  { id: "en_US", label: "English" },
] as const;

function useTopbarMenus() {
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    const bar = header.current!;
    const opened = () => Array.from(bar.querySelectorAll<HTMLDetailsElement>("details.project-picker[open]"));
    const closeOutside = (target: Node) => {
      for (const menu of opened()) if (!menu.contains(target)) menu.open = false;
    };
    const pointer = (event: PointerEvent) => closeOutside(event.target as Node);
    // Native summary activation also dispatches click for Enter and Space.
    // toggle is deferred, so a late open event must not close a newer menu.
    const activate = (event: MouseEvent) => {
      const summary = (event.target as Element).closest(".project-picker > summary");
      if (summary) closeOutside(summary);
    };
    const toggle = (event: Event) => {
      const menu = event.target;
      if (!(menu instanceof HTMLDetailsElement) || !menu.matches(".project-picker")) return;
      if (!menu.open) menu.querySelectorAll<HTMLDetailsElement>("details[open]").forEach(child => { child.open = false; });
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      const menu = opened().at(-1);
      if (!menu) return;
      event.preventDefault();
      event.stopPropagation();
      menu.open = false;
      menu.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", pointer, true);
    document.addEventListener("keydown", key, true);
    bar.addEventListener("click", activate, true);
    bar.addEventListener("toggle", toggle, true);
    return () => {
      document.removeEventListener("pointerdown", pointer, true);
      document.removeEventListener("keydown", key, true);
      bar.removeEventListener("click", activate, true);
      bar.removeEventListener("toggle", toggle, true);
    };
  }, []);
  return header;
}

function TopBar({ issues, advanced, setAdvanced, showIssues, demoStep, epoch }: {
  epoch?: number;
  demoStep?: string;
  issues: Issue[]; advanced: boolean; setAdvanced: (value: boolean) => void; showIssues: () => void;
}) {
  const state = useEditor();
  const layout = useLayout();
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const [newName, setNewName] = useState("");
  const [template, setTemplate] = useState<"blank" | "sample">("blank");
  const blocking = issues.filter(issue => issue.severity === "error");
  const warningCount = issues.length - blocking.length;
  const save = state.saveStates[state.projectId ?? ""];
  const exportLabel = blocking.length ? blocking[0].message : uiText("导出附加包");
  const fileItems = (
        <div className="file-menu-items" data-tour="file">
          <div className="menu-group">
            <p className="menu-label">{uiText("我的项目")}</p>
            <Field label={uiText("重命名项目")} value={state.name} onCommit={state.setName} />
            {state.projects.map(project => {
              const duplicated = state.projects.filter(entry => entry.name === project.name).length > 1;
              const when = new Date(project.updatedAt).toLocaleString(state.siteLocale === "zh_CN" ? "zh-CN" : "en-US", { hour12: false, month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
              const current = project.id === state.projectId;
              return <button key={project.id} aria-current={current || undefined} onClick={event => {
                event.currentTarget.closest(".file-menu")?.removeAttribute("open");
                void state.selectProject(project.id);
              }}>{current ? "✓ " : ""}{project.name}{duplicated ? ` · ${when}` : ""}</button>;
            })}
          </div>
          <div className="menu-group">
            <button data-tour="new-project" onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); setTemplate("blank"); setNewName(""); setCreating(true); }}>{uiText("新建")}</button>
            <button onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); setTemplate("sample"); setNewName(""); setCreating(true); }}>{uiText("从示例模板开始")}</button>
            <button onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); void state.duplicate(); }}>{uiText("复制当前项目")}</button>
          </div>
          <div className="menu-group"><Backup epoch={epoch} /></div>
          <div className="menu-group"><MainPackImport key={state.projectId} step={demoStep} epoch={epoch} /></div>
          <div className="menu-group">
            <button disabled={!!blocking.length} title={exportLabel} onClick={() => setExporting(true)}>{uiText("导出附加包")}</button>
          </div>
          <div className="menu-group">
            <TourEntry />
            <button onClick={() => setShortcuts(true)}>{uiText("快捷键说明")}</button>
          </div>
          <div className="menu-group">
            <button className="danger" onClick={() => setDeleting(true)}>{uiText("删除当前项目")}</button>
          </div>
        </div>
  );
  const closeMenu = (event: React.MouseEvent) => event.currentTarget.closest("details")?.removeAttribute("open");
  const editorLevel = <div data-tour="mode" className="segments editor-level" role="group" aria-label={uiText("编辑模式")}>
    <button aria-pressed={!advanced} onClick={() => setAdvanced(false)}>{uiText("简易")}</button>
    <button data-tour="advanced" aria-pressed={advanced} onClick={() => setAdvanced(true)}>{uiText("高级")}</button>
  </div>;
  const viewItems = <><button onClick={event => { closeMenu(event); state.setDisplay("list"); }}>{uiText("列表")}</button>
    <StatusBarToggle /><PropertiesModeToggle /><ThemeSettings /></>;
  const header = useTopbarMenus();
  useLayoutEffect(() => {
    if (!demoStep) return;
    setCreating(false); setNewName(""); setExporting(false);
    const file = header.current?.querySelector('[data-tour="file"]')?.closest("details");
    header.current?.querySelectorAll("details").forEach(menu => {
      menu.open = menu === file ? ["create","backup","restore","main","append","addons"].includes(demoStep)
        : demoStep === "theme" && !!menu.querySelector('[data-tour="theme"]');
    });
  }, [demoStep, epoch, header]);
  const siteLanguage = <details data-tour="site-language" className="language-menu project-picker">
    <summary data-tour="language-toggle" className="site-language" title={uiText("选择网站语言")} role="button" aria-label={uiText("网站语言")}>
      {siteLanguages.find(item => item.id === state.siteLocale)?.label}
    </summary>
    <div>{siteLanguages.map(({ id, label }) =>
      <button data-tour={id !== state.siteLocale ? "other-language" : undefined} key={id} type="button" lang={id.replace("_", "-")} aria-pressed={state.siteLocale === id}
        onClick={event => {
          state.setSiteLocale(id);
          const menu = event.currentTarget.closest("details")!;
          menu.open = false;
          menu.querySelector("summary")?.focus();
        }}>
        <span aria-hidden="true">{state.siteLocale === id ? "✓" : ""}</span>{label}
      </button>)}</div>
  </details>;
  const saveText = uiText(save === "saving" ? "保存中" : save === "failed" ? "保存失败" : "已保存到本浏览器");
  const dialogs = <>
    {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    {creating && <Modal tour="project-form" title={uiText("新建项目")} onClose={() => setCreating(false)} onSubmit={() => {
      setCreating(false);
      if (demoFrame) newPracticeProject(newName.trim());
      else void state.createProject(newName.trim() || (template === "sample" ? uiText("实机对照样本", state.locale) : undefined), template);
    }} footer={<button data-tour="create-submit" className="modal-action" disabled={demoFrame && !newName.trim()}>{uiText("新建")}</button>}>
      <label className="field">{uiText("项目名")}<input data-tour="create-name" value={newName} onChange={event => setNewName(event.target.value)} /></label>
      <label className="field">{uiText("项目模板")}<select disabled={demoFrame} value={template} onChange={event => setTemplate(event.target.value === "sample" ? "sample" : "blank")}>
        <option value="blank">{uiText("空白")}</option><option value="sample">{uiText("示例模板")}</option>
      </select></label>
      {template === "sample" && <a className="ghost" href={publicUrl("downloads/tzgq-tree-preview.mcaddon")} download>{uiText("下载实机原包")}</a>}
    </Modal>}
    {shortcuts && <Modal title={uiText("快捷键说明")} onClose={() => setShortcuts(false)} onSubmit={() => setShortcuts(false)} footer={<button className="modal-action">{uiText("关闭")}</button>}>
      <dl className="shortcut-list">
        {([["撤销", shortcut("Z")], ["重做", shortcut("Shift Z")], ["导出备份 JSON", shortcut("S")], ["导入备份", shortcut("O")], ["复制节点", shortcut("C")],
          ["粘贴节点（保留内部依赖）", shortcut("V")], ["粘贴节点（不带依赖）", shortcut("Shift V")], ["删除", "Delete"], ["添加后继", "Tab"], ["查找任务", shortcut("F")], ["暂时显示任务和连线 ID", "Ctrl + Shift"]] as const)
          .map(([label, key]) => <div key={key}><dt>{uiText(label)}</dt><dd><kbd>{key}</kbd></dd></div>)}
      </dl>
    </Modal>}
    {deleting && <Modal title={uiText("删除项目")} onClose={() => setDeleting(false)} onSubmit={() => {
      setDeleting(false);
      void state.removeProject();
    }} footer={<button className="danger">{uiText("删除")}</button>}>
      <p>{uiText("确定删除这个项目？此操作不能撤销。")}</p>
    </Modal>}
  </>;
  // Phones and portrait tablets: everything on one row, the rest in "☰" (spec mobile §4.3).
  if (layout !== "wide") return (
    <header data-tour="topbar" ref={header} className="topbar topbar-compact">
      <strong className="wordmark">BTB</strong>
      <ToolIcon label={uiText("撤销")} icon="undo" onClick={state.undo} />
      <ToolIcon label={uiText("重做")} icon="redo" onClick={state.redo} />
      <span className="save-dot" role="status" data-save={save ?? "saved"} aria-label={saveText} title={saveText} />
      <span className="topbar-spacer" />
      <button className="issue-dot" data-issues={issues.length > 0} data-severity={blocking.length ? "error" : "warning"} onClick={showIssues}
        aria-label={issues.length ? `${blocking.length ? uiText("{n} 个待修复").replace("{n}", String(blocking.length)) : ""} ${warningCount ? uiText("{n} 条警告").replace("{n}", String(warningCount)) : ""}`.trim() : uiText("无问题")}>
        {issues.length ? (blocking.length || warningCount) : "✓"}
      </button>
      <button className="primary export-icon" disabled={!!blocking.length} aria-label={uiText("导出附加包")} title={exportLabel} onClick={() => setExporting(true)}>
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10" /></svg>
      </button>
      <details className="compact-menu project-picker">
        <summary aria-label={uiText("菜单")}>☰</summary>
        <div className="compact-menu-items">
          {fileItems}
          <div className="menu-group"><p className="menu-label">{uiText("编辑模式")}</p>{editorLevel}</div>
          <div className="menu-group"><p className="menu-label">{uiText("视图")}</p>{viewItems}</div>
          <div className="menu-group">{siteLanguage}</div>
        </div>
      </details>
      {dialogs}
    </header>
  );
  return (
    <header data-tour="topbar" ref={header} className="topbar">
      <strong className="wordmark">{uiText("BTB 任务编辑器")}</strong>
      <details className="file-menu project-picker">
        <summary data-tour="file-toggle">{uiText("文件")}</summary>
        {fileItems}
      </details>
      <ToolIcon label={uiText("撤销")} icon="undo" onClick={state.undo} />
      <ToolIcon label={uiText("重做")} icon="redo" onClick={state.redo} />
      <span className="save-status" role="status">{saveText}</span>
      {editorLevel}
      <div className="topbar-actions">
        <details className="view-menu project-picker"><summary>{uiText("视图")}</summary>
          <div>{viewItems}</div>
        </details>
        <button data-tour="validation" className="issue-count" data-issues={issues.length > 0} data-severity={blocking.length ? "error" : "warning"} onClick={showIssues}>
          {blocking.length > 0 && uiText("{n} 个待修复").replace("{n}", String(blocking.length))}
          {blocking.length > 0 && warningCount > 0 && " · "}
          {warningCount > 0 && uiText("{n} 条警告").replace("{n}", String(warningCount))}
          {!issues.length && uiText("无问题")}
        </button>
        <span title={exportLabel}><button data-tour="open-export" className="primary" disabled={!!blocking.length} onClick={() => setExporting(true)}>{uiText("导出附加包")}</button></span>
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

function Center({ bountyOpen, onBounty }: { bountyOpen: boolean; onBounty: (open: boolean) => void }) {
  const state = useEditor();
  const [simulation, setSimulation] = useState(DEFAULT_SIMULATION);
  const [zoom, setZoom] = useState<"fit" | "100" | "200">("fit");
  const [reference, setReference] = useState<string | null>(null);
  useEffect(() => () => { if (reference) URL.revokeObjectURL(reference); }, [reference]);
  return (
    <main className="canvas-col">
      <div className="canvas-tools">
        <div className="segments" role="group" aria-label={uiText("视图")}>
          <button aria-pressed={state.display === "graph"} onClick={() => state.setDisplay("graph")}>{uiText("编辑")}</button>
          <button data-tour="player-toggle" aria-pressed={state.display === "package"} onClick={() => state.setDisplay("package")}>{uiText("玩家视角")}</button>
        </div>
        {(!bountyOpen || state.config.bounty) && <select aria-label={uiText("缩放")} value={zoom} onChange={event => { state.resetView(); setZoom(event.target.value as typeof zoom); }}>
          <option value="fit">{uiText("适应")}</option><option value="100">100%</option><option value="200">200%</option>
        </select>}
        <label className="preview-locale"><span>{uiText("预览语言")}</span><select data-tour="preview-language" className="locale-picker" aria-label={uiText("预览语言")} title={uiText("预览语言")} value={state.locale} onChange={(event) => state.setLocale(event.target.value as "en_US" | "zh_CN")}>
          <option value="en_US">English</option><option value="zh_CN">中文</option>
        </select></label>
      </div>
      {!bountyOpen && state.display === "package" && <div className="canvas-secondary"><label>{uiText("模拟进度")} <select value={state.preview}
        onChange={event => state.setPreview(event.target.value as typeof state.preview)}>
        {PREVIEW.map(({ id, label }) => <option key={id} value={id}>{uiText(label)}</option>)}
      </select></label></div>}
      {state.placementMessage && <p role="status" className="editor-status">{uiText(state.placementMessage)}</p>}
      <div className="canvas-content">
        {bountyOpen && !state.config.bounty ? <p className="preview-message">{uiText("请在属性面板启用悬赏榜")}</p> :
          !bountyOpen && state.display === "list" ? <ListPreview /> : <PackagePreview reference={reference} zoom={zoom} bountyOpen={bountyOpen} onBounty={onBounty}
          simulation={simulation} setSimulation={setSimulation} referenceControls={<>
            <label className="ghost reference-picker">{uiText("参考底图")}<input type="file" accept="image/*" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file?.type.startsWith("image/")) setReference(URL.createObjectURL(file));
              event.target.value = "";
            }} /></label>
            {reference && <button onClick={() => setReference(null)}>{uiText("清除底图")}</button>}
          </>} />}
      </div>
      {!bountyOpen && state.display === "graph" && <div className="canvas-actionbar quest-actions">
        <QuestChainButtons id={state.selection?.kind === "quest" ? state.selection.id : undefined} />
      </div>}
    </main>
  );
}

function RowGenerator() {
  const [generator, setGenerator] = useState(false);
  const [row, setRow] = useState({ count: 5, ...firstSafeCenter });
  const [error, setError] = useState("");
  const generateChain = useEditor(state => state.generateChain);
  return <>
    <button className="ghost" onClick={() => { setError(""); setGenerator(true); }}>{uiText("生成整行")}</button>
      {generator && <Modal title={uiText("生成整行")} onClose={() => setGenerator(false)} onSubmit={() => {
        if (generateChain(row.count, "x", undefined, row)) setGenerator(false);
        else setError(uiText("当前位置放不下整行节点。请调整起点、数量或页面尺寸。"));
      }} footer={<button className="modal-action">{uiText("生成")}</button>}>
        {([["count", uiText("数量")], ["x", uiText("起点 X")], ["y", uiText("起点 Y")]] as const).map(([key, label]) => <label key={key} className="field">{label}
          <input type="number" required step="1" min={key === "count" ? 1 : 0} max={key === "count" ? 100 : 4096}
            value={row[key]} onChange={(event) => setRow({ ...row, [key]: event.target.valueAsNumber })} />
        </label>)}
        {error && <p role="alert">{error}</p>}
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
              <button className="w-full px-3 py-1 text-left text-[var(--muted)]" onClick={() => openPage(campaign.id, chapter.id, page.id)}>{uiText("页")} {page.id}</button>
              {campaign.quests.filter((quest) => quest.chapterId === chapter.id && quest.pageId === page.id).map((quest) => (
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
  return state.lang[state.locale]["pack.name"]?.trim() || state.identity?.name.trim() || state.name.trim() || "BTB Quests";
}

function PackTitle() {
  const state = useEditor();
  const title = currentPackName(state);
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) return <strong data-tour="project-name" tabIndex={0} role="button" title={uiText("双击编辑包名")}
    onDoubleClick={() => setDraft(title)}
    onKeyDown={event => {
      if (event.key === "Enter" || event.key === "F2" || event.key === " ") {
        event.preventDefault();
        setDraft(title);
      }
    }}>{title}</strong>;
  return <input data-tour="name-input" autoFocus className="tree-rename" aria-label={uiText("包名")} value={draft}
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
      // Keep the other language stable when export updates the legacy identity name.
      const other = state.locale === "zh_CN" ? "en_US" : "zh_CN";
      const lang = state.lang[other]["pack.name"]?.trim() ? state.lang : {
        ...state.lang, [other]: { ...state.lang[other], "pack.name": currentPackName({ ...state, locale: other }) },
      };
      state.setLang(state.locale, "pack.name", value, { config: state.config, lang });
    }} />;
}

function Tree({ issues, onNavigate, bountyOpen, onBounty }: {
  issues: Issue[]; onNavigate: (inspect: boolean) => void; bountyOpen: boolean; onBounty: () => void;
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
  const boardKey = state.config.bounty?.titleKey ?? defaultBoardTitleKey;
  const boardTitle = state.lang[state.locale][boardKey] || uiText("悬赏榜", state.locale);
  const renameInput = (rename: (title: string) => void) =>
    <input className="tree-rename" aria-label={uiText("重命名")} autoFocus value={name} onChange={event => setName(event.target.value)}
      onBlur={() => { if (name.trim()) rename(name.trim()); setRenaming(null); }}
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
          window.alert(uiText("无法移动，请检查任务依赖、重复 ID、已发布进度，并确保每个系列至少保留一章。"));
        } else if (target.kind === "group" && side === "inside") {
          setFoldedGroups(current => ({ ...current, [key]: false }));
        }
      },
    };
  }
  const entry = (kind: "campaign" | "chapter" | "page", parent: string, id: string, caption: string,
    activate: () => void, rename: (value: string) => void, active: boolean, icon?: string | null, count?: number, problems: Issue[] = []) => {
    const key = `${kind}/${parent}/${id}`;
    if (key === renaming) return renameInput(rename);
    const context = (x: number, y: number) => {
      if (kind === "campaign") return;
      const campaign = state.config.campaigns.find(entry => entry.id === parent.split("/")[0])!;
      const chapter = campaign.chapters.find(entry => entry.id === (kind === "page" ? parent.split("/")[1] : id))!;
      const siblings = kind === "chapter" ? [...campaign.chapters].sort((a, b) => a.order - b.order) : chapter.pages;
      const index = siblings.findIndex(entry => entry.id === id);
      openContextMenu(x, y, [
        { label: uiText("上移"), disabled: index === 0, run: () => { activate(); state.reorder(kind, id, siblings[index - 1].id); } },
        { label: uiText("下移"), disabled: index === siblings.length - 1, run: () => { activate(); state.reorder(kind, id, siblings[index + 1].id); } },
        { label: uiText("重命名"), run: () => { activate(); setName(caption); setRenaming(key); } },
        ...(kind === "chapter" ? [{ label: uiText("设置图标"), run: () => {
          activate();
          setIconPicker({ value: chapter.icon, choose: selected => state.setChapterIcon(id, selected) });
        } }, chapter.group ? { label: uiText("移出分组"), run: () => { activate(); state.setChapterGroup(id, undefined); } }
          : { label: uiText("新建分组并移入"), run: () => { activate(); newGroup(id); } }] : []),
        { label: uiText("删除"), disabled: siblings.length < 2, run: () => {
          const message = uiText("删除此条目及其中的任务？") + (state.progressModeLocked || state.frozenQuestIds.length
            ? "\n\n" + uiText("已发布的存档中这些任务的进度将失效。") : "");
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
    >{icon && <img draggable={false} className="tree-icon" src={icon} alt="" />}<span>{caption}</span>{count !== undefined && <small title={uiText("任务数")}>{count}</small>}<IssueBadge issues={problems} count /></button>;
  };
  const newGroup = (chapterId?: string) => {
    const id = state.addChapterGroup(uiText("新分组", state.locale), chapterId);
    if (!id) return;
    setName(uiText("新分组", state.locale));
    setRenaming(`group/${state.campaignId}/${id}`);
  };
  /** Sidebar group header in the tree: folds only here; its menu edits the group (chapter-sidebar.md §4). */
  const groupEntry = (campaign: Campaign, group: ChapterGroup) => {
    const key = `group/${campaign.id}/${group.id}`;
    const caption = localized(state.lang, state.locale, group.titleKey);
    if (key === renaming) return renameInput(title => state.setLang(state.locale, group.titleKey, title));
    const groups = campaign.chapterGroups ?? [];
    const index = groups.findIndex(entry => entry.id === group.id);
    const enter = () => { if (state.campaignId !== campaign.id) { const first = [...campaign.chapters].sort((a, b) => a.order - b.order)[0]; state.openPage(campaign.id, first.id, first.pages[0].id); } };
    const menu = (x: number, y: number) => openContextMenu(x, y, [
      { label: uiText("重命名"), run: () => { enter(); setName(localized(state.lang, state.locale, group.titleKey)); setRenaming(key); } },
      { label: uiText(group.collapsed ? "默认展开" : "默认折叠"), run: () => { enter(); state.updateChapterGroup(group.id, { collapsed: !group.collapsed }); } },
      { label: uiText("上移"), disabled: index === 0, run: () => { enter(); state.moveChapterGroup(group.id, -1); } },
      { label: uiText("下移"), disabled: index === groups.length - 1, run: () => { enter(); state.moveChapterGroup(group.id, 1); } },
      { label: uiText("删除分组"), run: () => { enter(); state.deleteChapterGroup(group.id); } },
    ]);
    const folded = foldedGroups[key] === true;
    return <button className="tree-entry tree-group" aria-expanded={!folded} aria-label={caption} title={caption}
      {...dragProps({ kind: "group", parent: campaign.id, id: group.id })}
      onDoubleClick={() => { setName(caption); setRenaming(key); }}
      onClick={() => { if (!press.suppressClick()) setFoldedGroups(current => ({ ...current, [key]: !folded })); }}
      onContextMenu={event => { event.preventDefault(); menu(event.clientX, event.clientY); }}
      onPointerDown={event => press.begin(event, menu)} onPointerMove={press.move} onPointerUp={press.clear} onPointerCancel={press.clear}>
      <span className="tree-group-caret" aria-hidden="true">{folded ? "▸" : "▾"}</span>
      <span>{caption}</span>
      {group.collapsed && <small title={uiText("游戏内默认折叠")}>{uiText("折叠")}</small>}
    </button>;
  };
  const go = (campaign: string, chapter: string, page: string, kind: "campaign" | "chapter" | "page") => {
    state.openPage(campaign, chapter, page);
    state.select({ kind });
  };
  const chapters = state.config.campaigns.flatMap(campaign => campaign.chapters);
  const quests = state.config.campaigns.flatMap(campaign => campaign.quests);
  const current = state.config.campaigns.find(campaign => campaign.id === state.campaignId)?.quests.filter(
    quest => quest.chapterId === state.chapterId && quest.pageId === state.pageId) ?? [];
  return <aside data-tour="tree" className="pack-col editor-tree">
    {iconPicker && <IconGrid value={iconPicker.value} close={() => setIconPicker(undefined)} choose={icon => {
      iconPicker.choose(icon);
      setIconPicker(undefined);
    }} />}
    <div className="project-card" data-issues={issues.length > 0}>
      <PackTitle key={state.projectId + state.locale} />
      <small>{chapters.length} {uiText("章")} · {chapters.flatMap(chapter => chapter.pages).length} {uiText("页")} · {quests.length} {uiText("项任务")}</small>
    </div>
    <div className="tree-tools">
      <button className="ghost" onClick={() => { state.addChapter(); state.select({ kind: "chapter" }); }}>+ {uiText("新章节")}</button>
      <button className="ghost" onClick={() => { state.addPage(); state.select({ kind: "page" }); }}>+ {uiText("新页面")}</button>
      <button className="ghost" onClick={() => newGroup(state.chapterId)} title={uiText("新建分组，并把当前章节放进去")}>+ {uiText("新分组")}</button>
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
              editorArtwork(chapter.icon, state.iconUrls, release, state.uploadedIconIds), undefined, issues.filter(({ loc }) => loc?.campaignId === campaign.id && loc.chapterId === chapter.id))}
            <div className="tree-children">{chapter.pages.map((page) => <div key={page.id}>
              {entry("page", `${campaign.id}/${chapter.id}`, page.id, page.id,
                () => go(campaign.id, chapter.id, page.id, "page"), (id) => state.rename("page", page.id, id),
                state.campaignId === campaign.id && state.chapterId === chapter.id && state.pageId === page.id,
                undefined,
                campaign.quests.filter(quest => quest.chapterId === chapter.id && quest.pageId === page.id).length,
                issues.filter(({ loc }) => loc?.campaignId === campaign.id && loc.chapterId === chapter.id && loc.pageId === page.id))}
            </div>)}</div>
          </div>;
      }
    })}
    {renaming === "bounty" ? renameInput(title => state.setLang(state.locale, boardKey, title)) :
      <button data-tour="bounty" type="button" className={`tree-entry ${bountyOpen ? "active" : ""}`} aria-current={bountyOpen} onClick={onBounty}
        onDoubleClick={() => { setName(boardTitle); setRenaming("bounty"); }}>
        <span>{boardTitle}</span><IssueBadge issues={issues.filter(issue => issue.code.startsWith("bounty."))} count />
      </button>}
    <section className="current-tasks">
      <h3>{uiText("当前页任务")}</h3>
      {current.length ? current.map(quest => <button className="tree-btn" key={quest.id}
        aria-current={state.selection?.kind === "quest" && state.selection.id === quest.id}
        onClick={() => {
          state.setDisplay("graph");
          state.select({ kind: "quest", id: quest.id });
          onNavigate(true);
          requestAnimationFrame(() => document.querySelector(`[data-quest="${CSS.escape(quest.id)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
        }}>{localized(state.lang, state.locale, quest.titleKey)}<IssueBadge issues={issues.filter(({ loc }) => loc?.campaignId === state.campaignId && loc.questId === quest.id)} /></button>) :
        <p>{uiText("添加任务后会出现在这里")}</p>}
    </section>
  </aside>;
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
  const warnings = issues.length - errors;
  const label = uiText("{errors} 项错误，{warnings} 项警告").replace("{errors}", String(errors)).replace("{warnings}", String(warnings));
  return <span className="outline-issues" title={label} aria-label={label}>
    {errors > 0 && <i className="tree-warning" data-severity="error" />}
    {warnings > 0 && <i className="tree-warning" data-severity="warning" />}
    {count && <small>{issues.length}</small>}
  </span>;
}

function Aside({ bountyOpen, tab, setTab, advanced, issues, onIssue }: { bountyOpen: boolean; onIssue: (issue: Issue) => void; tab: DetailsTab; setTab: (tab: DetailsTab) => void; advanced: boolean; issues: Issue[] }) {
  const prop = useRef<HTMLDivElement>(null);
  const projectId = useEditor(state => state.projectId);
  useEffect(() => { prop.current?.scrollTo({ top: 0 }); }, [bountyOpen]);
  const selectedQuest = useEditor((state) => state.selection?.kind === "quest" ? state.selection.id : null);
  useEffect(() => {
    if (tab === "quest" && selectedQuest && currentLayout() !== "wide") {
      prop.current?.scrollTo({ top: 0 });
    }
  }, [tab, selectedQuest]);
  const version = useEditor(state => state.identity?.version);
  const versionLocked = useEditor(state => state.progressModeLocked || Object.keys(state.lockedModes).length > 0);
  const errors = issues.filter((issue) => issue.severity === "error").length;
  return (
    <aside className="prop-col">
      <div className="prop-tabs">
        <button className={tab === "quest" ? "on" : ""} onClick={() => setTab("quest")}>{uiText("属性")}</button>
        <button className={tab === "issues" ? "on" : ""} onClick={() => setTab("issues")}>{uiText("校验")} {errors ? `(${errors})` : ""}</button>
        <button className={tab === "lang" ? "on" : ""} onClick={() => setTab("lang")}>{uiText("语言")}</button>
        <button className={tab === "skin" ? "on" : ""} onClick={() => setTab("skin")}>{uiText("皮肤")}</button>
      </div>
      <div className="prop" ref={prop} data-tour="properties" data-tab={tab}>
        {tab === "quest" && (bountyOpen ? <BountyEditor key={projectId} /> : <Inspector advanced={advanced} issues={issues} />)}
        {tab === "issues" && <Issues issues={issues} onIssue={onIssue} />}
        {tab === "lang" && <LangEditor />}
        {tab === "skin" && <SkinPanel />}
        <p className="next-version">{uiText("下次导出版本号")} {nextPackVersion(version, versionLocked).join(".")}</p>
      </div>
    </aside>
  );
}

function Inspector({ advanced, issues }: { advanced: boolean; issues: Issue[] }) {
  const state = useEditor();
  const [unlocking, setUnlocking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const campaign = state.config.campaigns.find(({ id }) => id === state.campaignId);
  const chapter = campaign?.chapters.find(({ id }) => id === state.chapterId);
  const page = chapter?.pages.find(({ id }) => id === state.pageId);
  if (!campaign || !chapter || !page) return null;
  const text = (key: string) => localized(state.lang, state.locale, key);
  const selection = state.selection;
  const quest = selection?.kind === "quest" ? campaign.quests.find(({ id }) => id === selection.id) : undefined;
  if (quest) return <FieldIssues.Provider value={issues.filter(({ loc }) => loc?.campaignId === campaign.id && loc.questId === quest.id)}><div className="inspector-quest">
    <QuestForm key={quest.id} quest={quest} campaignId={campaign.id} advanced={advanced} onChange={(patch) => state.updateQuest(quest.id, patch)} />
  </div></FieldIssues.Provider>;
  if (selection?.kind === "quests") return <div className="multi-tools">
    <p>{uiText("已选中 {n} 个节点").replace("{n}", String(selection.ids.length))}</p>
    {state.dragPreview?.kind === "nodes" && <>
      <output>Δx {state.dragPreview.delta.x}, Δy {state.dragPreview.delta.y}</output>
      {Object.entries(state.dragPreview.positions).map(([id, point]) => <fieldset key={id} className="multi-tools">
        <legend>{id}</legend>
        {(["x", "y"] as const).map(axis => <label className="field" key={axis}>{axis.toUpperCase()}
          <input readOnly value={point[axis]} />
        </label>)}
      </fieldset>)}
    </>}
    <AppearancePresets />
    {([["y", false, "横向对齐"], ["x", false, "纵向对齐"], ["x", true, "横向等距"], ["y", true, "纵向等距"]] as const)
      .map(([axis, distribute, label]) => <button key={label} className="ghost" onClick={() => {
        if (!state.arrangeNodes(axis, distribute)) state.notifyPlacement();
      }}>{uiText(label)}</button>)}
    <button className="ghost" onClick={state.copyNodes}>{uiText("复制节点")}</button>
    <button className="ghost" onClick={() => { if (!state.pasteNodes()) state.notifyPlacement(); }}>{uiText("粘贴节点")}</button>

  </div>;
  if (selection?.kind === "edge") {
    const edge = pageEdges(state.config, state.campaignId, state.chapterId, state.pageId)[selection.index];
    return <div>
    <p className="pack-label">{uiText("连线")}</p>
    {state.dragPreview?.kind === "waypoint" && state.dragPreview.edge === selection.index &&
      <div className="multi-tools">{(["x", "y"] as const).map(axis =>
        <label key={axis} className="field">{axis.toUpperCase()}<input readOnly value={state.dragPreview?.kind === "waypoint" ? state.dragPreview.point[axis] : ""} /></label>)}</div>}
    <label className="field">{uiText("路径类型")}
      <select value={edge?.route ?? (edge?.waypoints?.length ? "manual" : "tree")} onChange={event => {
        const route = event.target.value;
        if (route === "tree" || route === "diagonal" || route === "angled" || route === "orthogonal" || route === "manual") state.setEdgeRoute(selection.index, route);
      }}>
        <option value="diagonal">{uiText("45° 斜线")}</option><option value="angled">{uiText("多角度斜线")}</option>
        <option value="tree">{uiText("树状分支")}</option><option value="orthogonal">{uiText("直角折线")}</option><option value="manual">{uiText("手动路径")}</option>
      </select>
    </label>
    <p>{uiText("双击连线添加拐点并切换为手动路径，拖动白点调整。")}</p>
    <button className="danger" onClick={state.deleteSelection}>{uiText("删除连线")}</button>
  </div>;
  }
  if (selection?.kind === "chapter") return <>
    <p className="pack-label">{uiText("章节")}</p>
    <Field label={uiText("章节名称")} value={text(chapter.titleKey)} onCommit={(value) => state.setLang(state.locale, chapter.titleKey, value)} />
    <label className="field">{uiText("章节图标")}
      <input aria-label={uiText("章节图标")} list="icon-options" defaultValue={chapter.icon} key={chapter.id + chapter.icon} onBlur={(event) => state.setChapterIcon(chapter.id, event.target.value)} />
      <Caption text="显示在游戏的章节列表。" />
    </label>
    <label className="field">{uiText("分组")}
      <select aria-label={uiText("分组")} value={chapter.group ?? ""} onChange={event => {
        const value = event.target.value;
        if (value === "+") {
          const title = window.prompt(uiText("分组名称"), uiText("新分组", state.locale));
          if (title?.trim()) state.addChapterGroup(title.trim(), chapter.id);
          return;
        }
        state.setChapterGroup(chapter.id, value || undefined);
      }}>
        <option value="">{uiText("未分组")}</option>
        {(campaign.chapterGroups ?? []).map(group => <option key={group.id} value={group.id}>{text(group.titleKey)}</option>)}
        <option value="+">{uiText("新建分组…")}</option>
      </select>
      <Caption text="游戏侧栏里可折叠的章节组；未分组的章节排在最上面。" />
    </label>
    <FieldIssues.Provider value={issues.filter(issue => issue.loc?.campaignId === campaign.id && issue.loc.chapterId === chapter.id && !issue.loc.questId)}>
      <ChapterRequirements key={chapter.id} campaign={campaign} chapter={chapter} />
    </FieldIssues.Provider>
    <label className="field">{uiText("完成通知")}
      <select aria-label={uiText("完成通知")} value={chapter.completionToast ?? "inherit"} onChange={event => {
        const value = event.target.value;
        state.updateChapter(chapter.id, { completionToast: value === "on" || value === "off" ? value : undefined });
      }}>
        <option value="inherit">{uiText("跟随书本")}</option>
        <option value="on">{uiText("本章开启")}</option>
        <option value="off">{uiText("本章关闭")}</option>
      </select>
      <Caption text="跟随书本时使用导出设置中的完成通知开关。" />
    </label>
    <ChapterBackgroundCard key={chapter.id} chapterId={chapter.id} value={chapter.background} />
    <IconOptions />
  </>;
  if (selection?.kind === "campaign") return <>
    <p className="pack-label">{uiText("任务系列")}</p>
    <Field hint={uiText("显示在章节列表的分组标题。")} label={uiText("标题")} value={text(campaign.titleKey)} onCommit={(value) => state.setLang(state.locale, campaign.titleKey, value)} />
    {advanced && <details><SectionSummary label="技术" value={campaign.id} /><label className="field">{uiText("系列 ID")}<input aria-label={uiText("系列 ID")} readOnly value={campaign.id} /><Caption text="用于依赖和存档识别。" /></label>
    <label className="field">{uiText("进度模式")}
      <select aria-label={uiText("进度模式")} value={campaign.progressMode} onChange={(event) => setMessage(state.setProgress(event.target.value as "solo" | "team"))}>
        <option value="solo">{uiText("单人")}</option><option value="team">{uiText("队伍")}</option>
      </select>
      <Caption text="选择独立记录或队伍共享进度。" />
    </label>
    {message && <p role="alert">{message}</p>}
    {state.progressModeLocked && <button className="ghost" onClick={() => setUnlocking(true)}>{uiText("解锁进度模式")}</button>}
    {unlocking && <Unlock onClose={() => { setUnlocking(false); setMessage(null); }} />}
    </details>}
  </>;
  return <>
    <p className="pack-label">{uiText("页面")}</p>
    <PageBackgroundCard pageId={page.id} value={page.background} />
    <label className="field">{uiText("页面可见模式")}
      <select aria-label={uiText("页面可见模式")} value={page.visibilityMode ?? "all"} onChange={event => {
        state.setPageVisibilityMode(event.target.value as "all" | "lookahead");
      }}>
        <option value="all">{uiText("全部显示")}</option>
        <option value="lookahead">{uiText("前瞻")}</option>
      </select>
      <Caption text="前瞻模式仅显示已完成节点往后两层与无前置起点。" />
    </label>
    {advanced && <details><SectionSummary label="技术" value={`${page.id} · ${page.width}×${page.height}`} /><Field label={uiText("页面 ID")} value={page.id} onCommit={(value) => state.rename("page", page.id, value)} />
    <Field hint={uiText("页面横向可摆放节点的范围。")} label={uiText("宽度")} value={String(page.width)} onCommit={(value) => state.resizePage(Number(value), page.height)} />
    <Field hint={uiText("页面纵向可摆放节点的范围。")} label={uiText("高度")} value={String(page.height)} onCommit={(value) => state.resizePage(page.width, Number(value))} />
    <div className="multi-tools">
      <button className="ghost" onClick={state.tightenPage}>{uiText("收紧到内容")}</button>
      <button className="ghost" onClick={() => state.resizePage(STARTER_PAGE.width, STARTER_PAGE.height)}>{uiText("起步页 158×120")}</button>
      <button className="ghost" onClick={() => state.resizePage(WIDE_PAGE.width, WIDE_PAGE.height)}>{uiText("横向宽页 512×200")}</button>
    </div>
    </details>}
    {state.clipboard && <button className="ghost" onClick={() => { if (!state.pasteNodes()) state.notifyPlacement(); }}>{uiText("粘贴节点")}</button>}
  </>;
}

function QuestForm({ quest, campaignId, advanced, onChange }: { quest: Quest; campaignId: string; advanced: boolean; onChange: (patch: Partial<Quest>) => void }) {
  const campaign = useEditor(state => state.config.campaigns.find(entry => entry.id === campaignId));
  const drag = useEditor(state => state.dragPreview);
  const position = drag?.kind === "nodes" ? drag.positions[quest.id] ?? quest : quest;
  const locale = useEditor((state) => state.locale);
  const lang = useEditor((state) => state.lang);
  const setLang = useEditor((state) => state.setLang);
  const itemNames = useEditor(state => state.itemNames);
  const summaryContext = { locale, lang, itemNames };
  const title = localized(lang, locale, quest.titleKey);
  const icon = resourceName(quest.icon, "item", summaryContext);
  const appearance = uiText("{shape} · {icon}图标").replace("{shape}", uiText(shapeLabels[questShape(quest)])).replace("{icon}", () => icon);
  const mode = quest.depMode === "count" ? uiText("满足 {count} 个").replace("{count}", String(quest.depCount ?? 1)) :
    uiText(questDepMode(quest) === "all" ? "全部完成" : "任一完成");
  const dependency = quest.deps.length
    ? uiText("{count} 个，{mode}").replace("{count}", String(quest.deps.length)).replace("{mode}", () => mode)
    : uiText("无");
  return (
    <div className="space-y-2">
      <EntryToolbar quest={quest} onChange={onChange} />
    <details open><SectionSummary label="内容" value={title || uiText("无")} />
      <Field key={locale} debounce={500} hint={uiText("显示在任务详情的标题栏。")} label={uiText("标题")} value={localized(lang, locale, quest.titleKey)} onCommit={value => void useEditor.getState().setQuestTitle(quest.id, locale, value)} />
      <Field multiline field="description" hint={uiText("说明任务目标与背景。")} label={uiText("说明")} value={localized(lang, locale, quest.descriptionKey)} onCommit={(value) => setLang(locale, quest.descriptionKey, value)} />
      <label className="field-check"><input type="checkbox" checked={Boolean(quest.optional)}
        onChange={event => onChange({ optional: event.target.checked || undefined })} />
        <img src={publicUrl("skin/vanilla/trade_icon.png")} alt="" />
        <span>{uiText("可选任务")}</span></label>
      <label className="field">{uiText("可见性")}
        <select data-tour="visibility" aria-label={uiText("可见性")} value={quest.visibility ?? "visible"} onChange={event => {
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
        <img src={publicUrl("skin/vanilla/refresh_hover.png")} alt="" />
        <span>{uiText("可重复")}</span></label>
      {quest.repeatable && <div className="field-indent"><CooldownField key={quest.id} cooldownSec={quest.repeatable.cooldownSec}
        onChange={cooldownSec => onChange({ repeatable: { cooldownSec } })} /></div>}
      <label className="field-check"><input type="checkbox" checked={Boolean(quest.autoClaim)}
        onChange={event => onChange({ autoClaim: event.target.checked || undefined })} />
        <span>{uiText("自动领奖")}</span></label>
      </details>
      <details><SectionSummary label="依赖" value={dependency} /><Dependencies quest={quest} onChange={onChange} /></details>
      <details data-tour="conditions"><SectionSummary label="条件" value={listSummary(quest.conditions, entry => conditionSummary(entry, summaryContext), locale)} /><Conditions advanced={advanced} quest={quest} onChange={onChange} /></details>
      <details data-tour="rewards"><SectionSummary label="奖励" value={listSummary(quest.rewards, entry => rewardSummary(entry, summaryContext), locale)} /><Rewards advanced={advanced} quest={quest} onChange={onChange} /></details>
      <details data-tour="appearance"><SectionSummary label="外观" value={appearance} />
      <Appearance quest={quest} onChange={onChange} />
      {advanced && <label className="field">{uiText("底框大小")}
        <input type="number" min={16} max={96} step={1} key={quest.frameSize ?? 34} defaultValue={quest.frameSize ?? 34}
          onBlur={event => {
            const size = event.currentTarget.valueAsNumber;
            if (event.currentTarget.validity.valid && Number.isInteger(size) && size !== (quest.frameSize ?? 34)) onChange({ frameSize: size });
            else event.currentTarget.value = String(quest.frameSize ?? 34);
          }} />
        <small className="field-hint">{uiText("以 GUI 单位调整节点的显示尺寸。")}</small>
      </label>}

      </details>
      {advanced && <details><SectionSummary label="技术" value={`${quest.id} · ${position.x}, ${position.y}`} />
      <Field field="id" label="ID" value={quest.id} onCommit={(value) => useEditor.getState().rename("quest", quest.id, value)} />
      {campaign && quest.id.length > questIdLimit(campaign) && <button className="ghost" type="button"
        onClick={() => void useEditor.getState().shortenQuestId(quest.id)}>{uiText("缩短任务 ID")}</button>}
      <Field field="x" label="X" value={String(position.x)} onCommit={(value) => onChange({ x: Number(value) })} />
      <Field field="y" label="Y" value={String(position.y)} onCommit={(value) => onChange({ y: Number(value) })} />
      {quest.conditions.map((entry, index) => <div key={entry.id} className="condition-technical">
        <Field label={uiText("条件 {n} ID").replace("{n}", String(index + 1))} value={entry.id}
          onCommit={id => useEditor.getState().rename("condition", entry.id, id, quest.id)} />
        {entry.textKey && <label className="field">{uiText("显示文字键")}<input readOnly value={entry.textKey} /></label>}
      </div>)}
      <p className="text-xs" style={{ color: "var(--muted)" }}>{uiText("键")} {quest.titleKey}</p>
      <p className="text-xs" style={{ color: "var(--muted)" }}>{uiText("系列")} {campaignId}</p></details>}
      <div className="quest-actions">
        <QuestChainButtons id={quest.id} />
        <button className="ghost" title={`${shortcut("C")} / ${shortcut("V")}`} onClick={() => {
          const state = useEditor.getState();
          state.copyNodes();
          if (!state.pasteNodes()) state.notifyPlacement();
        }}>{uiText("复制")}</button>
        <button className="danger" title="Delete" onClick={() => useEditor.getState().deleteSelection()}>{uiText("删除")}</button>
      </div>
    </div>
  );
}

function SectionSummary({ label, value }: { label: string; value: string }) {
  return <summary><span className="section-summary">
    <span>{uiText(label)}</span><span className="section-summary-value" title={value}>{value}</span>
  </span></summary>;
}

function QuestChainButtons({ id }: { id?: string }) {
  const add = (axis: "x" | "y") => {
    const state = useEditor.getState();
    if (id && !state.generateChain(1, axis, id)) state.notifyPlacement();
  };
  return <>
    <button className="ghost" disabled={!id} title="Tab" onClick={() => add("x")}>+ {uiText("后继")}</button>
    <button className="ghost" disabled={!id} title="Shift + Tab" onClick={() => add("y")}>+ {uiText("分支")}</button>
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
  if (!loc?.questId && loc?.field === "requires") state.select({ kind: "chapter" });
  if (loc?.questId) state.select({ kind: "quest", id: loc.questId });
  if (loc?.edgeIndex !== undefined) state.select({ kind: "edge", index: loc.edgeIndex });
}

function Issues({ issues, onIssue }: { issues: Issue[]; onIssue: (issue: Issue) => void }) {
  if (!issues.length) return <p className="text-[var(--muted)]">{uiText("没有问题。")}</p>;
  const ordered = [...issues.filter(issue => issue.severity === "error"), ...issues.filter(issue => issue.severity === "warning")];
  return <ul className="space-y-2 issues-list">{ordered.map((issue, index) => (
    <li key={`${issue.code}-${index}`}><button className="text-left" onClick={() => onIssue(issue)}>
      <span className={issue.severity === "error" ? "text-[var(--error)]" : "text-[var(--warning)]"}>{uiText(issue.severity === "error" ? "错误" : "警告")}</span> {issue.message}
    </button>
    {issue.code === "id.keylength" && issue.loc?.questId && <button className="ghost" type="button" onClick={() => {
      locateIssue(issue);
      void useEditor.getState().shortenQuestId(issue.loc!.questId!);
    }}>{uiText("缩短任务 ID")}</button>}</li>
  ))}</ul>;
}

function LangEditor() {
  const { lang, locale, setLang } = useEditor();
  const keys = [...new Set([...Object.keys(lang.en_US), ...Object.keys(lang.zh_CN)])].sort();
  return <div className="space-y-2">
    <p className="field-hint">{uiText("预览语言")} · {locale === "zh_CN" ? "中文" : "English"}</p>
    {keys.map(key => <Field key={`${locale}-${key}`} label={key} value={lang[locale][key] ?? ""} onCommit={value => setLang(locale, key, value)} />)}
  </div>;
}

function SkinPanel() {
  const edgeWidth = useEditor(state => state.edgeWidth);
  const bookTarget = useEditor(state => state.bookTarget);
  const setBookTarget = useEditor(state => state.setBookTarget);
  const setEdgeWidth = useEditor(state => state.setEdgeWidth);
  const skinId = useEditor((state) => state.skinId);
  const setSkin = useEditor((state) => state.setSkin);
  const importBlobs = useEditor((state) => state.importBlobs);
  return (
    <div className="space-y-3">
      <label className="field">{uiText("目标设备")}
        <select value={bookTarget.kind} onChange={event => {
          const kind = event.target.value;
          setBookTarget(kind === "custom" ? { kind, width: 360, height: 170 } : { kind: kind === "phone" ? "phone" : "desktop" });
        }}>
          <option value="desktop">{uiText("电脑")}</option>
          <option value="phone">{uiText("手机")}（360×170）</option>
          <option value="custom">{uiText("自定义")}</option>
        </select>
      </label>
      {bookTarget.kind === "desktop" && <p className="text-xs text-[var(--muted)]">{uiText("电脑端最大画布 512×292，以默认界面缩放为准；调大界面缩放后可见范围会变小。")}</p>}
      {bookTarget.kind === "custom" && (["width", "height"] as const).map(axis =>
        <Field key={axis} label={uiText(axis === "width" ? "画布宽度" : "画布高度")} value={String(bookTarget[axis])} onCommit={value => {
          const number = Number(value);
          if (Number.isFinite(number)) setBookTarget({ ...bookTarget, [axis]: Math.max(80, Math.min(1024, Math.round(number))) });
        }} />)}
      <label className="field">{uiText("连线粗细")}
        <select value={edgeWidth} onChange={event => setEdgeWidth(Number(event.target.value) as typeof edgeWidth)}>
          <option value={4}>{uiText("细")}（4）</option><option value={6}>{uiText("中")}（6）</option><option value={8}>{uiText("粗")}（8）</option>
        </select>
      </label>
      <label className="block">{uiText("皮肤")}
        <select data-tour="skin" aria-label={uiText("皮肤")} className="mt-1 w-full px-2 py-1" value={skinId} onChange={(event) => setSkin(event.target.value as SkinId)}>
          <option value="adrift">{uiText("默认")}</option>
          <option value="btb">{uiText("BTB 极简")}</option>
        </select>
      </label>
      <p className="text-xs text-[var(--muted)]">{uiText("窗口、圆环和物品图是内置的。导入图片只替换对应图标，不需要资源包。")}</p>
      <BookBackgroundCard />
      <div className="flex flex-wrap gap-2">
        <label className="ghost">{uiText("导入 zip")}
          <input className="hidden" type="file" accept=".zip,.mcaddon,.mcpack" onChange={(event) => void importZip(event.target.files?.[0], importBlobs)} />
        </label>
        <label className="ghost">{uiText("导入文件夹")}
          <input className="hidden" type="file" multiple onChange={(event) => void importDirectory(event.target.files, importBlobs)} {...{ webkitdirectory: "", directory: "" }} />
        </label>
      </div>
      <IconUpload standalone onSelect={icon => {
        const state = useEditor.getState();
        if (state.selection?.kind === "quest") state.updateQuest(state.selection.id, { icon });
      }} />
    </div>
  );
}

function IconOptions() {
  const release = useReleaseArt();
  const icons = useMemo(() => [...new Set([...editorIconChoices(), ...releaseItemIconIds(release)])], [release]);
  return (
    <datalist id="icon-options">
      {icons.map((icon) => <option key={icon} value={icon} />)}
    </datalist>
  );
}

function nextPackVersion(current: [number, number, number] | undefined, published: boolean) {
  if (!current) return [1, 0, 0];
  return published ? [current[0], current[1], current[2] + 1] : current;
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const state = useEditor();
  const name = currentPackName(state);
  const [version, setVersion] = useState(() => nextPackVersion(state.identity?.version, state.progressModeLocked || Object.keys(state.lockedModes).length > 0).join("."));
  const { grantStarterBook, setGrantStarterBook, animateIconSequences, setAnimateIconSequences } = state;
  const [toastStyle, setToastStyle] = useState<ToastStyle>("auto");
  const [toastMaxVisible, setToastMaxVisible] = useState<number>(TOAST_MAX_VISIBLE_DEFAULT);
  const [copyImportedTextures, setCopyImportedTextures] = useState(false);
  const [includeMainPackDependencies, setIncludeMainPackDependencies] = useState(false);
  const mainPacks = requiredMainPacks(usedImportedResources(bountyArtConfig(state.config), state.importedResources, state.uploadedIconIds).values());
  const [confirmOver, setConfirmOver] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const release = useMemo(() => loadPackReleaseIcons(state.config, state.uploadedIconIds), [state.config, state.uploadedIconIds]);
  const [art, setArt] = useState<Awaited<typeof release>>();
  useEffect(() => {
    let canceled = false;
    setArt(undefined);
    void release.then(result => { if (!canceled) setArt(result); });
    return () => { canceled = true; };
  }, [release]);
  const releaseIndex = useReleaseArt();
  const skin = skinView(state.skinId, Object.keys(state.iconUrls), releaseItemIconIds(releaseIndex));
  const issues = validate(state.config, { siteLocale: state.siteLocale, lang: state.lang, itemNames: state.itemNames, bookTarget: state.bookTarget, edgeWidth: state.edgeWidth, skin, progressModeLocked: state.progressModeLocked, lockedModes: state.lockedModes, backgrounds: new Map(Object.entries(state.backgroundFiles)) });
  const gate = exportGate(issues, confirmOver);
  const over = issues.filter((issue) => issue.code === "budget.nodes" || issue.code === "budget.edges");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  return (
    <Modal tour="export" title={uiText("导出 .mcaddon")} onClose={onClose} busy={busy}
      onSubmit={() => { if (!demoFrame && gate.ok && (!warnings.length || confirmOver)) void runExport(name, version, confirmOver, grantStarterBook, animateIconSequences, toastStyle, toastMaxVisible, release, setMessage, setBusy, { copyImportedTextures, includeMainPackDependencies }); }}
      footer={<button className="modal-action" disabled={demoFrame || !gate.ok || busy || (warnings.length > 0 && !confirmOver)}>{busy ? uiText("打包中…") : uiText("下载")}</button>}
    >
      <label className="mb-2 block">{uiText("版本")} <input className="mt-1 w-full px-2 py-1" value={version} onChange={(event) => setVersion(event.target.value)} /></label>
      <label className="mb-2 block">{uiText("皮肤")}
        <select aria-label={uiText("皮肤")} value={state.skinId} onChange={event => state.setSkin(event.target.value as SkinId)}>
          <option value="adrift">{uiText("默认")}</option>
          <option value="btb">{uiText("BTB 极简")}</option>
        </select>
      </label>
      <label className="mb-2 block">{uiText("完成通知样式")}
        <select aria-label={uiText("完成通知样式")} value={toastStyle} onChange={event => setToastStyle(event.target.value as ToastStyle)}>
          <option value="auto">{uiText("自动")}</option>
          <option value="btb">{uiText("BTB 自带")}</option>
          <option value="wupo">{uiText("主包")}</option>
          <option value="ba">BedrockAdvancements</option>
        </select>
      </label>
      <label className="mb-2 block">{uiText("同时显示的通知数")}
        <select aria-label={uiText("同时显示的通知数")} value={toastMaxVisible} onChange={event => setToastMaxVisible(Number(event.target.value))}>
          {Array.from({ length: TOAST_MAX_VISIBLE_MAX - TOAST_MAX_VISIBLE_MIN + 1 }, (_, i) => TOAST_MAX_VISIBLE_MIN + i).map(n => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
        <span className="ml-2 text-xs opacity-75">{uiText("最多 5 个，超出的依次排队")}</span>
      </label>
      <label className="modal-check"><input type="checkbox" checked={grantStarterBook}
        onChange={event => setGrantStarterBook(event.target.checked)} />{uiText("开局赠送任务书")}</label>
      <label className="modal-check"><input type="checkbox" checked={animateIconSequences}
        onChange={event => setAnimateIconSequences(event.target.checked)} />{uiText("多变种实体轮播")}</label>
      {mainPacks.length > 0 && <fieldset className="mb-3">
        <legend>{uiText("需要同时安装的主包")}</legend>
        <ul>{mainPacks.map(pack => <li key={pack.uuid ?? pack.name}>{pack.name}{pack.version && ` · ${pack.version.join(".")}`}</li>)}</ul>
        <label className="modal-check"><input type="checkbox" checked={copyImportedTextures}
          onChange={event => setCopyImportedTextures(event.target.checked)} />{uiText("把用到的贴图全部复制进本包")}</label>
        <label className="modal-check"><input type="checkbox" checked={includeMainPackDependencies}
          disabled={!mainPacks.some(pack => pack.uuid && pack.version)}
          onChange={event => setIncludeMainPackDependencies(event.target.checked)} />{uiText("把主包写入 manifest 依赖")}</label>
      </fieldset>}
      {art && <p role="status">{iconPackSummary(art.icons.size, art.bytes)}
        {art.unavailable && <><br />{uiText(art.icons.size ? "部分立体图标不可用，使用平面贴图" : "立体图标不可用，使用平面贴图")}</>}</p>}
      {over.length > 0 && (
        <div className="mb-3 rounded border border-amber-700 p-2">
          <p className="mb-2">{uiText("超限页面：")}</p>
          <ul className="mb-2 list-disc pl-4">{over.map((issue) => <li key={issue.message}>{issue.loc?.chapterId}/{issue.loc?.pageId}：{issue.message}</li>)}</ul>
          <label className="modal-check"><input type="checkbox" checked={confirmOver} onChange={(event) => setConfirmOver(event.target.checked)} />{uiText("我知道超限，仍然导出")}</label>
        </div>
      )}
      {warnings.length > 0 && !over.length && <label className="modal-check">
        <input type="checkbox" checked={confirmOver} onChange={event => setConfirmOver(event.target.checked)} />
        {uiText("确认带警告导出")} ({warnings.length})
      </label>}
      {issues.some((issue) => issue.severity === "error") && <ul className="mb-3 text-[var(--error)]">{issues.filter((issue) => issue.severity === "error").map((issue) => <li key={issue.message}>{issue.message}</li>)}</ul>}
      {message && <p className="mb-3 whitespace-pre-wrap text-[var(--error)]">{message}</p>}
    </Modal>
  );
}

function Unlock({ onClose }: { onClose: () => void }) {
  const [armed, setArmed] = useState(false);
  const unlockModes = useEditor((state) => state.unlockModes);
  return (
    <Modal title={uiText("解锁进度模式")} onClose={onClose}
      onSubmit={() => { if (armed) { unlockModes(); onClose(); } }}
      footer={<button className="modal-action" disabled={!armed}>{uiText("仍然解锁")}</button>}
    >
      <p className="mb-3">{UNLOCK_WARNING}</p>
      <label className="modal-check"><input type="checkbox" checked={armed} onChange={(event) => setArmed(event.target.checked)} />{uiText("我已阅读，确认解锁")}</label>
    </Modal>
  );
}

function Corrupt() {
  const corruptReason = useEditor(state => state.corruptReason);
  const downloadCorrupt = useEditor((state) => state.downloadCorrupt);
  return (
    <div className="mx-auto max-w-lg p-8">
      <h1 className="mb-2 text-xl">{uiText("本地项目读不出来")}</h1>
      <p className="mb-4 text-[var(--text)]">{uiText("损坏的记录没有被覆盖。可以先把原始数据下载下来。")}</p>
      {corruptReason && <pre className="mb-3 whitespace-pre-wrap" role="alert">{corruptReason}</pre>}
      <button className="primary px-3 py-2" onClick={downloadCorrupt}>{uiText("导出原始数据")}</button>
    </div>
  );
}

function MainPackImport({ step, epoch }: { step?: string; epoch?: number }) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  useLayoutEffect(() => { if (epoch) { setExpanded(false); setStatus(""); } }, [epoch]);
  const [main, ...addons] = useEditor(state => state.packFiles);
  const count = useEditor(state => Object.keys(state.itemNames).length);
  const hasEntities = useEditor(state => Object.keys(state.importedResources).some(key => key.startsWith("entity:")));
  const importMainPack = useEditor(state => state.importMainPack);
  async function load(event: React.ChangeEvent<HTMLInputElement>, append = false) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    if (main && !append && !window.confirm(uiText("更换主包会替换当前主包及所有附属资源，是否继续？"))) return;
    setBusy(true);
    setStatus(uiText(append ? "正在读取附属…" : "正在读取主包…"));
    try {
      const imported = await importMainPack(files, append);
      if (!append) setExpanded(false);
      const entities = Object.values(useEditor.getState().importedResources).some(resource => resource.kind === "entity");
      setStatus(uiText(entities ? "已识别 {n} 项资源" : "已识别 {n} 项物品或方块").replace("{n}", String(imported)));
    } catch (error) {
      setStatus(`${uiText(append ? "附属读取失败" : "主包读取失败")} · ${errorMessage(error)}`);
    } finally { setBusy(false); }
  }
  function packInput(kind: "main" | "append") {
    const append = kind === "append";
    const label = <label data-tour={kind + "-file"} className="tree-btn">{uiText(append ? "追加附属" : "导入主包")}
      <input className="sr-only" type="file" multiple={append} accept=".mcaddon,.mcpack,.zip" disabled={busy}
        onChange={event => load(event, append)} />
    </label>;
    if (step !== kind) return label;
    return <div data-tour={kind + "-source"} className="flex">
      {label}
      <button type="button" className="ghost" data-tour="sample" disabled={busy}
        onClick={event => void supplyFile(event.currentTarget.parentElement!.querySelector("input")!)}>
        {uiText("使用示例")}
      </button>
    </div>;
  }
  return <div data-tour="catalog" className="pack-catalog-import">
    {packInput("main")}
    <label className="tree-btn">{uiText("导入主包文件夹")}
      <input className="sr-only" type="file" {...{ webkitdirectory: "" }} disabled={busy} onChange={event => load(event)} />
    </label>
    {main && <>
      <small>{uiText("主包 · {name}").replace("{name}", () => main)}</small>
      <div className="addon-actions">
        {packInput("append")}
        <button data-tour="addon-toggle" type="button" aria-label={uiText("已启用的附属包")} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {addons.length} {expanded ? "◂" : "▸"}
        </button>
      </div>
      {expanded && <section data-tour="addon-list" className="addon-list">
        <strong>{uiText("已启用的附属包")}</strong>
        {addons.length ? <ul>{addons.map(name => <li key={name}>{name}</li>)}</ul> : <small>{uiText("暂无附属包")}</small>}
      </section>}
    </>}
    {(status || count > 0) && <small role="status">{status || uiText(hasEntities ? "已识别 {n} 项资源" : "已识别 {n} 项物品或方块").replace("{n}", String(count))}</small>}
  </div>;
}

function Backup({ epoch }: { epoch?: number }) {
  useLayoutEffect(() => { if (epoch) { setFile(null); setImporting(false); setMessage(""); } }, [epoch]);
  const restoreProject = useEditor((state) => state.restoreProject);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  return (
    <>
      <button data-tour="backup-export" className="ghost backup-start" disabled={busy} onClick={async event => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        setBusy(true);
        setMessage("");
        try {
          await exportBackup();
        } catch (error) {
          setMessage(`${uiText("备份失败")} · ${errorMessage(error)}`);
        } finally {
          setBusy(false);
        }
      }}>{uiText("导出备份 JSON")} <kbd>{shortcut("S")}</kbd></button>
      <button data-tour="backup-import" className="ghost backup-import" disabled={busy} onClick={event => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        setMessage("");
        setFile(null);
        setImporting(true);
      }} aria-label={uiText("导入备份")}>{uiText("导入备份")} <kbd>{shortcut("O")}</kbd></button>
      {importing && <Modal title={uiText("导入备份")} onClose={() => { setImporting(false); setMessage(""); }} busy={busy}
        onSubmit={async () => {
          if (!file) return;
          setBusy(true);
          setMessage("");
          try {
            await restoreProject(await file.text());
            setImporting(false);
          } catch (error) {
            setMessage(`${uiText("导入失败，原备份已保留")} · ${errorMessage(error)}`);
          } finally {
            setBusy(false);
          }
        }}
        footer={<button data-tour="backup-confirm" className="modal-action" disabled={!file || busy}>{busy ? uiText("导入中…") : uiText("导入")}</button>}
      >
        <label data-tour="backup-file" className="field">{uiText("备份文件")}
          <span className="ghost">{uiText("选择文件")} · {file?.name || uiText("未选择文件")}</span>
          <input className="sr-only" type="file" accept=".json,application/json" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </label>
        {message && <p role="alert">{message}</p>}
      </Modal>}
      {!importing && message && <span role="alert" title={message}>{message}</span>}
    </>
  );
}

async function exportBackup() {
  const json = await useEditor.getState().backupProject();
  downloadFile(new Blob([json], { type: "application/json" }), "tzgq-project.json");
}

function downloadFile(blob: Blob, filename: string) {
  if (demoFrame) return;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function errorMessage(error: unknown) {
  return uiText(error instanceof Error ? error.message : String(error));
}

function useIssues(): Issue[] {
  const siteLocale = useEditor(state => state.siteLocale);
  const config = useEditor((state) => state.config);
  const lang = useEditor((state) => state.lang);
  const progressModeLocked = useEditor((state) => state.progressModeLocked);
  const lockedModes = useEditor((state) => state.lockedModes);
  const skinId = useEditor((state) => state.skinId);
  const iconUrls = useEditor((state) => state.iconUrls);
  const itemNames = useEditor(state => state.itemNames);
  const bookTarget = useEditor(state => state.bookTarget);
  const edgeWidth = useEditor(state => state.edgeWidth);
  const backgroundFiles = useEditor(state => state.backgroundFiles);
  const release = useReleaseArt();
  return useMemo(() => validate(config, { siteLocale, lang, itemNames, bookTarget, edgeWidth, skin: skinView(skinId, Object.keys(iconUrls), releaseItemIconIds(release)), progressModeLocked, lockedModes, backgrounds: new Map(Object.entries(backgroundFiles)) }),
    [config, siteLocale, lang, itemNames, bookTarget, edgeWidth, skinId, iconUrls, progressModeLocked, lockedModes, backgroundFiles, release]);
}

function iconPackSummary(count: number, bytes: number) {
  return uiText("立体图标 {count} 张，共 {bytes} 字节").replace("{count}", String(count)).replace("{bytes}", String(bytes));
}

async function runExport(name: string, versionText: string, confirmOverLimit: boolean, grantStarterBook: boolean, animateIconSequences: boolean, toastStyle: ToastStyle, toastMaxVisible: number, release: ReturnType<typeof loadPackReleaseIcons>, setMessage: (value: string) => void, setBusy: (value: boolean) => void, importOptions: { copyImportedTextures: boolean; includeMainPackDependencies: boolean }) {
  const state = useEditor.getState();
  const parts = versionText.split(".").map((part) => Number(part));
  if (parts.length !== 3 || parts.some((part) => !Number.isSafeInteger(part) || part < 0)) {
    setMessage(uiText("版本要写成 1.0.0 这样的三个整数"));
    return;
  }
  if (state.identity && (state.progressModeLocked || Object.keys(state.lockedModes).length)) {
    const index = parts.findIndex((part, i) => part !== state.identity!.version[i]);
    if (index < 0 || parts[index] < state.identity.version[index]) {
      setMessage(uiText("导出版本必须高于上次发布的版本。"));
      return;
    }
  }
  setBusy(true);
  try {
    const identity = { ...(state.identity ?? newIdentity(name)), name, version: parts as [number, number, number] };
    const [template, uploads, art] = await Promise.all([loadTemplate(), state.readUploads(), release]);
    const result = await buildPack({
      siteLocale: state.siteLocale,
      config: state.config,
      edgeWidth: state.edgeWidth,
      bookTarget: state.bookTarget,
      lang: state.lang,
      itemNames: state.itemNames,
      importedResources: state.importedResources,
      ...importOptions,
      identity,
      skin: skinView(state.skinId, Object.keys(state.iconUrls)),
      template,
      uploads,
      releaseIcons: art.icons,
      releaseIconSequences: art.iconSequences,
      animateIconSequences,
      uploadedIconIds: state.uploadedIconIds,
      loadFrame: fetchAsset,
      confirmOverLimit,
      grantStarterBook,
      backgrounds: new Map(Object.entries(state.backgroundFiles)),
      toastStyle,
      toastMaxVisible,
      progressModeLocked: state.progressModeLocked,
      lockedModes: state.lockedModes,
    });
    if (useEditor.getState().projectId === state.projectId) {
      state.noteIdentity(identity);
      state.noteExported();
    }
    downloadFile(new Blob([result.bytes], { type: "application/octet-stream" }), `${name}.mcaddon`);
    const { total, shared, graph, detail, warning, averageDetail, maxDetail, components } = result.uiStats;
    const omitted = result.omittedQuestButtons.map(({ campaignId, chapterId, pageId, questId }) =>
      `${campaignId}/${chapterId}/${pageId} · ${questId}`);
    const mainPacks = result.packDependencies.length ? `\n${uiText("需要同时安装的主包")}\n` +
      result.packDependencies.map(pack => `${pack.name}${pack.version ? ` · ${pack.version.join(".")}` : ""}`).join("\n") : "";
    const clipping = omitted.length ? `\n${uiText("超出画布，导出仅保留图像的任务")}:\n${omitted.join("\n")}` : "";
    if (state.siteLocale === "en_US") {
      const breakdown = Object.entries(components).map(([key, bytes]) => `${key} ${(bytes / total * 100).toFixed(1)}%`).join(" · ");
      setMessage(`${iconPackSummary(result.iconStats.count, result.iconStats.bytes)}\nExport complete. chest_screen.json uses ${total} bytes (${shared} shared, ${graph} graph, ${detail} details). Average detail size is ${averageDetail} bytes, maximum ${maxDetail} bytes.\nComponents: ${breakdown}.${warning ? " Size reached 1 MiB. Test loading on the target device." : ""}${clipping}${mainPacks}`);
    } else setMessage(`${iconPackSummary(result.iconStats.count, result.iconStats.bytes)}\n导出完成。chest_screen.json 共 ${total} 字节（共享 ${shared}，任务图 ${graph}，详情 ${detail}）。每项详情平均 ${averageDetail}，最大 ${maxDetail} 字节。\n组件占比 ${Object.entries(components).map(([name, bytes]) => `${name} ${(bytes / total * 100).toFixed(1)}%`).join(" · ")}。${warning ? "已达到 1 MiB 提示阈值，设备载入上限待实测。" : ""}${clipping}${mainPacks}`);
  } catch (error) {
    setMessage(errorMessage(error));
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
