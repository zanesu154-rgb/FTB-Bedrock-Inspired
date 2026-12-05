import { ItemPicker } from "./editor/ItemPicker";
import { publicUrl } from "./publicUrl";
import { uiText } from "./ui/siteLanguage";
import { DEFAULT_SIMULATION } from "./editor/guiLayout";
import { pageEdges } from "./schema/edges";
import { firstSafeCenter } from "./editor/safeArea";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Modal } from "./ui/Modal";
import JSZip from "jszip";
import { PackagePreview } from "./editor/PackagePreview";
import { STARTER_PAGE, WIDE_PAGE } from "./editor/editGeometry";
import { localized, nodeVisual } from "./editor/preview";
import { ACTIVE, CLAIMABLE, COMPLETE, LOCKED, UNLOCK_WARNING, type QuestState } from "./export/contract";
import { buildPack } from "./export/mcaddon";
import { loadTemplate, fetchAsset } from "./export/loadTemplate";
import { exportGate, validate, type Issue } from "./schema/validate";
import { shapes, questDepMode, questShape, type Condition, type Quest } from "./schema/quest";
import { editorIconChoices, shownIcon } from "./skin/itemArt";
import { skinView } from "./skin/vanilla-icons";
import { isUploadIconId } from "./skin/uploads";
import { useEditor } from "./store/editorStore";
import { newIdentity } from "./store/progressMode";

const PREVIEW: { id: "derived" | QuestState; label: string }[] = [
  { id: "derived", label: "按依赖" },
  { id: LOCKED, label: "锁定" },
  { id: ACTIVE, label: "进行" },
  { id: CLAIMABLE, label: "可领" },
  { id: COMPLETE, label: "完成" },
];

export function App() {
  const boot = useEditor((state) => state.boot);
  const ready = useEditor((state) => state.ready);
  const siteLocale = useEditor((state) => state.siteLocale);
  useEffect(() => { document.documentElement.lang = siteLocale === "zh_CN" ? "zh-CN" : "en"; }, [siteLocale]);
  useEffect(() => { void boot(); }, [boot]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (document.querySelector(".modal-root[open]")) return;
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
          if (!store.pasteNodes()) store.notifyPlacement();
          return;
        }
      }
      if (store.display !== "graph") return;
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
  if (!ready) return <div className="grid h-full place-items-center text-stone-300">{uiText("正在恢复本地项目…")}</div>;
  return <Shell />;
}

type Panel = "tree" | "details";
type DetailsTab = "quest" | "issues" | "lang" | "skin";

function Shell() {
  const corrupt = useEditor((state) => state.corrupt);
  const selection = useEditor((state) => state.selection);
  const display = useEditor((state) => state.display);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [tab, setTab] = useState<DetailsTab>("quest");
  const navigatingIssue = useRef(false);
  const [advanced, setAdvanced] = useState(() => localStorage.getItem("tzgq.advanced") !== "false");
  const issues = useIssues();
  useEffect(() => {
    if (navigatingIssue.current) { navigatingIssue.current = false; return; }
    if (display === "graph" && selection?.kind === "quest" && window.matchMedia("(max-width: 900px)").matches) {
      setTab("quest");
      setPanel("details");
    }
  }, [display, selection]);
  if (corrupt) return <Corrupt />;
  const toggle = (next: Panel) => setPanel((open) => open === next ? null : next);
  return (
    <div className="shell">
      <TopBar issues={issues} advanced={advanced} setAdvanced={value => {
        setAdvanced(value);
        localStorage.setItem("tzgq.advanced", String(value));
      }} showIssues={() => {
        const first = issues.find(issue => issue.severity === "error") ?? issues[0];
        if (first?.loc) { navigatingIssue.current = true; locateIssue(first); }
        setTab("issues");
        setPanel("details");
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".issues-list button")?.focus());
      }} />
      <nav className="mobile-panel-tabs" aria-label={uiText("编辑面板")}>
        <button aria-controls="tree-panel" aria-expanded={panel === "tree"} onClick={() => toggle("tree")}>{uiText("项目 / 章节")}</button>
        <button aria-controls="details-panel" aria-expanded={panel === "details"} onClick={() => toggle("details")}>{uiText("属性 / 校验")}</button>
      </nav>
      <div className="workspace">
        <BottomPanel id="tree-panel" title={uiText("项目 / 章节")} open={panel === "tree"} onClose={() => setPanel(null)}>
          <Tree issues={issues} onNavigate={(inspect) => { setTab("quest"); setPanel(inspect ? "details" : null); }} />
        </BottomPanel>
        <Center />
        <BottomPanel id="details-panel" title={uiText("编辑面板")} open={panel === "details"} onClose={() => setPanel(null)}>
          <Aside tab={tab} setTab={setTab} advanced={advanced} issues={issues} />
        </BottomPanel>
      </div>
    </div>
  );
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

