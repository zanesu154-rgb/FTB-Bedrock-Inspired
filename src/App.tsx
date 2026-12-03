import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Modal } from "./ui/Modal";
import JSZip from "jszip";
import { PackagePreview } from "./editor/PackagePreview";
import { STARTER_PAGE, WIDE_PAGE } from "./editor/editGeometry";
import { GraphCanvas } from "./editor/GraphCanvas";
import { localized, nodeVisual } from "./editor/preview";
import { ACTIVE, CLAIMABLE, COMPLETE, LOCKED, UNLOCK_WARNING, type QuestState } from "./export/contract";
import { buildPack } from "./export/mcaddon";
import { exportGate, validate, type Issue } from "./schema/validate";
import { questDepMode, questShape, type Condition, type Quest } from "./schema/quest";
import { editorIconChoices, shownIcon } from "./skin/itemArt";
import { skinView } from "./skin/vanilla-icons";
import { isUploadIconId } from "./skin/uploads";
import { useEditor } from "./store/editorStore";
import { newIdentity } from "./store/progressMode";
import { publicUrl } from "./publicUrl";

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
  if (!ready) return <div className="grid h-full place-items-center text-stone-300">正在恢复本地项目…</div>;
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
  useEffect(() => {
    if (display === "graph" && selection?.kind === "quest" && window.matchMedia("(max-width: 900px)").matches) {
      setTab("quest");
      setPanel("details");
    }
  }, [display, selection]);
  if (corrupt) return <Corrupt />;
  const toggle = (next: Panel) => setPanel((open) => open === next ? null : next);
  return (
    <div className="shell">
      <TopBar />
      <nav className="mobile-panel-tabs" aria-label="编辑面板">
        <button aria-controls="tree-panel" aria-expanded={panel === "tree"} onClick={() => toggle("tree")}>项目 / 章节</button>
        <button aria-controls="details-panel" aria-expanded={panel === "details"} onClick={() => toggle("details")}>属性 / 校验</button>
      </nav>
      <div className="workspace">
        <BottomPanel id="tree-panel" title="项目 / 章节" open={panel === "tree"} onClose={() => setPanel(null)}>
          <Tree onNavigate={(inspect) => { setTab("quest"); setPanel(inspect ? "details" : null); }} />
        </BottomPanel>
        <Center />
        <BottomPanel id="details-panel" title="编辑面板" open={panel === "details"} onClose={() => setPanel(null)}>
          <Aside tab={tab} setTab={setTab} />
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
        <button className="ghost" onClick={onClose}>收起</button>
      </div>
      {children}
    </section>
  );
}