function TopBar({ issues, advanced, setAdvanced, showIssues }: {
  issues: Issue[]; advanced: boolean; setAdvanced: (value: boolean) => void; showIssues: () => void;
}) {
  const state = useEditor();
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
  return (
    <header className="topbar">
      <strong className="wordmark">TZGQ</strong>
      <details className="file-menu project-picker">
        <summary>{uiText("文件")}</summary>
        <div className="file-menu-items">
          <details>
            <summary>{uiText("我的项目")}</summary>
            <Field label={uiText("重命名项目")} value={state.name} onCommit={state.setName} />
            {state.projects.map(project => <button key={project.id} className="tree-btn" aria-current={project.id === state.projectId}
              onClick={event => {
                event.currentTarget.closest(".file-menu")?.removeAttribute("open");
                void state.selectProject(project.id);
              }}>{project.name}</button>)}
          </details>
          <button className="tree-btn" onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); setTemplate("blank"); setNewName(""); setCreating(true); }}>{uiText("新建")}</button>
          <button className="tree-btn" onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); void state.duplicate(); }}>{uiText("复制")}</button>
          <button className="tree-btn" onClick={() => setDeleting(true)}>{uiText("删除")}</button>
          <button className="tree-btn" onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); setTemplate("sample"); setNewName(""); setCreating(true); }}>{uiText("从示例模板开始")}</button>
          <MainPackImport />
          <Backup />
          <button className="tree-btn" disabled={!!blocking.length} title={exportLabel} onClick={() => setExporting(true)}>{uiText("导出附加包")}</button>
          <button className="tree-btn" onClick={() => setShortcuts(true)}>{uiText("快捷键说明")}</button>
        </div>
      </details>
      <ToolIcon label={uiText("撤销")} icon="undo" onClick={state.undo} />
      <ToolIcon label={uiText("重做")} icon="redo" onClick={state.redo} />
      <span className="save-status" role="status">{uiText(save === "saving" ? "保存中" : save === "failed" ? "保存失败" : "已保存到本浏览器")}</span>
      <div className="segments editor-level" role="group" aria-label={uiText("编辑模式")}>
        <button aria-pressed={!advanced} onClick={() => setAdvanced(false)}>{uiText("简易")}</button>
        <button aria-pressed={advanced} onClick={() => setAdvanced(true)}>{uiText("高级")}</button>
      </div>
      <div className="topbar-actions">
        <details className="view-menu project-picker"><summary>{uiText("视图")}</summary>
          <div><button onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); state.setDisplay("list"); }}>{uiText("列表")}</button></div>
        </details>
        <button className="issue-count" data-issues={issues.length > 0} data-severity={blocking.length ? "error" : "warning"} onClick={showIssues}>
          {blocking.length > 0 && uiText("{n} 个待修复").replace("{n}", String(blocking.length))}
          {blocking.length > 0 && warningCount > 0 && " · "}
          {warningCount > 0 && uiText("{n} 条警告").replace("{n}", String(warningCount))}
          {!issues.length && uiText("无问题")}
        </button>
        <span title={exportLabel}><button className="primary" disabled={!!blocking.length} onClick={() => setExporting(true)}>{uiText("导出附加包")}</button></span>
        <button type="button" className="ghost site-language" aria-label={uiText("网站语言")}
          onClick={() => state.setSiteLocale(state.siteLocale === "zh_CN" ? "en_US" : "zh_CN")}>
          {state.siteLocale === "zh_CN" ? "English" : "中文"}
        </button>
      </div>
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
      {creating && <Modal title={uiText("新建项目")} onClose={() => setCreating(false)} onSubmit={() => {
        setCreating(false);
        void state.createProject(newName.trim() || (template === "sample" ? "实机对照样本" : undefined), template);
      }} footer={<button className="modal-action">{uiText("新建")}</button>}>
        <label className="field">{uiText("项目名")}<input value={newName} onChange={event => setNewName(event.target.value)} /></label>
        <label className="field">{uiText("项目模板")}<select value={template} onChange={event => setTemplate(event.target.value === "sample" ? "sample" : "blank")}>
          <option value="blank">{uiText("空白")}</option><option value="sample">{uiText("示例模板")}</option>
        </select></label>
        {template === "sample" && <a className="ghost" href={publicUrl("downloads/tzgq-tree-preview.mcaddon")} download>{uiText("下载实机原包")}</a>}
      </Modal>}
      {shortcuts && <Modal title={uiText("快捷键说明")} onClose={() => setShortcuts(false)} onSubmit={() => setShortcuts(false)} footer={<button className="modal-action">{uiText("关闭")}</button>}>
        <dl className="shortcut-list">
          {([["撤销", shortcut("Z")], ["重做", shortcut("Shift Z")], ["导出备份 JSON", shortcut("S")], ["导入备份", shortcut("O")], ["复制节点", shortcut("C")],
            ["粘贴节点", shortcut("V")], ["删除", "Delete"], ["添加后继", "Tab"]] as const)
            .map(([label, key]) => <div key={key}><dt>{uiText(label)}</dt><dd><kbd>{key}</kbd></dd></div>)}
        </dl>
      </Modal>}
      {deleting && <Modal title={uiText("删除项目")} onClose={() => setDeleting(false)} onSubmit={() => {
        setDeleting(false);
        void state.removeProject();
      }} footer={<button className="modal-action">{uiText("删除")}</button>}>
        <p>{uiText("确定删除这个项目？此操作不能撤销。")}</p>
      </Modal>}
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

function Center() {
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
          <button aria-pressed={state.display === "package"} onClick={() => state.setDisplay("package")}>{uiText("玩家视角")}</button>
        </div>
        <select aria-label={uiText("缩放")} value={zoom} onChange={event => { state.resetView(); setZoom(event.target.value as typeof zoom); }}>
          <option value="fit">{uiText("适应")}</option><option value="100">100%</option><option value="200">200%</option>
        </select>
        <label className="preview-locale"><span>{uiText("预览语言")}</span><select className="locale-picker" aria-label={uiText("预览语言")} title={uiText("预览语言")} value={state.locale} onChange={(event) => state.setLocale(event.target.value as "en_US" | "zh_CN")}>
          <option value="en_US">English</option><option value="zh_CN">中文</option>
        </select></label>
      </div>
      {state.display === "package" && <div className="canvas-secondary"><label>{uiText("模拟进度")} <select value={state.preview}
        onChange={event => state.setPreview(event.target.value as typeof state.preview)}>
        {PREVIEW.map(({ id, label }) => <option key={id} value={id}>{uiText(label)}</option>)}
      </select></label></div>}
      {state.placementMessage && <p role="status" className="editor-status">{state.placementMessage}</p>}
      <div className="canvas-content">
        {state.display === "list" ? <ListPreview /> : <PackagePreview reference={reference} zoom={zoom}
          simulation={simulation} setSimulation={setSimulation} referenceControls={<>
            <label className="ghost reference-picker">{uiText("参考底图")}<input type="file" accept="image/*" onChange={(event) => {
              const file = event.target.files?.[0];
              if (file?.type.startsWith("image/")) setReference(URL.createObjectURL(file));
              event.target.value = "";
            }} /></label>
            {reference && <button onClick={() => setReference(null)}>{uiText("清除底图")}</button>}
          </>} />}
      </div>
    </main>
  );
}