function TopBar() {
  const name = useEditor((state) => state.name);
  const setName = useEditor((state) => state.setName);
  const projects = useEditor((state) => state.projects);
  const projectId = useEditor((state) => state.projectId);
  const selectProject = useEditor((state) => state.selectProject);
  const createProject = useEditor((state) => state.createProject);
  const duplicate = useEditor((state) => state.duplicate);
  const removeProject = useEditor((state) => state.removeProject);
  const undo = useEditor((state) => state.undo);
  const redo = useEditor((state) => state.redo);
  const [exporting, setExporting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [more, setMore] = useState(false);
  return (
    <header className="topbar">
      <strong className="wordmark">TZGQ</strong>
      <button className="mobile-more" aria-expanded={more} aria-controls="project-tools" onClick={() => setMore(!more)}>更多</button>
      <div id="project-tools" className="project-tools" data-open={more}>
        <details className="project-picker">
          <summary title={name}>{name}</summary>
          <div>
            <Field label="重命名项目" value={name} onCommit={setName} />
            {projects.filter((project) => project.id !== projectId).map((project) =>
              <button key={project.id} className="tree-btn" onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                setMore(false);
                void selectProject(project.id);
              }}>{project.name}</button>)}
          </div>
        </details>
        <ToolIcon label="新建" icon="new" onClick={() => { setMore(false); void createProject(); }} />
        <ToolIcon label="复制" icon="copy" onClick={() => { setMore(false); void duplicate(); }} />
        <ToolIcon label="删除" icon="delete" onClick={() => setDeleting(true)} />
        <Backup />
      </div>
      <div className="topbar-actions">
        <ToolIcon label="撤销" icon="undo" onClick={undo} />
        <ToolIcon label="重做" icon="redo" onClick={redo} />
        <button className="primary" onClick={() => { setMore(false); setExporting(true); }}>导出附加包</button>
      </div>
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
      {deleting && <Modal title="删除项目" onClose={() => setDeleting(false)} onSubmit={() => {
        setDeleting(false);
        setMore(false);
        void removeProject();
      }} footer={<button className="modal-action">删除</button>}>
        <p>确定删除这个项目？此操作不能撤销。</p>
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
  const issues = useIssues();
  const [reference, setReference] = useState<string | null>(null);
  const [generator, setGenerator] = useState(false);
  const [row, setRow] = useState({ count: 5, x: 20, y: 20 });
  const [error, setError] = useState("");
  useEffect(() => () => { if (reference) URL.revokeObjectURL(reference); }, [reference]);
  const marked = issues.some((issue) => (issue.code === "budget.nodes" || issue.code === "budget.edges") && issue.loc?.pageId === state.pageId);
  return (
    <main className="canvas-col">
      <div className="canvas-tools">
        <div className="segments" role="group" aria-label="视图">
          <button aria-pressed={state.display === "graph"} onClick={() => state.setDisplay("graph")}>编辑</button>
          <button aria-pressed={state.display === "package"} onClick={() => state.setDisplay("package")}>包内预览</button>
          <button aria-pressed={state.display === "list"} onClick={() => state.setDisplay("list")}>列表</button>
        </div>
        <div className="segments" role="group" aria-label="预览状态">
          {PREVIEW.map(({ id, label }) => <button key={id} aria-pressed={state.preview === id} onClick={() => state.setPreview(id)}>{label}</button>)}
        </div>
        <select className="locale-picker" aria-label="预览语言" value={state.locale} onChange={(event) => state.setLocale(event.target.value as "en_US" | "zh_CN")}>
          <option value="en_US">en_US</option><option value="zh_CN">zh_CN</option>
        </select>
        {state.display === "package" && <>
          <label className="ghost reference-picker">参考底图<input type="file" accept="image/*" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file?.type.startsWith("image/")) setReference(URL.createObjectURL(file));
            event.target.value = "";
          }} /></label>
          {reference && <button onClick={() => setReference(null)}>清除底图</button>}
        </>}
        {state.display === "graph" && <button onClick={() => { setError(""); setGenerator(true); }}>整行生成</button>}
        {state.display === "graph" && state.selection?.kind === "quests" && <details className="alignment-menu">
          <summary>对齐</summary>
          <div>
            {([["y", false, "横向对齐"], ["x", false, "纵向对齐"], ["x", true, "横向等距"], ["y", true, "纵向等距"]] as const)
              .map(([axis, distribute, label]) => <button key={label} className="ghost" onClick={(event) => {
                event.currentTarget.closest("details")?.removeAttribute("open");
                if (!state.arrangeNodes(axis, distribute)) state.notifyPlacement();
              }}>{label}</button>)}
          </div>
        </details>}
        {marked && <span className="page-budget">本页超限</span>}
      </div>
      {state.placementMessage && <p role="status" className="editor-status">{state.placementMessage}</p>}
      <div className="canvas-content">
        {state.display === "graph" ? <QuestBook /> : state.display === "package" ? <PackagePreview reference={reference} /> : <ListPreview />}
      </div>
      {generator && <Modal title="整行生成" onClose={() => setGenerator(false)} onSubmit={() => {
        if (state.generateChain(row.count, "x", undefined, row)) setGenerator(false);
        else setError("当前位置放不下整行节点。请调整起点、数量或页面尺寸。");
      }} footer={<button className="modal-action">生成</button>}>
        {([["count", "数量"], ["x", "起点 X"], ["y", "起点 Y"]] as const).map(([key, label]) => <label key={key} className="field">{label}
          <input type="number" required step="1" min={key === "count" ? 1 : 0} max={key === "count" ? 100 : 4096}
            value={row[key]} onChange={(event) => setRow({ ...row, [key]: event.target.valueAsNumber })} />
        </label>)}
        {error && <p role="alert">{error}</p>}
      </Modal>}
    </main>
  );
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

function QuestBook() {
  const locale = useEditor((state) => state.locale);
  const config = useEditor((state) => state.config);
  const campaignId = useEditor((state) => state.campaignId);
  const chapterId = useEditor((state) => state.chapterId);
  const pageId = useEditor((state) => state.pageId);
  const lang = useEditor((state) => state.lang);
  const campaign = config.campaigns.find((entry) => entry.id === campaignId);
  const chapter = campaign?.chapters.find((entry) => entry.id === chapterId);
  const page = chapter?.pages.find((entry) => entry.id === pageId);
  const title = chapter ? localized(lang, locale, chapter.titleKey) : "";
  const frame = publicUrl("skin/quests/main_view_background.png");
  return (
    <div
      className="quest-book"
      data-page-width={page?.width}
      data-page-height={page?.height}
      style={{ borderImageSource: `url("${frame}")`, "--page-ratio": page ? `${page.width} / ${page.height}` : undefined } as CSSProperties}
    >
      <div className="quest-book-heading quest-map-title">
        <span>{title}</span>
        <img alt="" src={publicUrl("skin/quests/close_panel.png")} width={14} height={14} />
      </div>
      <section className="quest-map">
        <GraphCanvas />
      </section>
    </div>
  );
}

function Tree({ onNavigate }: { onNavigate: (inspect: boolean) => void }) {
  const state = useEditor();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [name, setName] = useState("");
  const dragged = useRef<{ kind: "campaign" | "chapter" | "page"; parent: string; id: string } | null>(null);
  const entry = (kind: "campaign" | "chapter" | "page", parent: string, id: string, caption: string,
    activate: () => void, rename: (value: string) => void, active: boolean, icon?: string | null) => {
    const key = `${kind}/${parent}/${id}`;
    if (key === renaming) return <input className="tree-rename" aria-label="重命名" autoFocus value={name} onChange={(event) => setName(event.target.value)}
      onBlur={() => { if (name.trim()) rename(name.trim()); setRenaming(null); }}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") setRenaming(null);
      }} />;
    return <button className={`tree-entry ${active ? "active" : ""}`} title={caption}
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
      onDoubleClick={() => { setName(caption); setRenaming(key); }}
    >{icon && <img className="tree-icon" src={icon} alt="" />}<span>{caption}</span></button>;
  };
  const go = (campaign: string, chapter: string, page: string, kind: "campaign" | "chapter" | "page") => {
    state.openPage(campaign, chapter, page);
    state.select({ kind });
  };
  return <aside className="pack-col editor-tree">
    <div className="tree-tools">
      <button className="ghost" onClick={() => { state.addChapter(); state.select({ kind: "chapter" }); }}>加章节</button>
      <button className="ghost" onClick={() => { state.addPage(); state.select({ kind: "page" }); }}>加页面</button>
    </div>
    {state.config.campaigns.map((campaign) => {
      const chapters = [...campaign.chapters].sort((a, b) => a.order - b.order);
      const first = chapters[0];
      return <div key={campaign.id} className="tree-campaign">
        {entry("campaign", "", campaign.id, localized(state.lang, state.locale, campaign.titleKey),
          () => go(campaign.id, first.id, first.pages[0].id, "campaign"), (title) => state.setLang(state.locale, campaign.titleKey, title),
          state.campaignId === campaign.id && state.selection?.kind === "campaign")}
        <div className="tree-children">
          {chapters.map((chapter) => <div key={chapter.id}>
            {entry("chapter", campaign.id, chapter.id, localized(state.lang, state.locale, chapter.titleKey),
              () => go(campaign.id, chapter.id, chapter.pages[0].id, "chapter"), (title) => state.setLang(state.locale, chapter.titleKey, title),
              state.campaignId === campaign.id && state.chapterId === chapter.id && state.selection?.kind === "chapter",
              shownIcon(chapter.icon, state.iconUrls[chapter.icon]))}
            <div className="tree-children">{chapter.pages.map((page) => <div key={page.id}>
              {entry("page", `${campaign.id}/${chapter.id}`, page.id, page.id,
                () => go(campaign.id, chapter.id, page.id, "page"), (id) => state.rename("page", page.id, id),
                state.campaignId === campaign.id && state.chapterId === chapter.id && state.pageId === page.id)}
            </div>)}</div>
          </div>)}
        </div>
      </div>;
    })}
  </aside>;
}