function RowGenerator() {
  const [generator, setGenerator] = useState(false);
  const [row, setRow] = useState({ count: 5, ...firstSafeCenter });
  const [error, setError] = useState("");
  const generateChain = useEditor(state => state.generateChain);
  return <>
    <button className="ghost" onClick={() => { setError(""); setGenerator(true); }}>{uiText("整行生成")}</button>
      {generator && <Modal title={uiText("整行生成")} onClose={() => setGenerator(false)} onSubmit={() => {
        if (generateChain(row.count, "x", undefined, row)) setGenerator(false);
        else setError("当前位置放不下整行节点。请调整起点、数量或页面尺寸。");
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
          <h3 className="mb-2 text-stone-300">{localized(lang, locale, chapter.titleKey)}</h3>
          {chapter.pages.map((page) => (
            <div key={page.id} className="mb-2 rounded border border-stone-700">
              <button className="w-full px-3 py-1 text-left text-stone-400" onClick={() => openPage(campaign.id, chapter.id, page.id)}>页 {page.id}</button>
              {campaign.quests.filter((quest) => quest.chapterId === chapter.id && quest.pageId === page.id).map((quest) => (
                <button key={quest.id} className="flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-stone-800" onClick={() => { openPage(campaign.id, chapter.id, page.id); select({ kind: "quest", id: quest.id }); }}>
                  <span className="w-12 text-xs text-stone-500">{nodeVisual(preview, quest.deps)}</span>
                  <span>{localized(lang, locale, quest.titleKey)}<small className="block text-stone-400">{localized(lang, locale, quest.descriptionKey)}</small></span>
                </button>
              ))}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

function Tree({ issues, onNavigate }: { issues: Issue[]; onNavigate: (inspect: boolean) => void }) {
  const state = useEditor();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const dragged = useRef<{ kind: "campaign" | "chapter" | "page"; parent: string; id: string } | null>(null);
  const entry = (kind: "campaign" | "chapter" | "page", parent: string, id: string, caption: string,
    activate: () => void, rename: (value: string) => void, active: boolean, icon?: string | null, count?: number, flagged = false, renameCaption = caption) => {
    const key = `${kind}/${parent}/${id}`;
    if (key === renaming) return <input className="tree-rename" aria-label={uiText("重命名")} autoFocus value={name} onChange={(event) => setName(event.target.value)}
      onBlur={() => { if (name.trim()) rename(name.trim()); setRenaming(null); }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setRenaming(null);
      }} />;
    return <button aria-label={caption} className={`tree-entry ${active ? "active" : ""}`} title={caption}
      draggable onDragStart={(event) => { dragged.current = { kind, parent, id }; event.dataTransfer.setData("text/plain", id); }}
      onDragEnd={() => { dragged.current = null; }}
      onDragOver={(event) => {
        if (dragged.current?.kind === kind && dragged.current.parent === parent) event.preventDefault();
      }}
      onDrop={(event) => {
        event.preventDefault();
        const source = dragged.current;
        if (!source || source.kind !== kind || source.parent !== parent) return;
        activate();
        state.reorder(kind, source.id, id);
        dragged.current = null;
      }}
      onClick={(event) => { activate(); if (event.detail <= 1) onNavigate(true); }}
      onDoubleClick={() => { setName(renameCaption); setRenaming(key); }}
    >{icon && <img className="tree-icon" src={icon} alt="" />}<span>{caption}</span>{count !== undefined && <small title={uiText("任务数")}>{count}</small>}{flagged && <i className="tree-warning" title={uiText("本页有校验问题")} />}</button>;
  };
  const go = (campaign: string, chapter: string, page: string, kind: "campaign" | "chapter" | "page") => {
    state.openPage(campaign, chapter, page);
    state.select({ kind });
  };
  const chapters = state.config.campaigns.flatMap(campaign => campaign.chapters);
  const quests = state.config.campaigns.flatMap(campaign => campaign.quests);
  const current = state.config.campaigns.find(campaign => campaign.id === state.campaignId)?.quests.filter(
    quest => quest.chapterId === state.chapterId && quest.pageId === state.pageId) ?? [];
  return <aside className="pack-col editor-tree">
    <div className="project-card" data-issues={issues.length > 0}>
      <strong>{state.name}</strong>
      <small>{chapters.length} {uiText("章")} · {chapters.flatMap(chapter => chapter.pages).length} {uiText("页")} · {quests.length} {uiText("项任务")}</small>
    </div>
    <div className="tree-tools">
      <button className="ghost" onClick={() => { state.addChapter(); state.select({ kind: "chapter" }); }}>+ {uiText("新章节")}</button>
      <button className="ghost" onClick={() => { state.addPage(); state.select({ kind: "page" }); }}>+ {uiText("新页面")}</button>
      {state.display === "graph" && <RowGenerator />}
    </div>
    {state.config.campaigns.map((campaign) => {
      const chapters = [...campaign.chapters].sort((a, b) => a.order - b.order);
      const first = chapters[0];
      return <div key={campaign.id} className="tree-campaign">
        {entry("campaign", "", campaign.id, localized(state.lang, state.locale, campaign.titleKey),
          () => go(campaign.id, first.id, first.pages[0].id, "campaign"), (title) => state.setLang(state.editLocale, campaign.titleKey, title),
          state.campaignId === campaign.id && state.selection?.kind === "campaign", undefined, undefined, false,
          localized(state.lang, state.editLocale, campaign.titleKey))}
        <div className="tree-children">
          {chapters.map((chapter) => <div key={chapter.id}>
            {entry("chapter", campaign.id, chapter.id, localized(state.lang, state.locale, chapter.titleKey),
              () => go(campaign.id, chapter.id, chapter.pages[0].id, "chapter"), (title) => state.setLang(state.editLocale, chapter.titleKey, title),
              state.campaignId === campaign.id && state.chapterId === chapter.id && state.selection?.kind === "chapter",
              shownIcon(chapter.icon, state.iconUrls[chapter.icon]), undefined, false,
              localized(state.lang, state.editLocale, chapter.titleKey))}
            <div className="tree-children">{chapter.pages.map((page) => <div key={page.id}>
              {entry("page", `${campaign.id}/${chapter.id}`, page.id, page.id,
                () => go(campaign.id, chapter.id, page.id, "page"), (id) => state.rename("page", page.id, id),
                state.campaignId === campaign.id && state.chapterId === chapter.id && state.pageId === page.id, undefined,
                campaign.quests.filter(quest => quest.chapterId === chapter.id && quest.pageId === page.id).length,
                issues.some(({ loc }) => loc?.campaignId === campaign.id && loc.chapterId === chapter.id && loc.pageId === page.id))}
            </div>)}</div>
          </div>)}
        </div>
      </div>;
    })}
    <section className="current-tasks">
      <h3>{uiText("当前页任务")}</h3>
      {current.length ? current.map(quest => <button className="tree-btn" key={quest.id}
        aria-current={state.selection?.kind === "quest" && state.selection.id === quest.id}
        onClick={() => {
          state.setDisplay("graph");
          state.select({ kind: "quest", id: quest.id });
          onNavigate(true);
          requestAnimationFrame(() => document.querySelector(`[data-quest="${CSS.escape(quest.id)}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" }));
        }}>{localized(state.lang, state.locale, quest.titleKey)}</button>) :
        <p>{uiText("添加任务后会出现在这里")}</p>}
    </section>
  </aside>;
}

function Aside({ tab, setTab, advanced, issues }: { tab: DetailsTab; setTab: (tab: DetailsTab) => void; advanced: boolean; issues: Issue[] }) {
  const prop = useRef<HTMLDivElement>(null);
  const selectedQuest = useEditor((state) => state.selection?.kind === "quest" ? state.selection.id : null);
  useEffect(() => {
    if (tab === "quest" && selectedQuest && window.matchMedia("(max-width: 900px)").matches) {
      prop.current?.scrollTo({ top: 0 });
    }
  }, [tab, selectedQuest]);
  const version = useEditor(state => state.identity?.version);
  const errors = issues.filter((issue) => issue.severity === "error").length;
  return (
    <aside className="prop-col">
      <div className="prop-tabs">
        <button className={tab === "quest" ? "on" : ""} onClick={() => setTab("quest")}>{uiText("属性")}</button>
        <button className={tab === "issues" ? "on" : ""} onClick={() => setTab("issues")}>{uiText("校验")} {errors ? `(${errors})` : ""}</button>
        <button className={tab === "lang" ? "on" : ""} onClick={() => setTab("lang")}>{uiText("语言")}</button>
        <button className={tab === "skin" ? "on" : ""} onClick={() => setTab("skin")}>{uiText("皮肤")}</button>
      </div>
      <div className="prop" ref={prop}>
        {tab === "quest" && <Inspector advanced={advanced} />}
        {tab === "issues" && <Issues issues={issues} />}
        {tab === "lang" && <LangEditor />}
        {tab === "skin" && <SkinPanel />}
        <p className="next-version">{uiText("下次导出版本号")} {(version ?? [1, 0, 0]).join(".")}</p>
      </div>
    </aside>
  );
}

function Inspector({ advanced }: { advanced: boolean }) {
  const state = useEditor();
  const [unlocking, setUnlocking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const campaign = state.config.campaigns.find(({ id }) => id === state.campaignId);
  const chapter = campaign?.chapters.find(({ id }) => id === state.chapterId);
  const page = chapter?.pages.find(({ id }) => id === state.pageId);
  if (!campaign || !chapter || !page) return null;
  const text = (key: string) => localized(state.lang, state.editLocale, key);
  const selection = state.selection;
  const quest = selection?.kind === "quest" ? campaign.quests.find(({ id }) => id === selection.id) : undefined;
  if (quest) return <div className="inspector-quest">
    <QuestForm key={quest.id} quest={quest} quests={campaign.quests} campaignId={campaign.id} advanced={advanced} onChange={(patch) => state.updateQuest(quest.id, patch)} />
  </div>;
  if (selection?.kind === "quests") return <div className="multi-tools">
    <p>已选中 {selection.ids.length} 个节点</p>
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
    <button className="ghost" onClick={state.deleteSelection}>{uiText("删除连线")}</button>
  </div>;
  }
  if (selection?.kind === "chapter") return <>
    <p className="pack-label">{uiText("章节")}</p>
    <Field label={uiText("章节名称")} value={text(chapter.titleKey)} onCommit={(value) => state.setLang(state.editLocale, chapter.titleKey, value)} />
    <label className="field">{uiText("章节图标")}
      <input aria-label={uiText("章节图标")} list="icon-options" defaultValue={chapter.icon} key={chapter.id + chapter.icon} onBlur={(event) => state.setChapterIcon(chapter.id, event.target.value)} />
      <Caption text="显示在游戏的章节列表。" />
    </label>
    <IconOptions />
  </>;
  if (selection?.kind === "campaign") return <>
    <p className="pack-label">{uiText("任务系列")}</p>
    <Field hint={uiText("显示在章节列表的分组标题。")} label={uiText("标题")} value={text(campaign.titleKey)} onCommit={(value) => state.setLang(state.editLocale, campaign.titleKey, value)} />
    {advanced && <details><summary>{uiText("技术")}</summary><label className="field">{uiText("系列 ID")}<input aria-label={uiText("系列 ID")} readOnly value={campaign.id} /><Caption text="用于依赖和存档识别。" /></label>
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
    {advanced && <details><summary>{uiText("技术")}</summary><Field label={uiText("页面 ID")} value={page.id} onCommit={(value) => state.rename("page", page.id, value)} />
    <Field hint={uiText("页面横向可摆放节点的范围。")} label={uiText("宽度")} value={String(page.width)} onCommit={(value) => state.resizePage(Number(value), page.height)} />
    <Field hint={uiText("页面纵向可摆放节点的范围。")} label={uiText("高度")} value={String(page.height)} onCommit={(value) => state.resizePage(page.width, Number(value))} />
    <div className="multi-tools">
      <button className="ghost" onClick={() => state.resizePage(STARTER_PAGE.width, STARTER_PAGE.height)}>{uiText("起步页 158×120")}</button>
      <button className="ghost" onClick={() => state.resizePage(WIDE_PAGE.width, WIDE_PAGE.height)}>{uiText("横向宽页 512×200")}</button>
    </div>
    </details>}
    {state.clipboard && <button className="ghost" onClick={() => { if (!state.pasteNodes()) state.notifyPlacement(); }}>{uiText("粘贴节点")}</button>}
  </>;
}

function QuestForm({ quest, quests, campaignId, advanced, onChange }: { quest: Quest; quests: Quest[]; campaignId: string; advanced: boolean; onChange: (patch: Partial<Quest>) => void }) {
  const clipboard = useEditor((state) => state.clipboard);
  const locale = useEditor((state) => state.editLocale);
  const lang = useEditor((state) => state.lang);
  const setLang = useEditor((state) => state.setLang);
  return (
    <div className="space-y-2">
      <details open><summary>{uiText("内容")}</summary>
      <Field hint={uiText("显示在任务详情的标题栏。")} label={uiText("标题")} value={localized(lang, locale, quest.titleKey)} onCommit={(value) => setLang(locale, quest.titleKey, value)} />
      <Field hint={uiText("说明任务目标与背景。")} label={uiText("说明")} value={localized(lang, locale, quest.descriptionKey)} onCommit={(value) => setLang(locale, quest.descriptionKey, value)} />
      <button className="ghost" onClick={() => useEditor.getState().copyNodes()}>{uiText("复制节点")}</button>
      {clipboard && <button className="ghost" onClick={() => {
        const state = useEditor.getState();
        if (!state.pasteNodes()) state.notifyPlacement();
      }}>{uiText("粘贴节点")}</button>}
      </details>
      {advanced && <details><summary>{uiText("依赖")}</summary>
      <label className="block">{uiText("依赖组合")}
        <select aria-label={uiText("依赖组合")} className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={questDepMode(quest)} onChange={(event) => onChange({ depMode: event.target.value as "all" | "any" })}>
          <option value="all">{uiText("全部")}</option>
          <option value="any">{uiText("任一")}</option>
        </select>
        <Caption text="选择完成全部还是任一依赖后解锁。" />
      </label>
      <div>
        <div className="mb-1">{uiText("依赖")}</div>
        <Caption text="勾选此任务的前置任务。" />
        {quests.filter((entry) => entry.id !== quest.id).map((entry) => {
          const cross = entry.chapterId !== quest.chapterId || entry.pageId !== quest.pageId;
          const on = quest.deps.includes(entry.id);
          return (
            <label key={entry.id} className="flex items-center gap-2 py-0.5">
              <input type="checkbox" checked={on} onChange={(event) => {
                const deps = event.target.checked ? [...quest.deps, entry.id] : quest.deps.filter((id) => id !== entry.id);
                onChange({ deps });
              }} />
              {entry.id} {cross && <span className="text-xs text-amber-400">{uiText("跨页/跨章")}</span>}
            </label>
          );
        })}
      </div>
      </details>}
      <details><summary>{uiText("条件")}</summary><Conditions quest={quest} onChange={onChange} /></details>
      <details><summary>{uiText("奖励")}</summary><Rewards quest={quest} onChange={onChange} /></details>
      <details><summary>{uiText("外观")}</summary>
      <label className="block">{uiText("图标")}
        <input className="mt-1 w-full rounded bg-stone-800 px-2 py-1" list="icon-options" defaultValue={quest.icon} key={quest.icon} onBlur={(event) => onChange({ icon: event.target.value })} />
        <small className="field-hint">{uiText("可输入原版标识符或选择已导入图标。")}</small>
      </label>
      <IconOptions />
      {advanced && <label className="field">{uiText("底框大小")}
        <input type="number" min={16} max={96} step={1} key={quest.frameSize ?? 34} defaultValue={quest.frameSize ?? 34}
          onBlur={event => {
            const size = event.currentTarget.valueAsNumber;
            if (event.currentTarget.validity.valid && Number.isInteger(size) && size !== (quest.frameSize ?? 34)) onChange({ frameSize: size });
            else event.currentTarget.value = String(quest.frameSize ?? 34);
          }} />
        <small className="field-hint">{uiText("以 GUI 单位调整节点的显示尺寸。")}</small>
      </label>}

      <label className="block">{uiText("形状")}
        <select className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={questShape(quest)} onChange={(event) => onChange({ shape: event.target.value as Quest["shape"] })}>
          {shapes.map((shape) => <option key={shape} value={shape}>{uiText(({ circle: "圆形", square: "方形", diamond: "菱形" })[shape])}</option>)}
        </select>
        <small className="field-hint">{uiText("控制任务节点边框的样式。")}</small>
      </label>
      </details>
      {advanced && <details><summary>{uiText("技术")}</summary>
      <Field label="ID" value={quest.id} onCommit={(value) => useEditor.getState().rename("quest", quest.id, value)} />
      <Field label="X" value={String(quest.x)} onCommit={(value) => onChange({ x: Number(value) })} />
      <Field label="Y" value={String(quest.y)} onCommit={(value) => onChange({ y: Number(value) })} />
      <p className="text-xs" style={{ color: "var(--muted)" }}>键 {quest.titleKey}</p>
      <p className="text-xs" style={{ color: "var(--muted)" }}>系列 {campaignId}</p></details>}
    </div>
  );
}

function Conditions({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  return (
    <div>
      <div className="mb-1 flex justify-between">{uiText("条件")} <button onClick={() => onChange({ conditions: [...quest.conditions, { id: `cond_${quest.conditions.length + 1}`, type: "checkmark" }] })}>{uiText("添加")}</button></div>
      {quest.conditions.map((condition, index) => (
        <div key={condition.id} className="mb-2 rounded border border-stone-700 p-2">
          <label className="field">{uiText("条件类型")}<select aria-label={uiText("条件类型")} className="w-full bg-stone-800" value={condition.type} onChange={(event) => {
            const type = event.target.value as Condition["type"];
            const next = { ...blankCondition(condition.id, type) };
            const conditions = quest.conditions.slice();
            conditions[index] = next;
            onChange({ conditions });
          }}>
            {["collect", "kill", "reach_dimension", "reach_biome", "checkmark"].map((type) => <option key={type}>{type}</option>)}
          </select><Caption text="选择玩家如何满足这项目标。" /></label>
          {"itemId" in condition && <ItemPicker value={condition.itemId} onCommit={(itemId) => replaceCondition(quest, index, { ...condition, itemId }, onChange)} />}
          {"entityId" in condition && <Field label={uiText("实体")} value={condition.entityId} onCommit={(entityId) => replaceCondition(quest, index, { ...condition, entityId }, onChange)} />}
          {"dimensionId" in condition && <Field label={uiText("维度")} value={condition.dimensionId ?? ""} onCommit={(dimensionId) => replaceCondition(quest, index, { ...condition, dimensionId }, onChange)} />}
          {"biomeId" in condition && <Field label={uiText("群系")} value={condition.biomeId} onCommit={(biomeId) => replaceCondition(quest, index, { ...condition, biomeId }, onChange)} />}
          {"count" in condition && <Field label={uiText("数量")} value={String(condition.count)} onCommit={(value) => replaceCondition(quest, index, { ...condition, count: Number(value) }, onChange)} />}
          {condition.type === "collect" && <div><label className="mt-1 flex gap-2"><input type="checkbox" checked={condition.consume === true} onChange={(event) => replaceCondition(quest, index, { ...condition, consume: event.target.checked }, onChange)} />{uiText("消耗")}</label><Caption text="提交时从背包扣除所需物品。" /></div>}
          <button className="mt-1 text-stone-500" onClick={() => onChange({ conditions: quest.conditions.filter((_, item) => item !== index) })}>{uiText("删除")}</button>
        </div>
      ))}
    </div>
  );
}

function Rewards({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  return (
    <div>
      <div className="mb-1 flex justify-between">{uiText("奖励")} <button onClick={() => onChange({ rewards: [...quest.rewards, { id: `reward_${quest.rewards.length + 1}`, type: "item", itemId: "minecraft:torch", count: 1 }] })}>{uiText("添加")}</button></div>
      {quest.rewards.map((reward, index) => (
        <div key={reward.id} className="mb-2 rounded border border-stone-700 p-2">
          <label className="field">{uiText("奖励类型")}<select aria-label={uiText("奖励类型")} className="w-full bg-stone-800" value={reward.type} onChange={(event) => {
            const rewards = quest.rewards.slice();
            rewards[index] = event.target.value === "xp"
              ? { id: reward.id, type: "xp", amount: 1, unit: "points" }
              : { id: reward.id, type: "item", itemId: "minecraft:torch", count: 1 };
            onChange({ rewards });
          }}>
            <option value="item">{uiText("物品")}</option>
            <option value="xp">{uiText("经验")}</option>
          </select><Caption text="选择领取后发放物品或经验。" /></label>
          {reward.type === "item" && <ItemPicker value={reward.itemId} onCommit={(itemId) => {
            const rewards = quest.rewards.slice();
            rewards[index] = { ...reward, itemId };
            onChange({ rewards });
          }} />}
          <Field label={uiText("数量")} value={String(reward.type === "item" ? reward.count : reward.amount)} onCommit={(value) => {
            const rewards = quest.rewards.slice();
            rewards[index] = reward.type === "item" ? { ...reward, count: Number(value) } : { ...reward, amount: Number(value) };
            onChange({ rewards });
          }} />
          {reward.type === "xp" && <label className="field">{uiText("经验单位")}<select aria-label={uiText("经验单位")} className="mt-1 w-full bg-stone-800" value={reward.unit} onChange={(event) => {
            const rewards = quest.rewards.slice();
            rewards[index] = { ...reward, unit: event.target.value as "points" | "levels" };
            onChange({ rewards });
          }}><option value="points">{uiText("点数")}</option><option value="levels">{uiText("等级")}</option></select><Caption text="经验点数与玩家等级按不同单位计算。" /></label>}
        </div>
      ))}
    </div>
  );
}

function locateIssue(issue: Issue) {
  const { loc } = issue;
  const state = useEditor.getState();
  const campaign = state.config.campaigns.find(entry => entry.id === loc?.campaignId);
  const chapter = campaign?.chapters.find(entry => entry.id === loc?.chapterId) ?? campaign?.chapters[0];
  const page = chapter?.pages.find(entry => entry.id === loc?.pageId) ?? chapter?.pages[0];
  if (!campaign || !chapter || !page) return;
  state.openPage(campaign.id, chapter.id, page.id);
  if (loc?.questId) state.select({ kind: "quest", id: loc.questId });
  if (loc?.edgeIndex !== undefined) state.select({ kind: "edge", index: loc.edgeIndex });
}

function Issues({ issues }: { issues: Issue[] }) {
  if (!issues.length) return <p className="text-stone-500">{uiText("没有问题。")}</p>;
  const ordered = [...issues.filter(issue => issue.severity === "error"), ...issues.filter(issue => issue.severity === "warning")];
  return <ul className="space-y-2 issues-list">{ordered.map((issue, index) => (
    <li key={`${issue.code}-${index}`}><button className="text-left" onClick={() => locateIssue(issue)}>
      <span className={issue.severity === "error" ? "text-red-300" : "text-amber-300"}>{uiText(issue.severity === "error" ? "错误" : "警告")}</span> {issue.message}
    </button></li>
  ))}</ul>;
}

function LangEditor() {
  const { lang, editLocale, setEditLocale, setLang } = useEditor();
  const keys = [...new Set([...Object.keys(lang.en_US), ...Object.keys(lang.zh_CN)])].sort();
  return <div className="space-y-2">
    <label className="field">{uiText("编辑语言")}<select value={editLocale} onChange={event => setEditLocale(event.target.value as typeof editLocale)}>
      <option value="zh_CN">中文</option><option value="en_US">English</option>
    </select><small>{uiText("属性中的标题和说明使用此语言。")}</small></label>
    {keys.map(key => <Field key={`${editLocale}-${key}`} label={key} value={lang[editLocale][key] ?? ""} onCommit={value => setLang(editLocale, key, value)} />)}
  </div>;
}

function SkinPanel() {
  const skinId = useEditor((state) => state.skinId);
  const setSkin = useEditor((state) => state.setSkin);
  const importBlobs = useEditor((state) => state.importBlobs);
  const [upload, setUpload] = useState<File | null>(null);
  const [iconId, setIconId] = useState("custom_icon");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState("");
  return (
    <div className="space-y-3">
      <label className="block">{uiText("皮肤")}
        <select className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={skinId} onChange={(event) => setSkin(event.target.value as "prototype" | "adrift")}>
          <option value="prototype">{uiText("原型（模板四态框）")}</option>
          <option value="adrift">{uiText("默认")}</option>
        </select>
      </label>
      <p className="text-xs text-stone-500">窗口、圆环和物品图是内置的。导入图片只替换对应图标，不需要资源包。</p>
      <div className="flex flex-wrap gap-2">
        <label className="ghost">{uiText("导入 zip")}
          <input className="hidden" type="file" accept=".zip,.mcaddon,.mcpack" onChange={(event) => void importZip(event.target.files?.[0], importBlobs)} />
        </label>
        <label className="ghost">{uiText("导入文件夹")}
          <input className="hidden" type="file" multiple onChange={(event) => void importDirectory(event.target.files, importBlobs)} {...{ webkitdirectory: "", directory: "" }} />
        </label>
      </div>
      <input aria-label={uiText("上传 PNG 图标")} type="file" accept="image/png" onChange={(event) => {
        setUpload(event.target.files?.[0] ?? null);
        event.target.value = "";
        setIconId("custom_icon");
        setUploadError("");
      }} />
      {upload && <Modal title={uiText("上传图标")} onClose={() => setUpload(null)} busy={uploadBusy}
        onSubmit={async () => {
          if (!isUploadIconId(iconId)) return;
          setUploadBusy(true);
          setUploadError("");
          try {
            await importBlobs([{ logicalId: iconId, blob: upload }]);
            const selected = useEditor.getState().selection;
            if (selected?.kind === "quest") useEditor.getState().updateQuest(selected.id, { icon: iconId });
            setUpload(null);
          } catch (error) {
            setUploadError(errorMessage(error));
          } finally {
            setUploadBusy(false);
          }
        }}
        footer={<button className="modal-action" disabled={uploadBusy || !isUploadIconId(iconId)}>{uiText("上传")}</button>}
      >
        <label className="field">{uiText("逻辑图标 ID")}
          <input value={iconId} onChange={(event) => setIconId(event.target.value)} />
        </label>
        {!isUploadIconId(iconId) && <p>请输入 1–32 位小写字母、数字或下划线，并避开系统贴图前缀。</p>}
        {uploadError && <p role="alert">{uploadError}</p>}
      </Modal>}
    </div>
  );
}

function IconOptions() {
  const icons = useMemo(() => editorIconChoices(), []);
  return (
    <datalist id="icon-options">
      {icons.map((icon) => <option key={icon} value={icon} />)}
    </datalist>
  );
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const state = useEditor();
  const [name, setName] = useState(state.identity?.name ?? "Graph Quests");
  const [version, setVersion] = useState((state.identity?.version ?? [1, 0, 0]).join("."));
  const [confirmOver, setConfirmOver] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const skin = skinView(state.skinId, Object.keys(state.iconUrls));
  const issues = validate(state.config, { lang: state.lang, itemNames: state.itemNames, skin, progressModeLocked: state.progressModeLocked, lockedModes: state.lockedModes });
  const gate = exportGate(issues, confirmOver);
  const over = issues.filter((issue) => issue.code === "budget.nodes" || issue.code === "budget.edges");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  return (
    <Modal title={uiText("导出 .mcaddon")} onClose={onClose} busy={busy}
      onSubmit={() => { if (gate.ok && (!warnings.length || confirmOver)) void runExport(name, version, confirmOver, setMessage, setBusy); }}
      footer={<button className="modal-action" disabled={!gate.ok || busy || (warnings.length > 0 && !confirmOver)}>{busy ? uiText("打包中…") : uiText("下载")}</button>}
    >
      <label className="mb-2 block">{uiText("包名")} <input className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label className="mb-2 block">{uiText("版本")} <input className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={version} onChange={(event) => setVersion(event.target.value)} /></label>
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
      {issues.some((issue) => issue.severity === "error") && <ul className="mb-3 text-red-300">{issues.filter((issue) => issue.severity === "error").map((issue) => <li key={issue.message}>{issue.message}</li>)}</ul>}
      {message && <p className="mb-3 whitespace-pre-wrap text-red-300">{message}</p>}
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
  const downloadCorrupt = useEditor((state) => state.downloadCorrupt);
  return (
    <div className="mx-auto max-w-lg p-8">
      <h1 className="mb-2 text-xl">{uiText("本地项目读不出来")}</h1>
      <p className="mb-4 text-stone-300">{uiText("损坏的记录没有被覆盖。可以先把原始数据下载下来。")}</p>
      <button className="rounded bg-amber-700 px-3 py-2" onClick={downloadCorrupt}>{uiText("导出原始数据")}</button>
    </div>
  );
}

function MainPackImport() {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const count = useEditor(state => Object.keys(state.itemNames).length);
  const importMainPack = useEditor(state => state.importMainPack);
  return <div className="pack-catalog-import">
    <label className="tree-btn">{uiText("导入主包")}
      <input className="sr-only" type="file" multiple accept=".mcaddon,.mcpack,.zip" disabled={busy} onChange={async event => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (!files.length) return;
        setBusy(true);
        setStatus(uiText("正在读取主包…"));
        try {
          const imported = await importMainPack(files);
          setStatus(uiText("已识别 {n} 项物品或方块").replace("{n}", String(imported)));
        } catch (error) {
          setStatus(`${uiText("主包读取失败")} · ${errorMessage(error)}`);
        } finally { setBusy(false); }
      }} />
    </label>
    {(status || count > 0) && <small role="status">{status || uiText("已识别 {n} 项物品或方块").replace("{n}", String(count))}</small>}
  </div>;
}

function Backup() {
  const restoreProject = useEditor((state) => state.restoreProject);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  return (
    <>
      <button className="ghost backup-start" disabled={busy} onClick={async event => {
        event.currentTarget.closest("details")?.removeAttribute("open");
        setBusy(true);
        setMessage("");
        try {
          await exportBackup();
        } catch (error) {
          setMessage(`备份失败：${errorMessage(error)}`);
        } finally {
          setBusy(false);
        }
      }}>{uiText("导出备份 JSON")} <kbd>{shortcut("S")}</kbd></button>
      <button className="ghost backup-import" disabled={busy} onClick={event => {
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
            setMessage(`导入失败，原备份已保留：${errorMessage(error)}`);
          } finally {
            setBusy(false);
          }
        }}
        footer={<button className="modal-action" disabled={!file || busy}>{busy ? uiText("导入中…") : uiText("导入")}</button>}
      >
        <label className="field">{uiText("备份文件")}
          <input type="file" accept=".json,application/json" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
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
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

const fieldHelp: Record<string, string> = {
  ID: "用于依赖和存档识别。", X: "节点中心的横向 GUI 坐标。", Y: "节点中心的纵向 GUI 坐标。",
  "物品": "填写物品标识符，例如 minecraft:torch。",
  "实体": "填写需要击败的实体标识符。",
  "维度": "填写目标维度的标识符。",
  "群系": "填写目标生物群系的标识符。",
  "数量": "填写目标数量或奖励数量。",
  "页面 ID": "用于识别此页及其依赖。",
  "章节名称": "显示在游戏的章节列表。",
  "重命名项目": "只用于本浏览器的项目列表。",
};

function Caption({ text }: { text: string }) {
  return <small className="field-hint">{uiText(text)}</small>;
}

function Field({ label, value, onCommit, hint }: { label: string; value: string; hint?: string; onCommit: (value: string) => void }) {
  const help = Object.keys(fieldHelp).find(key => uiText(key) === label);
  return (
    <label className="field">{label}
      <input aria-label={label} defaultValue={value} key={value} onBlur={(event) => { if (event.target.value !== value) onCommit(event.target.value); }} />
      {(hint || help) && <small className="field-hint">{hint ?? uiText(fieldHelp[help!])}</small>}
    </label>
  );
}

function useIssues(): Issue[] {
  const config = useEditor((state) => state.config);
  const lang = useEditor((state) => state.lang);
  const progressModeLocked = useEditor((state) => state.progressModeLocked);
  const lockedModes = useEditor((state) => state.lockedModes);
  const skinId = useEditor((state) => state.skinId);
  const iconUrls = useEditor((state) => state.iconUrls);
  const itemNames = useEditor(state => state.itemNames);
  return useMemo(() => validate(config, { lang, itemNames, skin: skinView(skinId, Object.keys(iconUrls)), progressModeLocked, lockedModes }),
    [config, lang, itemNames, skinId, iconUrls, progressModeLocked, lockedModes]);
}

async function runExport(name: string, versionText: string, confirmOverLimit: boolean, setMessage: (value: string) => void, setBusy: (value: boolean) => void) {
  const state = useEditor.getState();
  const parts = versionText.split(".").map((part) => Number(part));
  if (parts.length !== 3 || parts.some((part) => !Number.isSafeInteger(part) || part < 0)) {
    setMessage("版本要写成 1.0.0 这样的三个整数");
    return;
  }
  setBusy(true);
  try {
    const identity = { ...(state.identity ?? newIdentity(name)), name, version: parts as [number, number, number] };
    const [template, uploads] = await Promise.all([loadTemplate(), state.readUploads()]);
    const result = await buildPack({
      config: state.config,
      lang: state.lang,
      itemNames: state.itemNames,
      identity,
      skin: skinView(state.skinId, Object.keys(state.iconUrls)),
      template,
      uploads,
      loadFrame: fetchAsset,
      confirmOverLimit,
      progressModeLocked: state.progressModeLocked,
      lockedModes: state.lockedModes,
    });
    if (useEditor.getState().projectId === state.projectId) {
      state.noteIdentity(identity);
      state.noteExported();
    }
    downloadFile(new Blob([result.bytes], { type: "application/octet-stream" }), `${name}.mcaddon`);
    const { total, shared, graph, detail, warning, averageDetail, maxDetail, components } = result.uiStats;
    setMessage(`导出完成。chest_screen.json 共 ${total} 字节（共享 ${shared}，任务图 ${graph}，详情 ${detail}）。每项详情平均 ${averageDetail}，最大 ${maxDetail} 字节。\n组件占比 ${Object.entries(components).map(([name, bytes]) => `${name} ${(bytes / total * 100).toFixed(1)}%`).join(" · ")}。${warning ? "已达到 1 MiB 提示阈值，设备载入上限待实测。" : ""}`);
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

function blankCondition(id: string, type: Condition["type"]): Condition {
  if (type === "collect") return { id, type, itemId: "minecraft:oak_planks", count: 1 };
  if (type === "kill") return { id, type, entityId: "minecraft:zombie", count: 1 };
  if (type === "reach_dimension") return { id, type, dimensionId: "minecraft:nether" };
  if (type === "reach_biome") return { id, type, biomeId: "minecraft:hell" };
  return { id, type: "checkmark" };
}

function replaceCondition(quest: Quest, index: number, condition: Condition, onChange: (patch: Partial<Quest>) => void) {
  const conditions = quest.conditions.slice();
  conditions[index] = condition;
  onChange({ conditions });
}