function Aside({ tab, setTab }: { tab: DetailsTab; setTab: (tab: DetailsTab) => void }) {
  const prop = useRef<HTMLDivElement>(null);
  const selectedQuest = useEditor((state) => state.selection?.kind === "quest" ? state.selection.id : null);
  useEffect(() => {
    if (tab === "quest" && selectedQuest && window.matchMedia("(max-width: 900px)").matches) {
      prop.current?.scrollTo({ top: 0 });
    }
  }, [tab, selectedQuest]);
  const issues = useIssues();
  const errors = issues.filter((issue) => issue.severity === "error").length;
  return (
    <aside className="prop-col">
      <div className="prop-tabs">
        <button className={tab === "quest" ? "on" : ""} onClick={() => setTab("quest")}>属性</button>
        <button className={tab === "issues" ? "on" : ""} onClick={() => setTab("issues")}>校验 {errors ? `(${errors})` : ""}</button>
        <button className={tab === "lang" ? "on" : ""} onClick={() => setTab("lang")}>语言</button>
        <button className={tab === "skin" ? "on" : ""} onClick={() => setTab("skin")}>皮肤</button>
      </div>
      <div className="prop" ref={prop}>
        {tab === "quest" && <Inspector />}
        {tab === "issues" && <Issues issues={issues} />}
        {tab === "lang" && <LangEditor />}
        {tab === "skin" && <SkinPanel />}
      </div>
    </aside>
  );
}

function Inspector() {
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
  if (quest) return <div className="inspector-quest">
    <QuestForm key={quest.id} quest={quest} quests={campaign.quests} campaignId={campaign.id} onChange={(patch) => state.updateQuest(quest.id, patch)} />
  </div>;
  if (selection?.kind === "quests") return <div className="multi-tools">
    <p>已选中 {selection.ids.length} 个节点</p>
    <button className="ghost" onClick={state.copyNodes}>复制节点</button>
    <button className="ghost" onClick={() => { if (!state.pasteNodes()) state.notifyPlacement(); }}>粘贴节点</button>

  </div>;
  if (selection?.kind === "edge") return <div>
    <p className="pack-label">连线</p>
    <p>双击连线添加拐点，拖动白点调整折线。</p>
    <button className="ghost" onClick={state.deleteSelection}>删除连线</button>
  </div>;
  if (selection?.kind === "chapter") return <>
    <p className="pack-label">章节</p>
    <Field label="章节名称" value={text(chapter.titleKey)} onCommit={(value) => state.setLang(state.locale, chapter.titleKey, value)} />
    <label className="field">章节图标
      <input list="icon-options" defaultValue={chapter.icon} key={chapter.id + chapter.icon} onBlur={(event) => state.setChapterIcon(chapter.id, event.target.value)} />
    </label>
    <IconOptions />
  </>;
  if (selection?.kind === "campaign") return <>
    <p className="pack-label">任务系列</p>
    <Field label="标题" value={text(campaign.titleKey)} onCommit={(value) => state.setLang(state.locale, campaign.titleKey, value)} />
    <label className="field">系列 ID<input readOnly value={campaign.id} /></label>
    <label className="field">进度模式
      <select value={campaign.progressMode} onChange={(event) => setMessage(state.setProgress(event.target.value as "solo" | "team"))}>
        <option value="solo">单人</option><option value="team">队伍</option>
      </select>
    </label>
    {message && <p role="alert">{message}</p>}
    {state.progressModeLocked && <button className="ghost" onClick={() => setUnlocking(true)}>解锁进度模式</button>}
    {unlocking && <Unlock onClose={() => { setUnlocking(false); setMessage(null); }} />}
  </>;
  return <>
    <p className="pack-label">页面</p>
    <Field label="页面 ID" value={page.id} onCommit={(value) => state.rename("page", page.id, value)} />
    <Field label="宽度" value={String(page.width)} onCommit={(value) => state.resizePage(Number(value), page.height)} />
    <Field label="高度" value={String(page.height)} onCommit={(value) => state.resizePage(page.width, Number(value))} />
    <div className="multi-tools">
      <button className="ghost" onClick={() => state.resizePage(STARTER_PAGE.width, STARTER_PAGE.height)}>起步页 158×120</button>
      <button className="ghost" onClick={() => state.resizePage(WIDE_PAGE.width, WIDE_PAGE.height)}>横向宽页 512×200</button>
    </div>
    {(page.width > STARTER_PAGE.width || page.height > STARTER_PAGE.height) && <p className="text-amber-300">此页超过起步尺寸，需实机验证。</p>}
    {state.clipboard && <button className="ghost" onClick={() => { if (!state.pasteNodes()) state.notifyPlacement(); }}>粘贴节点</button>}
  </>;
}

function QuestForm({ quest, quests, campaignId, onChange }: { quest: Quest; quests: Quest[]; campaignId: string; onChange: (patch: Partial<Quest>) => void }) {
  const clipboard = useEditor((state) => state.clipboard);
  const locale = useEditor((state) => state.locale);
  const lang = useEditor((state) => state.lang);
  const setLang = useEditor((state) => state.setLang);
  return (
    <div className="space-y-2">
      <details open><summary>基本</summary>
      <Field label="ID" value={quest.id} onCommit={(value) => useEditor.getState().rename("quest", quest.id, value)} />
      <Field label="X" value={String(quest.x)} onCommit={(value) => onChange({ x: Number(value) })} />
      <Field label="Y" value={String(quest.y)} onCommit={(value) => onChange({ y: Number(value) })} />
      <Field label="标题" value={localized(lang, locale, quest.titleKey)} onCommit={(value) => setLang(locale, quest.titleKey, value)} />
      <Field label="说明" value={localized(lang, locale, quest.descriptionKey)} onCommit={(value) => setLang(locale, quest.descriptionKey, value)} />
      <button className="ghost" onClick={() => useEditor.getState().copyNodes()}>复制节点</button>
      {clipboard && <button className="ghost" onClick={() => {
        const state = useEditor.getState();
        if (!state.pasteNodes()) state.notifyPlacement();
      }}>粘贴节点</button>}
      </details>
      <details><summary>依赖</summary>
      <label className="block">依赖组合
        <select className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={questDepMode(quest)} onChange={(event) => onChange({ depMode: event.target.value as "all" | "any" })}>
          <option value="all">全部</option>
          <option value="any">任一</option>
        </select>
      </label>
      <div>
        <div className="mb-1">依赖</div>
        {quests.filter((entry) => entry.id !== quest.id).map((entry) => {
          const cross = entry.chapterId !== quest.chapterId || entry.pageId !== quest.pageId;
          const on = quest.deps.includes(entry.id);
          return (
            <label key={entry.id} className="flex items-center gap-2 py-0.5">
              <input type="checkbox" checked={on} onChange={(event) => {
                const deps = event.target.checked ? [...quest.deps, entry.id] : quest.deps.filter((id) => id !== entry.id);
                onChange({ deps });
              }} />
              {entry.id} {cross && <span className="text-xs text-amber-400">跨页/跨章</span>}
            </label>
          );
        })}
      </div>
      </details>
      <details><summary>条件</summary><Conditions quest={quest} onChange={onChange} /></details>
      <details><summary>奖励</summary><Rewards quest={quest} onChange={onChange} /></details>
      <details><summary>外观</summary>
      <label className="block">图标
        <input className="mt-1 w-full rounded bg-stone-800 px-2 py-1" list="icon-options" defaultValue={quest.icon} key={quest.icon} onBlur={(event) => onChange({ icon: event.target.value })} />
      </label>
      <IconOptions />
      <label className="block">形状
        <select className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={questShape(quest)} onChange={(event) => onChange({ shape: event.target.value as Quest["shape"] })}>
          {["circle", "square", "star", "star_small", "normal", "milestone"].map((shape) => <option key={shape}>{shape}</option>)}
        </select>
      </label>
      </details>
      <p className="text-xs" style={{ color: "var(--muted)" }}>键 {quest.titleKey}</p>
      <p className="text-xs" style={{ color: "var(--muted)" }}>系列 {campaignId}</p>
    </div>
  );
}

function Conditions({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  return (
    <div>
      <div className="mb-1 flex justify-between">条件 <button onClick={() => onChange({ conditions: [...quest.conditions, { id: `cond_${quest.conditions.length + 1}`, type: "checkmark" }] })}>添加</button></div>
      {quest.conditions.map((condition, index) => (
        <div key={condition.id} className="mb-2 rounded border border-stone-700 p-2">
          <select className="w-full bg-stone-800" value={condition.type} onChange={(event) => {
            const type = event.target.value as Condition["type"];
            const next = { ...blankCondition(condition.id, type) };
            const conditions = quest.conditions.slice();
            conditions[index] = next;
            onChange({ conditions });
          }}>
            {["collect", "kill", "reach_dimension", "reach_biome", "checkmark"].map((type) => <option key={type}>{type}</option>)}
          </select>
          {"itemId" in condition && <Field label="物品" value={condition.itemId} onCommit={(itemId) => replaceCondition(quest, index, { ...condition, itemId }, onChange)} />}
          {"entityId" in condition && <Field label="实体" value={condition.entityId} onCommit={(entityId) => replaceCondition(quest, index, { ...condition, entityId }, onChange)} />}
          {"dimensionId" in condition && <Field label="维度" value={condition.dimensionId ?? ""} onCommit={(dimensionId) => replaceCondition(quest, index, { ...condition, dimensionId }, onChange)} />}
          {"biomeId" in condition && <Field label="群系" value={condition.biomeId} onCommit={(biomeId) => replaceCondition(quest, index, { ...condition, biomeId }, onChange)} />}
          {"count" in condition && <Field label="数量" value={String(condition.count)} onCommit={(value) => replaceCondition(quest, index, { ...condition, count: Number(value) }, onChange)} />}
          {condition.type === "collect" && <label className="mt-1 flex gap-2"><input type="checkbox" checked={condition.consume === true} onChange={(event) => replaceCondition(quest, index, { ...condition, consume: event.target.checked }, onChange)} />消耗</label>}
          <button className="mt-1 text-stone-500" onClick={() => onChange({ conditions: quest.conditions.filter((_, item) => item !== index) })}>删除</button>
        </div>
      ))}
    </div>
  );
}

function Rewards({ quest, onChange }: { quest: Quest; onChange: (patch: Partial<Quest>) => void }) {
  return (
    <div>
      <div className="mb-1 flex justify-between">奖励 <button onClick={() => onChange({ rewards: [...quest.rewards, { id: `reward_${quest.rewards.length + 1}`, type: "item", itemId: "minecraft:torch", count: 1 }] })}>添加</button></div>
      {quest.rewards.map((reward, index) => (
        <div key={reward.id} className="mb-2 rounded border border-stone-700 p-2">
          <select className="w-full bg-stone-800" value={reward.type} onChange={(event) => {
            const rewards = quest.rewards.slice();
            rewards[index] = event.target.value === "xp"
              ? { id: reward.id, type: "xp", amount: 1, unit: "points" }
              : { id: reward.id, type: "item", itemId: "minecraft:torch", count: 1 };
            onChange({ rewards });
          }}>
            <option value="item">物品</option>
            <option value="xp">经验</option>
          </select>
          {reward.type === "item" && <Field label="物品" value={reward.itemId} onCommit={(itemId) => {
            const rewards = quest.rewards.slice();
            rewards[index] = { ...reward, itemId };
            onChange({ rewards });
          }} />}
          <Field label="数量" value={String(reward.type === "item" ? reward.count : reward.amount)} onCommit={(value) => {
            const rewards = quest.rewards.slice();
            rewards[index] = reward.type === "item" ? { ...reward, count: Number(value) } : { ...reward, amount: Number(value) };
            onChange({ rewards });
          }} />
          {reward.type === "xp" && <select className="mt-1 w-full bg-stone-800" value={reward.unit} onChange={(event) => {
            const rewards = quest.rewards.slice();
            rewards[index] = { ...reward, unit: event.target.value as "points" | "levels" };
            onChange({ rewards });
          }}><option value="points">points</option><option value="levels">levels</option></select>}
        </div>
      ))}
    </div>
  );
}

function Issues({ issues }: { issues: Issue[] }) {
  const openPage = useEditor((state) => state.openPage);
  const select = useEditor((state) => state.select);
  if (!issues.length) return <p className="text-stone-500">没有问题。</p>;
  return (
    <ul className="space-y-2">
      {issues.map((issue, index) => (
        <li key={`${issue.code}-${index}`}>
          <button className="text-left" onClick={() => {
            const loc = issue.loc;
            if (!loc?.campaignId || !loc.chapterId || !loc.pageId) return;
            openPage(loc.campaignId, loc.chapterId, loc.pageId);
            if (loc.questId) select({ kind: "quest", id: loc.questId });
            if (loc.edgeIndex !== undefined) select({ kind: "edge", index: loc.edgeIndex });
          }}>
            <span className={issue.severity === "error" ? "text-red-300" : "text-amber-300"}>{issue.severity === "error" ? "错误" : "警告"}</span> {issue.message}
          </button>
        </li>
      ))}
    </ul>
  );
}

function LangEditor() {
  const lang = useEditor((state) => state.lang);
  const setLang = useEditor((state) => state.setLang);
  const keys = Object.keys(lang.en_US).sort();
  return (
    <div className="space-y-2">
      {keys.map((key) => (
        <div key={key}>
          <div className="text-xs text-stone-500">{key}</div>
          <input className="w-full rounded bg-stone-800 px-2 py-1" defaultValue={lang.en_US[key]} key={`en-${key}-${lang.en_US[key]}`} onBlur={(event) => setLang("en_US", key, event.target.value)} />
          <input className="mt-1 w-full rounded bg-stone-800 px-2 py-1" placeholder="zh_CN 可空" defaultValue={lang.zh_CN[key] ?? ""} key={`zh-${key}-${lang.zh_CN[key] ?? ""}`} onBlur={(event) => {
            if (event.target.value) setLang("zh_CN", key, event.target.value);
          }} />
        </div>
      ))}
    </div>
  );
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
      <label className="block">皮肤
        <select className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={skinId} onChange={(event) => setSkin(event.target.value as "prototype" | "adrift")}>
          <option value="prototype">原型（模板四态框）</option>
          <option value="adrift">漂泊世界素材</option>
        </select>
      </label>
      <p className="text-xs text-stone-500">窗口、圆环和物品图是内置的。导入图片只替换对应图标，不需要资源包。</p>
      <div className="flex flex-wrap gap-2">
        <label className="ghost">导入 zip
          <input className="hidden" type="file" accept=".zip,.mcaddon,.mcpack" onChange={(event) => void importZip(event.target.files?.[0], importBlobs)} />
        </label>
        <label className="ghost">导入文件夹
          <input className="hidden" type="file" multiple onChange={(event) => void importDirectory(event.target.files, importBlobs)} {...{ webkitdirectory: "", directory: "" }} />
        </label>
      </div>
      <input aria-label="上传 PNG 图标" type="file" accept="image/png" onChange={(event) => {
        setUpload(event.target.files?.[0] ?? null);
        event.target.value = "";
        setIconId("custom_icon");
        setUploadError("");
      }} />
      {upload && <Modal title="上传图标" onClose={() => setUpload(null)} busy={uploadBusy}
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
        footer={<button className="modal-action" disabled={uploadBusy || !isUploadIconId(iconId)}>上传</button>}
      >
        <label className="field">逻辑图标 ID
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
  const issues = validate(state.config, { lang: state.lang, skin, progressModeLocked: state.progressModeLocked, lockedModes: state.lockedModes });
  const gate = exportGate(issues, confirmOver);
  const over = issues.filter((issue) => issue.code === "budget.nodes" || issue.code === "budget.edges");
  const warnings = issues.filter((issue) => issue.severity === "warning");
  return (
    <Modal title="导出 .mcaddon" onClose={onClose} busy={busy}
      onSubmit={() => { if (gate.ok) void runExport(name, version, confirmOver, setMessage, setBusy, onClose); }}
      footer={<button className="modal-action" disabled={!gate.ok || busy}>{busy ? "打包中…" : "下载"}</button>}
    >
      <label className="mb-2 block">包名 <input className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={name} onChange={(event) => setName(event.target.value)} /></label>
      <label className="mb-2 block">版本 <input className="mt-1 w-full rounded bg-stone-800 px-2 py-1" value={version} onChange={(event) => setVersion(event.target.value)} /></label>
      {over.length > 0 && (
        <div className="mb-3 rounded border border-amber-700 p-2">
          <p className="mb-2">超限页面：</p>
          <ul className="mb-2 list-disc pl-4">{over.map((issue) => <li key={issue.message}>{issue.loc?.chapterId}/{issue.loc?.pageId}：{issue.message}</li>)}</ul>
          <label className="modal-check"><input type="checkbox" checked={confirmOver} onChange={(event) => setConfirmOver(event.target.checked)} />我知道超限，仍然导出</label>
        </div>
      )}
      <p className="mb-3 text-stone-400">将忽略 {warnings.length} 条警告。</p>
      {issues.some((issue) => issue.severity === "error") && <ul className="mb-3 text-red-300">{issues.filter((issue) => issue.severity === "error").map((issue) => <li key={issue.message}>{issue.message}</li>)}</ul>}
      {message && <p className="mb-3 whitespace-pre-wrap text-red-300">{message}</p>}
    </Modal>
  );
}

function Unlock({ onClose }: { onClose: () => void }) {
  const [armed, setArmed] = useState(false);
  const unlockModes = useEditor((state) => state.unlockModes);
  return (
    <Modal title="解锁进度模式" onClose={onClose}
      onSubmit={() => { if (armed) { unlockModes(); onClose(); } }}
      footer={<button className="modal-action" disabled={!armed}>仍然解锁</button>}
    >
      <p className="mb-3">{UNLOCK_WARNING}</p>
      <label className="modal-check"><input type="checkbox" checked={armed} onChange={(event) => setArmed(event.target.checked)} />我已阅读，确认解锁</label>
    </Modal>
  );
}

function Corrupt() {
  const downloadCorrupt = useEditor((state) => state.downloadCorrupt);
  return (
    <div className="mx-auto max-w-lg p-8">
      <h1 className="mb-2 text-xl">本地项目读不出来</h1>
      <p className="mb-4 text-stone-300">损坏的记录没有被覆盖。可以先把原始数据下载下来。</p>
      <button className="rounded bg-amber-700 px-3 py-2" onClick={downloadCorrupt}>导出原始数据</button>
    </div>
  );
}

function Backup() {
  const backupProject = useEditor((state) => state.backupProject);
  const restoreProject = useEditor((state) => state.restoreProject);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [file, setFile] = useState<File | null>(null);

  return (
    <>
      <button className="ghost backup-start" disabled={busy} onClick={async () => {
        setBusy(true);
        setMessage("");
        try {
          const json = await backupProject();
          downloadFile(new Blob([json], { type: "application/json" }), "tzgq-project.json");
        } catch (error) {
          setMessage(`备份失败：${errorMessage(error)}`);
        } finally {
          setBusy(false);
        }
      }}>备份 JSON</button>
      <button className="ghost backup-import" disabled={busy} onClick={() => {
        setMessage("");
        setFile(null);
        setImporting(true);
      }}>导入备份</button>
      {importing && <Modal title="导入备份" onClose={() => { setImporting(false); setMessage(""); }} busy={busy}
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
        footer={<button className="modal-action" disabled={!file || busy}>{busy ? "导入中…" : "导入"}</button>}
      >
        <label className="field">备份文件
          <input type="file" accept=".json,application/json" disabled={busy} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </label>
        {message && <p role="alert">{message}</p>}
      </Modal>}
      {!importing && message && <span role="alert" title={message}>{message}</span>}
    </>
  );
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

function Field({ label, value, onCommit }: { label: string; value: string; onCommit: (value: string) => void }) {
  return (
    <label className="field">{label}
      <input defaultValue={value} key={value} onBlur={(event) => { if (event.target.value !== value) onCommit(event.target.value); }} />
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
  return validate(config, { lang, skin: skinView(skinId, Object.keys(iconUrls)), progressModeLocked, lockedModes });
}

async function runExport(name: string, versionText: string, confirmOverLimit: boolean, setMessage: (value: string) => void, setBusy: (value: boolean) => void, onClose: () => void) {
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
    onClose();
  } catch (error) {
    setMessage(errorMessage(error));
  } finally {
    setBusy(false);
  }
}

async function loadTemplate() {
  const response = await fetch(publicUrl("template/manifest.json"));
  if (!response.ok) throw new Error("无法读取模板清单");
  const list = await response.json() as string[];
  return new Map(await Promise.all(list.map(async (file) => [file, await fetchAsset(`template/${file}`)] as const)));
}

async function fetchAsset(path: string): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(publicUrl(path));
  if (!response.ok) throw new Error(`无法读取素材 ${path}（HTTP ${response.status}）`);
  return new Uint8Array(await response.arrayBuffer());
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
