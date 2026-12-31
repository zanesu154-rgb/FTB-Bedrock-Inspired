import { nativeGraphArtwork, useNodeTextures } from "./useNodeTextures";
import { pageArt } from "./tour/art";
import { edgeHidden, visibleEdges } from "../schema/edges";
import { TouchGraph, TouchActions, TouchFitHint } from "./TouchGraph";
import { useSiteNotice } from "../ui/useSiteNotice";
import { demoFrame } from "./tour/demo";
import { EntryTypeIcon } from "./forms/EntryTypeIcon";
import { flushSync } from "react-dom";
import { canvasWheelAction } from "./canvasWheel";
import { carouselFrames, editorArtwork, useReleaseArt } from "./releaseArt";
import { adminCommandMenu } from "./adminCommand";
import { closeContextMenu, openContextMenu, useMenuLongPress } from "./ContextMenu";
import { structureMenu } from "./forms/StructureFields";
import { QuestCreation } from "./QuestCreation";
import { blankCondition, conditionChoices, offered } from "./forms/EntryCards";
import { nodeAt, pageNodes } from "../schema/links";
import { linkMenu } from "./QuestLinks";
import { QuestSearch } from "./QuestSearch";
import type { Condition } from "../schema/quest";
import { useDependencyHighlight } from "./forms/dependencyHighlight";
import { layerPlacement, effectiveLayers, resolveBackground, type BackgroundPlacement } from "../export/background";
import { backgroundArea, canvasViewport, fullGuides, pageInset, projectBook, visibleCanvasGuide } from "./canvasFit";
import { uiText } from "../ui/siteLanguage";
import { edgeLabelPoint, edgePolyline } from "./edgeGeometry";
import { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { questShape } from "../schema/quest";
import { NodeArtwork } from "./NodeArtwork";
import { useExportedLayer } from "./exportedLayer";
import { CanvasStatusBar } from "./CanvasStatusBar";
import { type Point, canvasContentBounds, pageContentBounds, frameSize, NODE_SIZE } from "./geometry";
import { edgeVisual, nodeVisual } from "./preview";
import { NODE_STEP, pointsInMarquee, resizePageBounds, snapToAxes, type ResizeDirection } from "./editGeometry";
import { bookColors, hoverColor } from "../skin/colors";
import { edgeTexture, type EdgeTextureState, type EdgeWidth } from "../export/raster";
import { NODE_RESIZE_GAP_MS, useEditor, selectedIds, currentEdges } from "../store/editorStore";
import { JournalLines, JournalNodeArtwork } from "./JournalCanvas";
import { JOURNAL_FLOW } from "../export/journal";
import { journalPathRouter, JOURNAL_COLUMN_STEP, journalMetrics, JOURNAL_LINE_COLOR, JOURNAL_NODE_MIN_Y, JOURNAL_ROW_STEP } from "./journalLines";

const resizeHandles: { edge: ResizeDirection; cursor: string }[] = [
  { edge: { x: -1, y: -1 }, cursor: "nwse-resize" }, { edge: { x: 0, y: -1 }, cursor: "ns-resize" },
  { edge: { x: 1, y: -1 }, cursor: "nesw-resize" }, { edge: { x: -1, y: 0 }, cursor: "ew-resize" },
  { edge: { x: 1, y: 0 }, cursor: "ew-resize" }, { edge: { x: -1, y: 1 }, cursor: "nesw-resize" },
  { edge: { x: 0, y: 1 }, cursor: "ns-resize" }, { edge: { x: 1, y: 1 }, cursor: "nwse-resize" },
];

export function GraphCanvas({ pageOnly = false, view }: { pageOnly?: boolean; /** The visible area of a full-screen book. */ view?: { width: number; height: number } } = {}) {
  const release = useReleaseArt();
  const highlighted = useDependencyHighlight(state => state.id);
  const config = useEditor((state) => state.config);
  const campaignId = useEditor((state) => state.campaignId);
  const chapterId = useEditor((state) => state.chapterId);
  const pageId = useEditor((state) => state.pageId);
  const display = useEditor((state) => state.display);
  const preview = "derived";
  const selection = useEditor((state) => state.selection);
  const zoom = useEditor(state => clampGraphZoom(state.zoom));
  const select = useEditor((state) => state.select);
  const dragPreview = useEditor(state => state.dragPreview);
  const setDragPreview = useEditor(state => state.setDragPreview);
  const resizePage = useEditor(state => state.resizePage);
  const finishDrag = useEditor(state => state.finishDrag);
  const addQuest = useEditor((state) => state.addQuest);
  const addDep = useEditor((state) => state.addDep);
  const insertWaypoint = useEditor(state => state.insertWaypoint);
  const removeWaypoint = useEditor(state => state.removeWaypoint);
  const bookTarget = useEditor(state => state.bookTarget);
  const edgeWidth = useEditor(state => state.edgeWidth);
  const skinId = useEditor((state) => state.skinId);
  const journal = skinId === "journal";
  const colors = useEditor(state => bookColors(state.config, state.skinId));
  /** Editor marks need dark ink on the journal's paper. */
  const ink = journal ? JOURNAL_LINE_COLOR : "var(--game-text)";
  const setDisplay = useEditor(state => state.setDisplay);
  const layer = useExportedLayer();
  const uploadedIconIds = useEditor(state => state.uploadedIconIds);
  const iconUrls = useEditor((state) => state.iconUrls);
  const backgroundUrls = useEditor(state => state.backgroundUrls);
  const backgroundSizes = useEditor(state => state.backgroundSizes);
  const activeLayer = useEditor(state => state.activeLayer);
  const layerScope = useEditor(state => state.backgroundUnlocked ? state.layerScope ?? "page" : "page");
  const layerMask = useId();
  const [layerPreview, setLayerPreview] = useState<BackgroundPlacement>();
  const backgroundUnlocked = useEditor(state => state.backgroundUnlocked);
  const press = useMenuLongPress();
  const [creation, setCreation] = useState<{ id: string; condition: Condition }>();
  const { touch, multi, fit, detail } = useContext(TouchGraph);
  const [linkFrom, setLinkFrom] = useState<string>();
  useEffect(() => {
    if (detail) return;
    const connect = () => {
      const ids = selectedIds(useEditor.getState().selection);
      if (ids.length === 1) setLinkFrom(ids[0]);
    };
    window.addEventListener("tzgq:connect-node", connect);
    return () => window.removeEventListener("tzgq:connect-node", connect);
  }, [detail]);
  useEffect(() => {
    const clear = () => { cancelPointer(); setLinkFrom(undefined); };
    window.addEventListener("btb:tour-reset", clear);
    return () => window.removeEventListener("btb:tour-reset", clear);
  }, []);
  const [hoveredQuest, setHoveredQuest] = useState<string | null>(null);
  const [cursor, setCursor] = useState<Point>();
  const [showIds, setShowIds] = useState(false);
  const [wheelHint, setWheelHint] = useState(() => localStorage.getItem("tzgq.hideWheelHint") !== "true");
  const [wheelHintFaded, setWheelHintFaded] = useState(false);
  useEffect(() => {
    if (!wheelHint) return;
    const timer = setTimeout(() => setWheelHintFaded(true), 3000);
    return () => clearTimeout(timer);
  }, [wheelHint]);
  const [resizing, setResizing] = useState(false);
  const resizeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(resizeTimer.current), []);
  const [clipboardStatus, setClipboardStatus] = useSiteNotice();
  useEffect(() => {
    const keys = (event: KeyboardEvent) => setShowIds(event.ctrlKey && event.shiftKey && !document.querySelector(".modal-root[open]"));
    const reset = () => setShowIds(false);
    window.addEventListener("keydown", keys);
    window.addEventListener("keyup", keys);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", keys);
      window.removeEventListener("keyup", keys);
      window.removeEventListener("blur", reset);
    };
  }, []);
  useEffect(() => {
    const notice = (event: Event) => setClipboardStatus({ key: (event as CustomEvent<string>).detail });
    window.addEventListener("tzgq:notice", notice);
    return () => window.removeEventListener("tzgq:notice", notice);
  }, []);
  useEffect(() => {
    if (!clipboardStatus) return;
    const timer = setTimeout(() => setClipboardStatus(undefined), 2400);
    return () => clearTimeout(timer);
  }, [clipboardStatus]);
  useEffect(() => { setLinkFrom(undefined); setEdgeHit(undefined); setHoveredQuest(null); }, [campaignId, chapterId, pageId]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      cancelPointer();
      setLinkFrom(undefined);
    };
    window.addEventListener("keydown", cancel);
    return () => { window.removeEventListener("keydown", cancel); setDragPreview(null); };
  }, [setDragPreview]);
  const viewport = useRef<HTMLDivElement>(null);
  const [loadingPage, setLoadingPage] = useState(false);
  useLayoutEffect(() => {
    if (!demoFrame || !viewport.current) return;
    const root = viewport.current;
    root.dataset.tourReady = "false";
    let canceled = false;
    const timer = setTimeout(() => setLoadingPage(true), 150);
    async function ready() {
      await pageArt(JSON.stringify([campaignId, chapterId, pageId]));
      await new Promise(requestAnimationFrame);
      if (canceled) return;
      const images = root.querySelectorAll<SVGImageElement>("[data-quest] image.node-icon, [data-quest] image.node-frame");
      const urls = new Set(Array.from(images, image => image.href.baseVal));
      await Promise.allSettled([...urls].map(url => {
        const image = new Image();
        image.src = url;
        return image.decode();
      }));
      if (canceled) return;
      clearTimeout(timer);
      root.dataset.tourReady = "true";
      setLoadingPage(false);
    }
    void ready();
    return () => { canceled = true; clearTimeout(timer); };
  }, [campaignId, chapterId, pageId]);
  const widthLabel = useRef<HTMLSpanElement>(null);
  const space = useRef(false);
  const [moving, setMoving] = useState(false);
  type EdgeHit = { index: number; at: Point; waypoint?: number };
  const [edgeHit, setEdgeHit] = useState<EdgeHit>();
  const finger = useRef<{ id?: string; moved: boolean; edge?: EdgeHit } | null>(null);
  const heldMenu = useRef<Point | null>(null);
  const lastTap = useRef<{ id?: string; at: number; x: number; y: number } | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinching = useRef(false);
  const drag = useRef<{ kind: "pan" | "node" | "link" | "point" | "marquee" | "resize-page"; id?: string; ids?: string[]; index?: number; point?: number; edge?: ResizeDirection; screenToPage?: DOMMatrix; px: number; py: number; ox: number; oy: number } | null>(null);
  const [pageSize, setPageSize] = useState<ReturnType<typeof resizePageBounds> | null>(null);
  /** Where the lines stood when a page edge was released, counted from the page's new corner. */
  const [heldFrame, setHeldFrame] = useState<{ key: string; x: number } | null>(null);
  const [hoverHandle, setHoverHandle] = useState<number | null>(null);
  const [oversized, setOversized] = useState(false);
  const [handleSize, setHandleSize] = useState({ x: 6, y: 6 });
  const dragPointer = useRef<{ clientX: number; clientY: number } | null>(null);
  const autoScrollFrame = useRef(0);
  const capture = useRef<{ node: Element; id: number } | null>(null);
  function releaseNode() {
    const held = capture.current;
    capture.current = null;
    if (held?.node.hasPointerCapture(held.id)) held.node.releasePointerCapture(held.id);
    cancelAnimationFrame(autoScrollFrame.current);
    autoScrollFrame.current = 0;
    dragPointer.current = null;
  }
  function cancelPointer() {
    drag.current = null;
    releaseNode();
    press.clear();
    touches.current.clear();
    finger.current = null;
    heldMenu.current = null;
    setMoving(false);
    pinching.current = false;
    if (useEditor.getState().dragPreview) setDragPreview(null);
    setDraftLink(null);
    setMarquee(null);
    setPageSize(null);
  }
  useEffect(() => {
    // Switching to another app can swallow the release, which would leave the drag hanging.
    const leave = () => { if (capture.current || drag.current) cancelPointer(); };
    window.addEventListener("blur", leave);
    if (!demoFrame) return () => {
      window.removeEventListener("blur", leave);
      releaseNode();
    };
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("blur", leave);
      document.documentElement.removeEventListener("pointerleave", leave);
      releaseNode();
    };
  }, []);
  const [spaceDown, setSpaceDown] = useState(false);
  const [marquee, setMarquee] = useState<{ start: { x: number; y: number }; end: { x: number; y: number } } | null>(null);
  const [draftLink, setDraftLink] = useState<{ source: Point; target: Point } | null>(null);

  const campaign = config.campaigns.find((entry) => entry.id === campaignId);
  const page = campaign?.chapters.find((entry) => entry.id === chapterId)?.pages.find((entry) => entry.id === pageId);
  const quests = pageNodes(campaign, chapterId, pageId);
  const [linkingAt, setLinkingAt] = useState<Point>();
  // Selecting a "choose only one" quest also marks the quests it competes with.
  const rivals = new Set(quests.flatMap(quest => quest.exclusiveGroup && selectedIds(selection).includes(quest.id) ? [quest.exclusiveGroup] : []));
  const edges = currentEdges({ config, campaignId, chapterId, pageId });
  const drawn = visibleEdges(edges, quests);
  const edgeOptions = (edge: typeof edges[number], index: number) => [
    { label: uiText(edge.hidden ? "ui.edges.show" : "ui.edges.hide"), disabled: !!edge.decorative && !edge.hidden,
      run: () => useEditor.getState().toggleEdge(index, "hidden") },
    { label: uiText(edge.decorative ? "ui.edges.require" : "ui.edges.decorate"),
      run: () => useEditor.getState().toggleEdge(index, "decorative") },
  ];

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (document.querySelector(".modal-root[open]")) return;
      const control = event.target instanceof Element && event.target.closest("button, input, textarea, select");
      if (event.code === "Space" && !control) {
        space.current = true;
        setSpaceDown(true);
        event.preventDefault();
      }
    };
    const up = (event: KeyboardEvent) => {
      if (event.code === "Space") {
        space.current = false;
        setSpaceDown(false);
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useEffect(() => {
    const node = viewport.current;
    if (!node || !page) return;
    const onWheel = (event: WheelEvent) => {
      const editor = useEditor.getState();
      const action = canvasWheelAction(event, selectedIds(editor.selection).length > 0, node.clientHeight);
      event.preventDefault();
      if (action.kind === "resize") {
        if (!editor.resizeSelectedNodes(action.steps)) return;
        setResizing(true);
        clearTimeout(resizeTimer.current);
        resizeTimer.current = setTimeout(() => setResizing(false), NODE_RESIZE_GAP_MS);
        return;
      }
      if (action.kind === "pan") {
        node.scrollBy(action.x, action.y);
        return;
      }
      const cursor = { x: event.clientX, y: event.clientY };
      zoomGraphAt(node, clampGraphZoom(editor.zoom) * action.factor, cursor);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [page]);

  const full = !journal && bookTarget.kind === "full";
  const projected = canvasViewport(projectBook(config.campaigns, bookTarget, skinId), skinId);
  const viewportBook = full && view ? { ...projected, ...view } : projected;
  const book = journal ? { ...viewportBook, width: JOURNAL_FLOW.inner.width, height: JOURNAL_FLOW.inner.height, border: 0 }
    : pageOnly && page ? { ...viewportBook, width: page.width, height: page.height } : viewportBook;
  const authored = page ?? book;
  const inset = pageInset(book, authored);
  const chapter = campaign?.chapters.find(entry => entry.id === chapterId);
  const layers = useMemo(() => effectiveLayers(config, layerScope === "book" ? undefined : chapter,
    layerScope === "page" ? page : undefined), [config, chapter, page, layerScope]);
  const pictures = useMemo(() => {
    if (!chapter || !page) return [];
    return layers.flatMap(layer => {
      const chosen = resolveBackground(layer);
      const url = backgroundUrls[layer.assetId];
      const pixels = backgroundSizes[layer.assetId];
      if (!url || !pixels || !layer.visible) return [];
      const area = backgroundArea(full ? bookTarget : { kind: "desktop" }, skinId, book, page, chosen.scroll);
      const whole = full && chosen.scroll === "fixed" && !chosen.placement && chosen.fit !== "original";
      const box = whole ? { x: (area.width - book.width) / 2, y: 0, width: book.width, height: book.height } : layerPlacement(chosen, pixels, area);
      return [{ ...layer, ...chosen, url, pixels, box }];
    });
  }, [chapter, page, layers, backgroundUrls, backgroundSizes, book.width, book.height, full, bookTarget, skinId]);
  const bounds = canvasContentBounds(authored, quests);
  // Off-page stickers need room in the editor only. Keep the actual page,
  // guide and export bounds independent of their placement.
  for (const { scroll, box } of pictures) {
    if (scroll === "fixed") continue;
    bounds.left = Math.min(bounds.left, box.x);
    bounds.top = Math.min(bounds.top, box.y);
    bounds.right = Math.max(bounds.right, box.x + box.width);
    bounds.bottom = Math.max(bounds.bottom, box.y + box.height);
  }
  if (journal && pageSize) bounds.bottom = Math.max(bounds.bottom, pageSize.height + 24);
  const startX = Math.min(bounds.left, -book.width / 2);
  const startY = Math.min(bounds.top, -book.height / 2);
  const left = startX - book.width / zoom;
  const top = startY - book.height / zoom;
  const desktop = bookTarget.kind === "desktop";
  const guideWidth = journal ? JOURNAL_FLOW.inner.width : visibleCanvasGuide(bookTarget, skinId, page ?? undefined).width;
  const frameKey = `${campaignId}/${chapterId}/${pageId}/${skinId}/${JSON.stringify(bookTarget)}/${page?.width}`;
  // The game centres every page. The lines stay put while an edge is dragged. In a book of fixed size they only
  // limit the width, so they also stay after the release and move just enough to contain the page.
  // In a full-screen book they show what each screen cuts off, which depends on the middle of the page.
  // A page wider than a phone or custom book starts at its left edge.
  const guideMiddle = ((page?.width ?? 0) - guideWidth) / 2;
  const guideHome = !full && heldFrame?.key === frameKey ? heldFrame.x : full || desktop ? guideMiddle : Math.min(0, guideMiddle);
  const guideX = full || !pageSize || pageSize.width > guideWidth ? guideHome
    : Math.max(pageSize.x + pageSize.width - guideWidth, Math.min(guideHome, pageSize.x));
  const guide = { x: guideX, width: guideWidth };
  // The book grows with its widest page up to the largest canvas, so a page may reach the guide line.
  const maxWidth = desktop || full || bookTarget.kind === "phone" ? guide.width : undefined;
  const phoneLimit = guide.x + guide.width;
  // The page stays in the middle of a full-screen book, so the phone's edges are as far from the middle on both sides.
  const phoneHalf = full ? fullGuides(skinId).phone.width / 2 : 0;
  const pageMiddle = (page?.width ?? 0) / 2;
  const editingWidth = Math.max(bounds.right, book.width - inset.x) - left + book.width / zoom;
  // The flowchart scrolls no farther than its page, but a short page can still stand anywhere in the view.
  const editingHeight = (journal ? Math.max(bounds.bottom, book.height / zoom) : Math.max(bounds.bottom, book.height - inset.y) + book.height / zoom) - top;
  const phoneLabel = uiText("ui.phoneViewWidthWidth").replace("{width}", String(guide.width));
  const updatePhoneLabel = () => {
    const node = viewport.current;
    const label = widthLabel.current;
    if (!node || !label) return;
    const boundary = (phoneLimit - left) * node.clientWidth / book.width * zoom - node.scrollLeft;
    const x = Math.max(4, boundary + 4);
    label.style.left = `${x}px`;
    node.toggleAttribute("data-width-label-in-header", x + label.offsetWidth + 4 > node.clientWidth);
  };

  // Native scrolling moves the whole SVG immediately. Compensate fixed images,
  // masks and handles together, without waiting for a React state commit.
  const hasFixed = pictures.some(l => l.scroll === "fixed");
  const updateFixed = () => {
    const el = viewport.current;
    if (!hasFixed || !el || !el.clientWidth || !el.clientHeight) return;
    const x = left + el.scrollLeft * book.width / (zoom * el.clientWidth);
    const y = top + el.scrollTop * book.height / (zoom * el.clientHeight);
    el.style.setProperty("--fixed-layer-origin", `translate(${x}px, ${y}px)`);
  };
  const viewportOrigin = useRef<{ key: string; x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    const key = `${campaignId}/${chapterId}/${pageId}/${skinId}/${JSON.stringify(bookTarget)}`;
    const previous = viewportOrigin.current;
    const x = -inset.x - startX;
    const y = -Math.max(journal ? 6 : 0, inset.y) - startY;
    if (previous?.key === key) {
      node.scrollBy((-startX - previous.x) * node.clientWidth / book.width * zoom,
        (-startY - previous.y) * node.clientHeight / book.height * zoom);
    } else {
      node.scrollLeft = (x * zoom + book.width) * node.clientWidth / book.width;
      node.scrollTop = (y * zoom + book.height) * node.clientHeight / book.height;
    }
    updateFixed();
    viewportOrigin.current = { key, x: -startX, y: -startY };
  }, [campaignId, chapterId, pageId, bookTarget, skinId, inset.x, inset.y, startX, startY, book.width, book.height, zoom]);

  useLayoutEffect(() => {
    const svg = viewport.current?.querySelector<SVGSVGElement>(".quest-map-svg");
    if (!svg) return;
    const measure = () => {
      updateFixed();
      updatePhoneLabel();
      const matrix = svg.getScreenCTM();
      if (!matrix || !matrix.a || !matrix.d) return;
      // Avoid oversized foreignObject surfaces. Native SVG uses individual node
      // images and cropped edge images instead of a page-sized compositing layer.
      const pixels = Math.abs(matrix.a * matrix.d) * window.devicePixelRatio ** 2;
      setOversized(!!layer && layer.width * layer.height * pixels > 4096 ** 2);
      const x = 6 / Math.abs(matrix.a), y = 6 / Math.abs(matrix.d);
      setHandleSize(old => Math.abs(old.x - x) < 0.001 && Math.abs(old.y - y) < 0.001 ? old : { x, y });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    const container = viewport.current?.closest(".package-scaled");
    if (container) observer.observe(container);
    window.addEventListener("resize", measure);
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); };
  }, [layer?.width, layer?.height, page, zoom, editingWidth, editingHeight, bookTarget.kind, book.width, book.height, left, top, hasFixed, phoneLimit, phoneLabel]);

  const exported = nativeGraphArtwork() || oversized ? undefined : layer;
  const textures = useNodeTextures(journal ? undefined : exported?.nodes);

  if (!page) return <div className="grid h-full place-items-center text-[var(--muted)]">{uiText("ui.pageNotFound")}</div>;
  const draftPage = pageSize ?? { x: 0, y: 0, width: page.width, height: page.height };
  const selected = layers.find(l => l.id === activeLayer) ?? layers.filter(l => l.aboveGraph).at(-1) ?? layers.at(-1);
  const scrollBackground = pictures.find(l => l.id === selected?.id);
  // Placements of fixed pictures count from the desktop canvas in the middle of a full-screen book.
  const fixedShift = full ? (book.width - fullGuides(skinId).desktop.width) / 2 : 0;
  const origin = (scroll?: string) => scroll === "fixed" ? { x: fixedShift, y: 0 } : draftPage;
  const fixedClass = (scroll?: string) => scroll === "fixed" ? "fixed-layer-origin" : undefined;
  const paintLayers = (above: boolean) => <g pointerEvents="none">
    {pictures.filter(l => l.aboveGraph === above).map(l => {
      const box = l === scrollBackground && layerPreview ? layerPreview : l.box;
      const offset = origin(l.scroll);
      const limit = l.scroll === "fixed" ? book : draftPage;
      const left = box.x + (l.scroll === "fixed" ? fixedShift : 0);
      const overflow = left < 0 || box.y < 0 || left + box.width > limit.width || box.y + box.height > limit.height;
      return <g key={l.id} data-layer={l.id} mask={overflow ? `url(#${layerMask}-${l.scroll})` : undefined}>
        <g className={fixedClass(l.scroll)}>
          <ScrollBackground background={l} url={l.url} x={offset.x + box.x} y={offset.y + box.y} width={box.width} height={box.height} />
        </g>
      </g>;
    })}
  </g>;
  const pointOf = (event: { clientX: number; clientY: number }) => {
    const rect = viewport.current!.querySelector(".quest-map-svg")!.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * editingWidth / rect.width + left, y: (event.clientY - rect.top) * editingHeight / rect.height + top };
  };

  const updatePageDrag = (event: { clientX: number; clientY: number }) => {
    const current = drag.current;
    if (!current) return;
    if (current.kind === "resize-page" && current.edge && current.screenToPage) {
      // The SVG moves under a captured pointer during edge scrolling.
      const inverse = journal ? viewport.current?.querySelector<SVGSVGElement>("svg.quest-map-svg")?.getScreenCTM()?.inverse() : undefined;
      const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse ?? current.screenToPage);
      setPageSize(resizePageBounds(page, current.edge, { x: point.x - current.ox, y: point.y - current.oy },
        pageContentBounds(quests), journal ? guide.width : maxWidth, journal ? Infinity : undefined));
    }
    if (current.kind !== "node" || !current.id) return;
    if (!useEditor.getState().dragPreview && Math.hypot(event.clientX - current.px, event.clientY - current.py) < 2) return;
    const point = pointOf(event);
    const ids = current.ids ?? [current.id];
    const origin = quests.find(quest => quest.id === current.id);
    if (!origin) return;
    const raw = snapToAxes({ x: point.x + current.ox, y: point.y + current.oy }, quests.filter(({ id }) => !ids.includes(id)));
    const delta = { x: Math.round(raw.x - origin.x), y: Math.round(raw.y - origin.y) };
    // The tour grid is 16 units. Snap near the illustrated destination.
    if (viewport.current?.closest('[data-demo-step="drag"]') && Math.abs(delta.x - 16) <= 6 && Math.abs(delta.y) <= 6) {
      delta.x = 16;
      delta.y = 0;
    }
    const positions = Object.fromEntries(quests.filter(quest => ids.includes(quest.id))
      .map(quest => [quest.id, { x: quest.x + delta.x, y: quest.y + delta.y }]));
    setDragPreview({ kind: "nodes", positions, delta, pointer: point });
  };

  const autoScrollDrag = () => {
    autoScrollFrame.current = 0;
    const node = viewport.current;
    const pointer = dragPointer.current;
    if (!node || !pointer || !drag.current) return;
    const bounds = node.getBoundingClientRect();
    const speed = (position: number, start: number, end: number) =>
      Math.max(-16, Math.min(16, (Math.max(0, position - end + 20) - Math.max(0, start + 20 - position)) / 2));
    const dx = drag.current.kind === "resize-page" ? 0 : speed(pointer.clientX, bounds.left, bounds.right);
    const dy = speed(pointer.clientY, bounds.top, bounds.bottom);
    if (dx || dy) {
      node.scrollBy(dx, dy);
      autoScrollFrame.current = requestAnimationFrame(autoScrollDrag);
    }
  };

  // Measure in screen pixels so the touch target survives both GUI and graph zoom.
  // Keep the SVG hit area unchanged for mouse and pen.
  const touchWaypoint = (node: Element, x: number, y: number) => {
    let nearest: SVGCircleElement | undefined;
    let distance = Infinity;
    for (const dot of node.querySelectorAll<SVGCircleElement>("circle[data-waypoint]")) {
      const box = dot.getBoundingClientRect();
      const d = Math.hypot(x - box.x - box.width / 2, y - box.y - box.height / 2);
      if (d <= Math.max(12, box.width / 2) && d < distance) {
        distance = d;
        nearest = dot;
      }
    }
    return nearest;
  };
  const activeEdge = edgeHit && selection?.kind === "edge" && selection.index === edgeHit.index ? edges[edgeHit.index] : undefined;
  const selectedPoint = edgeHit?.waypoint === undefined ? undefined : activeEdge?.waypoints?.[edgeHit.waypoint];
  const contextMenu = (x: number, y: number, target: Element) => {
    const store = useEditor.getState();
    const id = target.closest("[data-quest]")?.getAttribute("data-quest");
    const edgeIndex = target.closest("[data-edge-index]")?.getAttribute("data-edge-index");
    const chain = (source: string, axis: "x" | "y") => {
      if (!store.generateChain(1, axis, source, undefined, journal ? (axis === "x" ? JOURNAL_COLUMN_STEP : JOURNAL_ROW_STEP) : undefined)) store.notifyPlacement();
    };
    if (id) {
      if (!selectedIds(store.selection).includes(id)) select({ kind: "quest", id });
      const multi = selectedIds(useEditor.getState().selection).length > 1;
      openContextMenu(x, y, [
        ...multi ? [] : [
          ...journal ? [
            { label: uiText("ui.viewInBook"), run: () => { select({ kind: "quest", id }); setDisplay("package"); } },
            { label: uiText("ui.spaceSiblingsVertically"), run: () => {
              const quest = quests.find(entry => entry.id === id);
              const parent = quest?.deps[0];
              const siblings = parent ? quests.filter(entry => entry.deps[0] === parent && entry.x === quest?.x) : [];
              if (siblings.length < 2) return;
              const ordered = [...siblings].sort((a, b) => a.y - b.y);
              const top = Math.max(JOURNAL_NODE_MIN_Y, ordered[0].y);
              ordered.forEach((entry, index) => useEditor.getState().moveQuest(entry.id, entry.x, top + index * JOURNAL_ROW_STEP));
            } },
          ] : [],
          { label: uiText("ui.openDetails"), run: () => window.dispatchEvent(new Event("tzgq:edit-detail")) },
          { label: uiText("ui.edit"), run: () => window.dispatchEvent(new Event("tzgq:inspect-quest")) },
          { label: uiText("ui.copyID"), run: async () => {
            try {
              await navigator.clipboard.writeText(id);
              setClipboardStatus({ key: "ui.questIDCopied" });
            } catch {
              setClipboardStatus({ key: "ui.couldNotAccessTheSystemClipboard" });
            }
          } },
          ...campaign ? [adminCommandMenu("quest", id, campaign.id)] : [],
          { label: uiText("ui.addSuccessor"), run: () => chain(id, "x") },
          { label: uiText("ui.addBranch"), run: () => chain(id, "y") },
          { label: uiText("ui.addFork"), run: () => {
            if (!store.addFork(id, journal ? JOURNAL_COLUMN_STEP : NODE_STEP, journal ? JOURNAL_ROW_STEP : NODE_STEP)) store.notifyPlacement();
          } },
          { tour: "link", label: uiText("ui.clickToConnectTasks"), run: () => setLinkFrom(id) },
          ...linkMenu(id),
        ],
        ...multi ? [{ label: uiText("ui.makeExclusive"), run: () => store.setExclusive(selectedIds(useEditor.getState().selection)) }] : [],
        { label: uiText("ui.copy"), run: store.copyNodes },
        { label: uiText("ui.delete"), run: store.deleteSelection },
      ]);
      return;
    }
    if (edgeIndex !== undefined && edgeIndex !== null) {
      const index = Number(edgeIndex);
      const edge = edges[index];
      if (!edge) return;
      const routes = [["tree", "ui.tree"], ["orthogonal", "ui.orthogonal"], ["angled", "ui.angled"], ["diagonal", "ui.diagonal"], ["manual", "ui.manual"]] as const;
      select({ kind: "edge", index });
      openContextMenu(x, y, [
        { label: uiText("ui.connectionStyle"), children: routes.map(([route, label]) => ({ label: uiText(label), run: () => store.setEdgeRoute(index, route) })) },
        { label: uiText("ui.clearWaypoints"), disabled: !edge.waypoints?.length, run: () => store.clearWaypoints(index) },
        ...edgeOptions(edge, index),
        { label: uiText(edge.decorative ? "ui.deleteConnection" : "ui.removeDependency"), run: () => store.deleteSelection() },
      ]);
      return;
    }
    const point = snapToAxes(pointOf({ clientX: x, clientY: y }), quests);
    openContextMenu(x, y, [
      { label: uiText("ui.newQuest"), children: (Object.keys(conditionChoices) as Condition["type"][]).filter(offered).map(type => ({
        ...structureMenu(type, conditionChoices[type][1]), icon: <EntryTypeIcon source={conditionChoices[type][0]} />, run: () => {
          const condition = blankCondition("confirm", type);
          const created = addQuest(point.x, point.y, condition);
          if (created) setCreation({ id: created, condition });
        },
      })) },
      { label: uiText("ui.link.here"), disabled: !campaign || quests.length === campaign.quests.length, run: () => setLinkingAt(point) },
      { label: uiText("ui.paste"), disabled: !store.clipboard, children: [
        { label: `${uiText("ui.pasteNodesWithInternalDependencies")} · Ctrl/⌘ V`, run: () => { if (!store.pasteNodes()) store.notifyPlacement(); } },
        { label: `${uiText("ui.pasteNodesWithoutDependencies")} · Ctrl/⌘ Shift V`, run: () => { if (!store.pasteNodes(false)) store.notifyPlacement(); } },
        { label: uiText("ui.link.paste"), disabled: !store.linkable().length, run: () => { if (!store.pasteLinks()) store.notifyPlacement(); } },
      ] },
    ]);
  };

  // The transparent polyline handles both pointer and touch input. Give it
  // exactly the path painted by the journal sprites, including while dragging.
  const routed = dragPreview?.kind === "nodes" ? quests.map(q => ({ ...q, ...dragPreview.positions[q.id] })) : quests;
  const journalPath = journal ? journalPathRouter(routed) : undefined;
  const byId = new Map(routed.map(q => [q.id, q]));
  const edgePaths = edges.map((edge, index) => {
    const waypoints = edge.waypoints?.map((point, pointIndex) =>
      dragPreview?.kind === "waypoint" && dragPreview.edge === index && dragPreview.index === pointIndex ? dragPreview.point : point);
    const hidden = edgeHidden(edge, byId.get(edge.to));
    const routes = hidden ? edges : drawn;
    const points = journalPath ? journalPath({ ...edge, waypoints }, routes)
      : edgePolyline(routed, { ...edge, waypoints }, skinId, routes, undefined, edgeWidth);
    return { edge, hidden, points, waypoints, arrow: !edge.decorative };
  });

  return (
    <>
    {loadingPage && <small data-tour-page-loading role="status" className="absolute right-2 top-2 z-50 rounded bg-black/75 px-2 text-white pointer-events-none">{uiText("ui.loadingTextures")}</small>}
    <div
      ref={viewport}
      data-tour="canvas" className="quest-map-stage graph-embedded"
      tabIndex={0}
      aria-label={uiText("ui.questCanvas")}
      style={{ cursor: linkFrom ? "crosshair" : spaceDown ? "grab" : "default", touchAction: "none", overflow: "auto" }}
      onScroll={() => {
        updateFixed();
        updatePhoneLabel();
        if (dragPointer.current) updatePageDrag(dragPointer.current);
      }}
      onClickCapture={event => {
        if (press.suppressClick()) { event.preventDefault(); event.stopPropagation(); }
      }}
      onContextMenu={event => {
        event.preventDefault();
        if (!touches.current.size) contextMenu(event.clientX, event.clientY, event.target as Element);
      }}
      onPointerDownCapture={(event) => {
        if (event.pointerType !== "touch" || (event.target as Element).closest("[data-layer-handles]")) return;
        const hit = event.target as Element;
        const dot = !linkFrom && !hit.closest("[data-quest]") ? touchWaypoint(event.currentTarget, event.clientX, event.clientY) : undefined;
        const target = dot ?? hit;
        const line = target.closest<SVGElement>("[data-edge-index]");
        const edge = line ? { index: Number(line.dataset.edgeIndex), at: pointOf(event),
          waypoint: dot ? Number(dot.dataset.waypoint) : undefined } : undefined;
        if (heldMenu.current) closeContextMenu();
        heldMenu.current = null;
        press.begin(event, (x, y) => {
          heldMenu.current = { x, y };
          lastTap.current = null;
          drag.current = null;
          setDragPreview(null);
          setMarquee(null);
          setEdgeHit(edge);
          contextMenu(x, y, target);
        });
        touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (touches.current.size === 1) {
          if (target.closest("[data-page-resize]") || backgroundUnlocked) return;
          const id = target.closest("[data-quest]")?.getAttribute("data-quest") ?? undefined;
          const ids = selectedIds(selection);
          const quest = quests.find(q => q.id === id && ids.includes(q.id));
          const point = pointOf(event);
          const start = { px: event.clientX, py: event.clientY };
          const node = event.currentTarget;
          finger.current = { id, moved: false, edge };
          const waypoint = edge?.waypoint === undefined ? undefined : edges[edge.index]?.waypoints?.[edge.waypoint];
          drag.current = edge && waypoint ? { ...start, kind: "point", index: edge.index, point: edge.waypoint,
            ox: waypoint.x - point.x, oy: waypoint.y - point.y }
            : quest ? { ...start, kind: "node", id, ids, ox: quest.x - point.x, oy: quest.y - point.y }
            : !id && !edge && multi ? { ...start, kind: "marquee", ox: point.x, oy: point.y }
            : { ...start, kind: "pan", ox: node.scrollLeft, oy: node.scrollTop };
          node.setPointerCapture(event.pointerId);
          event.stopPropagation();
          event.preventDefault();
          return;
        }
        finger.current = null;
        lastTap.current = null;
        setPageSize(null);
        setMoving(true);
        releaseNode();
        press.clear();
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        pinching.current = true;
        drag.current = null;
        setDraftLink(null);
        setDragPreview(null);
        setMarquee(null);
      }}
      onPointerDown={(event) => {
        if (event.button === 1 || space.current || event.ctrlKey || event.metaKey) {
          const scroll = viewport.current;
          drag.current = { kind: "pan", px: event.clientX, py: event.clientY, ox: scroll?.scrollLeft ?? 0, oy: scroll?.scrollTop ?? 0 };
          event.currentTarget.setPointerCapture(event.pointerId);
        } else if (event.button === 0) {
          const point = pointOf(event);
          drag.current = { kind: "marquee", px: event.clientX, py: event.clientY, ox: point.x, oy: point.y };
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onPointerLeave={() => setCursor(undefined)}
      onPointerMove={(event) => {
        // The button went up while another window had the pointer.
        if (event.isTrusted && event.pointerType === "mouse" && !event.buttons && drag.current) return cancelPointer();
        if (event.pointerType !== "touch" && viewport.current?.querySelector(".quest-map-svg")) setCursor(pointOf(event));
        if (capture.current) {
          if (capture.current.id !== event.pointerId) return;
          const leftDemo = demoFrame && (event.clientX < 0 || event.clientY < 0 ||
            event.clientX >= innerWidth || event.clientY >= innerHeight);
          if (event.buttons === 0 || leftDemo) {
            cancelPointer();
            return;
          }
        }
        press.move(event);
        const held = heldMenu.current;
        if (held && Math.hypot(event.clientX - held.x, event.clientY - held.y) > 8) {
          closeContextMenu();
          heldMenu.current = null;
        }
        if (event.pointerType === "touch" && touches.current.has(event.pointerId)) {
          const [a, b] = touches.current.values();
          touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
          if (pinching.current) {
            const [nextA, nextB] = touches.current.values();
            if (!b || !nextB) return;
            const previousDistance = Math.hypot(a.x - b.x, a.y - b.y);
            if (!previousDistance) return;
            const factor = Math.hypot(nextA.x - nextB.x, nextA.y - nextB.y) / previousDistance;
            zoomGraphAt(event.currentTarget, zoom * factor,
              { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
              { x: (nextA.x + nextB.x) / 2, y: (nextA.y + nextB.y) / 2 });
            return;
          }
        }
        const current = drag.current;
        if (!current) return;
        const pending = event.pointerType === "touch" ? finger.current : null;
        if (pending && !pending.moved) {
          if (Math.hypot(event.clientX - current.px, event.clientY - current.py) <= 8) return;
          pending.moved = true;
          if (current.kind === "point") setEdgeHit(pending.edge);
          lastTap.current = null;
          setMoving(true);
        }
        if (current.kind === "pan" && pending) {
          const node = event.currentTarget;
          const bounds = node.getBoundingClientRect();
          node.scrollTo(current.ox + (current.px - event.clientX) * node.clientWidth / bounds.width,
            current.oy + (current.py - event.clientY) * node.clientHeight / bounds.height);
          return;
        }
        if (current.kind === "pan") {
          viewport.current?.scrollTo(current.ox - event.clientX + current.px, current.oy - event.clientY + current.py);
          updateFixed();
        }
        if (current.kind === "link") {
          const source = quests.find(quest => quest.id === current.id);
          if (source) setDraftLink({ source, target: pointOf(event) });
        }
        if (current.kind === "node" || current.kind === "resize-page") {
          dragPointer.current = { clientX: event.clientX, clientY: event.clientY };
          updatePageDrag(event);
          if ((current.kind === "node" || (journal && current.edge?.y === 1)) && !autoScrollFrame.current) autoScrollFrame.current = requestAnimationFrame(autoScrollDrag);
        }
        if (current.kind === "marquee" && Math.hypot(event.clientX - current.px, event.clientY - current.py) >= 4) {
          setMarquee({ start: { x: current.ox, y: current.oy }, end: pointOf(event) });
        }
        if (current.kind === "point" && current.index !== undefined && current.point !== undefined) {
          const point = pointOf(event);
          setDragPreview({ kind: "waypoint", edge: current.index, index: current.point,
            point: { x: Math.round(point.x + (pending ? current.ox : 0)), y: Math.round(point.y + (pending ? current.oy : 0)) }, pointer: point });
        }
      }}
      onLostPointerCapture={event => {
        if (capture.current?.id === event.pointerId || (event.target === event.currentTarget && touches.current.has(event.pointerId))) cancelPointer();
      }}
      onPointerUp={(event) => {
        if (capture.current && capture.current.id !== event.pointerId) return;
        releaseNode();
        press.clear();
        heldMenu.current = null;
        touches.current.delete(event.pointerId);
        if (!touches.current.size) setMoving(false);
        const pending = event.pointerType === "touch" ? finger.current : null;
        finger.current = null;
        if (pending && !pending.moved && drag.current) {
          const currentStart = drag.current;
          drag.current = null;
          const { id } = pending;
          const recent = lastTap.current;
          const tapDistance = Math.hypot(event.clientX - currentStart.px, event.clientY - currentStart.py);
          lastTap.current = null;
          if (tapDistance > 8) return;
          if (linkFrom) {
            if (id === linkFrom || pending.edge) return;
            if (id) addDep(linkFrom, id);
            setLinkFrom(undefined);
          } else if (pending.edge) {
            setEdgeHit(pending.edge);
            select({ kind: "edge", index: pending.edge.index });
          } else if (!id) {
            select(null);
            if (multi || tapDistance > 3) return;
            // A second tap on the same empty spot adds a quest there, like a double-click.
            if (recent && !recent.id && event.timeStamp - recent.at < 350
              && Math.hypot(event.clientX - recent.x, event.clientY - recent.y) <= 24) {
              const point = pointOf(event);
              addQuest(point.x, point.y);
            } else lastTap.current = { at: event.timeStamp, x: event.clientX, y: event.clientY };
          } else if (multi) {
            const old = selectedIds(selection);
            const ids = old.includes(id) ? old.filter(q => q !== id) : [...old, id];
            select(ids.length > 1 ? { kind: "quests", ids } : ids.length ? { kind: "quest", id } : null);
          } else {
            select({ kind: "quest", id });
            if (tapDistance <= 3 && recent?.id === id && event.timeStamp - recent.at < 350) {
              window.dispatchEvent(new Event("tzgq:edit-detail"));
            } else if (tapDistance <= 3) lastTap.current = { id, at: event.timeStamp, x: event.clientX, y: event.clientY };
          }
          return;
        }
        if (event.pointerType === "touch" && pinching.current) {
          if (!touches.current.size) pinching.current = false;
          return;
        }
        const current = drag.current;
        if (current?.kind === "marquee") {
          const moved = Math.hypot(event.clientX - current.px, event.clientY - current.py) >= 4;
          const ids = moved ? pointsInMarquee(quests, { x: current.ox, y: current.oy }, pointOf(event)).map(({ id }) => id) : [];
          select(ids.length > 1 ? { kind: "quests", ids } : ids.length ? { kind: "quest", id: ids[0] } : null);
          setMarquee(null);
        }
        if (current?.kind === "link" && current.id) {
          const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-quest]");
          const target = hit?.getAttribute("data-quest");
          if (target) addDep(current.id, target);
        }
        dragPointer.current = null;
        if ((current?.kind === "resize-page" && pageSize) || current?.kind === "node") {
          const node = viewport.current!;
          const svg = node.querySelector<SVGSVGElement>(".quest-map-svg")!;
          const before = svg.getScreenCTM();
          let shift: Point | undefined;
          flushSync(() => {
            if (current.kind === "resize-page" && pageSize) {
              shift = { x: -pageSize.x, y: -pageSize.y };
              resizePage(pageSize.width, pageSize.height, shift);
              setHeldFrame({ key: `${frameKey.slice(0, frameKey.lastIndexOf("/"))}/${pageSize.width}`, x: guide.x + shift.x });
              setPageSize(null);
            } else {
              shift = finishDrag();
            }
          });
          // Expansion moves the page origin in data and can also change the fitted book scale.
          let after = svg.getScreenCTM();
          if (shift && (shift.x || shift.y) && before && after) {
            const editor = useEditor.getState();
            const correctedZoom = clampGraphZoom(editor.zoom * before.a / after.a);
            if (Math.abs(correctedZoom - editor.zoom) > 0.001) {
              flushSync(() => editor.setZoom(correctedZoom, editor.pan));
              after = svg.getScreenCTM() ?? after;
            }
            const target = new DOMPoint(shift.x, shift.y).matrixTransform(after);
            const rect = svg.getBoundingClientRect();
            node.scrollBy((target.x - before.e) * svg.clientWidth / rect.width,
              (target.y - before.f) * svg.clientHeight / rect.height);
          }
        } else if (current?.kind === "point") finishDrag();
        else setDragPreview(null);
        setDraftLink(null);
        drag.current = null;
      }}
      onPointerCancel={cancelPointer}
      onDoubleClick={(event) => {
        if (touch) return;
        if ((event.target as Element).closest("[data-page-resize]")) return;
        const id = (event.target as Element).closest("[data-quest]")?.getAttribute("data-quest");
        if (id) {
          select({ kind: "quest", id });
          window.dispatchEvent(new Event("tzgq:edit-detail"));
          return;
        }
        const point = pointOf(event);
        addQuest(point.x, point.y);
      }}
    >
      {bookTarget.kind === "phone" && <div className="phone-width-sticky phone-width-viewport">
        <span ref={widthLabel} className="phone-width-label">{phoneLabel}</span>
      </div>}
      <svg width={`${editingWidth / book.width * zoom * 100}%`} height={`${editingHeight / book.height * zoom * 100}%`} viewBox={`${left} ${top} ${editingWidth} ${editingHeight}`} preserveAspectRatio="none" className="quest-map-svg" data-journal-canvas={journal || undefined}>
        <g>
          <rect className="quest-page-boundary" data-resizing={pageSize !== null || undefined} x={draftPage.x} y={draftPage.y} width={draftPage.width} height={draftPage.height} vectorEffect="non-scaling-stroke" />
          <defs>{(["scroll", "fixed"] as const).map(mode => {
            const area = mode === "fixed" ? book : draftPage;
            return <mask key={mode} id={`${layerMask}-${mode}`} maskUnits="userSpaceOnUse"
              x={left} y={top} width={editingWidth} height={editingHeight}>
              <rect x={left} y={top} width={editingWidth} height={editingHeight} fill="white" opacity={0.35} />
              <rect className={fixedClass(mode)} x={mode === "fixed" ? 0 : origin(mode).x} y={origin(mode).y} width={area.width} height={area.height} fill="white" />
            </mask>;
          })}</defs>
          {!journal && paintLayers(false)}
          {!journal && exported && <foreignObject className="exported-page-layer exported-edge-layer" x={0} y={0}
            width={exported.width} height={exported.height} pointerEvents="none">
            <div className="json-ui-scene" style={{ position: "relative", width: exported.width, height: exported.height }}>{exported.edges}</div>
          </foreignObject>}
          {edgePaths.map(({ edge, waypoints, hidden, points }, index) => {
            const from = quests.find((quest) => quest.id === edge.from);
            const to = quests.find((quest) => quest.id === edge.to);
            if (!from || !to) return null;
            const visual = edgeVisual(preview, from.deps, edge.decorative ? from.deps : to.deps);
            const marker = edge.decorative && edgeLabelPoint(points);

            const labelPoint = showIds ? edgeLabelPoint(points) : undefined;
            const selected = selection?.kind === "edge" && selection.index === index;
            const allowHover = !hidden && page.visibilityMode !== "lookahead" && from?.visibility !== "hidden" && to?.visibility !== "hidden";
            const hoverKind = allowHover && hoveredQuest ? edge.to === hoveredQuest ? "incoming" : edge.from === hoveredQuest ? "outgoing" : undefined : undefined;
            // The exported layer draws unchanged edges; draw the edge here only while it differs.
            const edgeFresh = Boolean(exported && exported.page === page && from && to &&
              exported.quests.get(from.id) === from && exported.quests.get(to.id) === to &&
              dragPreview?.kind !== "nodes" && !(dragPreview?.kind === "waypoint" && dragPreview.edge === index));
            return (
              <g key={`${edge.from}-${edge.to}-${index}`}>
                {hidden && <polyline data-hidden-edge="" points={points.map(p => [p.x, p.y].join(",")).join(" ")}
                  pointerEvents="none" fill="none" stroke={ink} strokeWidth={journal ? 1 : edgeWidth} strokeDasharray={journal ? "3 3" : "6 4"} opacity={journal ? 0.6 : 0.35} transform={journal ? "translate(.5 .5)" : undefined} />}
                {marker && <path data-decorative-edge="" d="M0 -5 L5 0 0 5 -5 0Z" transform={`translate(${marker.x} ${marker.y})`}
                  pointerEvents="none" fill="#222" stroke="white" opacity={hidden ? 0.35 : 1} />}
                {!journal && !hidden && !edgeFresh && <EdgeArtwork width={Math.max(book.width, inset.x + page.width)} height={Math.max(book.height, inset.y + page.height)} origin={inset} points={points} state={visual} stroke={edgeWidth} own={colors?.edges?.[visual]} />}
                {!journal && hoverKind && <EdgeArtwork width={Math.max(book.width, inset.x + page.width)} height={Math.max(book.height, inset.y + page.height)} origin={inset} points={points} state="hover" stroke={edgeWidth}
                  color={hoverColor(hoverKind, colors)} hoverKind={hoverKind} />}
                <polyline
                  data-edge={`${edge.from}:${edge.to}`} data-edge-index={index}
                  points={points.map((point) => `${point.x},${point.y}`).join(" ")}
                  fill="none"
                  stroke={selected && !hidden ? `color-mix(in srgb, ${ink} 33%, transparent)` : "transparent"}
                  strokeWidth={selected ? edgeWidth + 1 : edgeWidth}
                  strokeLinejoin="round"
                  strokeLinecap="square"
                  onPointerDown={(event) => {
                    if (space.current || event.button !== 0) return;
                    event.stopPropagation();
                    select({ kind: "edge", index });
                  }}
                  onDoubleClick={(event) => {
                    if (touch) return;
                    event.stopPropagation();
                    insertWaypoint(index, pointOf(event));
                  }}
                />
                {labelPoint && <text className="canvas-id-label" x={labelPoint.x} y={labelPoint.y - 5}>{edge.from} → {edge.to}</text>}
                {selected && (!edge.route || edge.route === "manual") && waypoints?.map((point, pointIndex) => (
                  <circle
                    key={pointIndex} data-edge-index={index} data-waypoint={pointIndex}
                    cx={point.x}
                    cy={point.y}
                    r={3}
                    fill={ink}
                    onDoubleClick={event => {
                      event.stopPropagation();
                      removeWaypoint(index, pointIndex);
                    }}
                    onPointerDown={(event) => {
                      if (space.current || event.button !== 0) return;
                      event.stopPropagation();
                      event.currentTarget.setPointerCapture(event.pointerId);
                      drag.current = { kind: "point", index, point: pointIndex, px: event.clientX, py: event.clientY, ox: point.x, oy: point.y };
                    }}
                  />
                ))}
              </g>
            );
          })}
          {journal && <JournalLines paths={edgePaths.filter(path => !path.hidden)} />}
          {!journal && exported && <foreignObject ref={textures.ref} className="exported-page-layer exported-node-layer" x={0} y={0}
            width={exported.width} height={exported.height} pointerEvents="none">
            <div className="json-ui-scene" style={{ position: "relative", width: exported.width, height: exported.height }}>{exported.nodes}</div>
          </foreignObject>}
          {quests.map((quest) => {
            const placed = dragPreview?.kind === "nodes" ? { ...quest, ...dragPreview.positions[quest.id] } : quest;
            const state = nodeVisual(preview, quest.deps);
            const icon = editorArtwork(quest.icon, iconUrls, release, uploadedIconIds);
            const sequence = carouselFrames(quest, iconUrls, release, uploadedIconIds);
            const selected = selectedIds(selection).includes(quest.id);
            const rival = !selected && Boolean(quest.exclusiveGroup && rivals.has(quest.exclusiveGroup));
            // Only width is limited: pages scroll vertically.
            const metrics = journal ? journalMetrics(quest.frameSize) : undefined;
            const frame = metrics?.frame ?? frameSize(quest);
            const nodeSize = metrics?.hit ?? frame;
            const overflow = Math.ceil(full
              ? Math.max(placed.x + frame / 2 - (guide.x + guide.width), guide.x - placed.x + frame / 2) : placed.x + frame / 2 - guide.width);
            const artSize = journal ? nodeSize : NODE_SIZE;
            const artHalf = artSize / 2;
            return (
              <g
                key={quest.id}
                data-tour={quest.id === campaign?.quests[0]?.id ? "link-source" : quest.id === campaign?.quests[1]?.id ? "link-target" : undefined} data-quest={quest.id}
                data-dependency-highlight={highlighted === quest.id || rival || undefined}
                transform={`translate(${placed.x - nodeSize / 2} ${placed.y - nodeSize / 2}) scale(${journal ? 1 : frame / NODE_SIZE})`}
                onPointerEnter={() => setHoveredQuest(quest.id)}
                onPointerLeave={() => setHoveredQuest(current => current === quest.id ? null : current)}
                onClick={event => {
                  if (linkFrom && event.detail && linkFrom !== quest.id) {
                    addDep(linkFrom, quest.id);
                    setLinkFrom(undefined);
                  }
                }}
                onPointerDown={(event) => {
                  if (space.current || event.button !== 0) return;
                  event.stopPropagation();
                  if (linkFrom && event.pointerType !== "touch") {
                    if (linkFrom !== quest.id) addDep(linkFrom, quest.id);
                    setLinkFrom(undefined);
                    return;
                  }
                  const target = event.target as Element;
                  if (target.closest("[data-successor]")) return;
                  viewport.current?.focus({ preventScroll: true });
                  if (event.shiftKey) {
                    const existing = selectedIds(selection);
                    const ids = selected ? existing.filter((id) => id !== quest.id) : [...existing, quest.id];
                    select(ids.length > 1 ? { kind: "quests", ids } : ids.length === 1 ? { kind: "quest", id: ids[0] } : null);
                    return;
                  }
                  if (event.isTrusted) {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    capture.current = { node: event.currentTarget, id: event.pointerId };
                  }
                  const ids = selected ? selectedIds(selection) : [quest.id];
                  if (ids.length === 1) select({ kind: "quest", id: quest.id });
                  if (target.closest("[data-port]")) {
                    drag.current = { kind: "link", id: quest.id, px: event.clientX, py: event.clientY, ox: 0, oy: 0 };
                    return;
                  }
                  const point = pointOf(event);
                  if (useEditor.getState().backgroundUnlocked) return;
                  drag.current = { kind: "node", id: quest.id, ids, px: event.clientX, py: event.clientY, ox: quest.x - point.x, oy: quest.y - point.y };
                }}
              >
                {overflow > 0 && <title>{uiText("ui.nGUIUnitsPastTheVisibleCanvas").replace("{n}", String(overflow))}</title>}
                {journal
                  ? <JournalNodeArtwork frameSize={frame} state={state} icon={icon} entityId={quest.icon} sequence={sequence} selected={selected || highlighted === quest.id || rival} overflow={overflow > 0}
                    hover={hoveredQuest === quest.id} pressed={dragPreview?.kind === "nodes" && !!dragPreview.positions[quest.id]} />
                  : <NodeArtwork exported={Boolean(textures.ready?.has(quest.id) && exported && exported.quests.get(quest.id) === quest && !(dragPreview?.kind === "nodes" && dragPreview.positions[quest.id]))} overflow={overflow > 0} skin={skinId} shape={questShape(quest)} state={state} icon={icon} entityId={quest.icon} sequence={sequence} selected={selected || highlighted === quest.id || rival} showLock={display !== "graph"} optional={quest.optional} visibility={quest.visibility} showVisibilityBadge={display === "graph"} />}
                {selected && (resizing || dragPreview?.kind === "nodes" && dragPreview.positions[quest.id]) &&
                  <text className="canvas-id-label" x={artHalf} y={artSize + 9}>
                    {placed.x}, {placed.y}{resizing && ` · ${frame}×${frame}`}
                  </text>}
                {display === "graph" && quest.exclusiveGroup && <g data-exclusive-mark="" className="quest-exclusive-mark" pointerEvents="none"
                  transform={`translate(${artSize - 5} ${artSize - 5})`}>
                  <circle r="5" fill="var(--panel)" stroke="var(--accent)" />
                  <path d="M0 3V.5M0 .5C0-1-2.3-.7-2.3-2.7M0 .5C0-1 2.3-.7 2.3-2.7" fill="none" stroke="var(--accent)" strokeWidth="1.3" strokeLinecap="round" />
                </g>}
                {display === "graph" && quest.link && <g data-link-mark="" className="quest-exclusive-mark" pointerEvents="none"
                  transform={`translate(5 ${artSize - 5})`}>
                  <title>{uiText("ui.link.badge")}</title>
                  <circle r="5" fill="var(--panel)" stroke="var(--accent)" />
                  <path d="M-.6 .6 1 -1M-.3 -1.2 .6 -2.1a1.5 1.5 0 0 1 2.1 2.1L1.8 .9M.3 1.2-.6 2.1a1.5 1.5 0 0 1-2.1-2.1L-1.8-.9" fill="none" stroke="var(--accent)" strokeWidth="1" strokeLinecap="round" />
                </g>}
                {showIds && <text className="canvas-id-label" x={artHalf} y={artSize + 9}>{quest.id}</text>}
                {selected && !touch && <circle data-port="1" cx={artHalf} cy={artSize - 1} r="3" fill={ink}><title>{uiText("ui.dragToAnotherNodeToLinkIt")}</title></circle>}
                {selected && !touch && <g data-successor="true" className="quest-successor" onClick={() => {
                  const store = useEditor.getState();
                  if (!store.generateChain(1, "x", quest.id, undefined, journal ? JOURNAL_COLUMN_STEP : undefined)) store.notifyPlacement();
                }}>
                  <title>{uiText("ui.addSuccessorTab")}</title>
                  <circle cx={artSize + 2} cy={artHalf} r="5" fill="var(--game-info)" stroke={ink} />
                  <path d={`M${artSize - 1} ${artHalf}h6m-3-3v6`} stroke="var(--game-text)" />
                </g>}
              </g>
            );
          })}
          {dragPreview && <text className="drag-coordinates" x={dragPreview.pointer.x + 8} y={dragPreview.pointer.y - 8}>
            {dragPreview.kind === "waypoint" ? `x ${dragPreview.point.x}, y ${dragPreview.point.y}` :
              Object.keys(dragPreview.positions).length > 1 ? `Δx ${dragPreview.delta.x}, Δy ${dragPreview.delta.y}` :
                Object.values(dragPreview.positions).map(point => `x ${point.x}, y ${point.y}`)}
          </text>}
          {draftLink && <line pointerEvents="none" x1={draftLink.source.x} y1={draftLink.source.y}
            x2={draftLink.target.x} y2={draftLink.target.y} stroke="var(--accent)" strokeWidth={2} />}
          {marquee && <rect data-marquee="" pointerEvents="none" x={Math.min(marquee.start.x, marquee.end.x)} y={Math.min(marquee.start.y, marquee.end.y)}
            width={Math.abs(marquee.end.x - marquee.start.x)} height={Math.abs(marquee.end.y - marquee.start.y)}
            fill="color-mix(in srgb, var(--accent) 20%, transparent)" stroke="var(--accent)" vectorEffect="non-scaling-stroke" />}
          {!journal && paintLayers(true)}
          <g pointerEvents="none" data-page-warnings="">
            <defs><pattern id="page-overflow-hatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="9" stroke="var(--game-overflow)" strokeOpacity={0.12} strokeWidth={4} />
            </pattern></defs>
            {/* Only the width is limited: pages scroll vertically in game. */}
            <rect x={left} y={top} width={Math.max(0, guide.x - left)} height={editingHeight} fill="url(#page-overflow-hatch)" />
            <rect x={guide.x + guide.width} y={top} width={Math.max(0, left + editingWidth - guide.x - guide.width)}
              height={editingHeight} fill="url(#page-overflow-hatch)" />
            {[guide.x, guide.x + guide.width].map(x => <line key={x} data-canvas-x={x}
              x1={x} x2={x} y1={top} y2={top + editingHeight} className="page-warning-line" />)}
            {full && [pageMiddle - phoneHalf, pageMiddle + phoneHalf].map(x => <line key={"phone" + x} data-phone-x={x}
              x1={x} x2={x} y1={top} y2={top + editingHeight} className="page-warning-line page-phone-line" />)}
            {full && ([["ui.phone", phoneHalf], ["ui.desktop", guide.width / 2]] as const).map(([name, half]) => <text key={name} className="canvas-guide-label"
              x={pageMiddle + half - 3} y={page.height + 10}>{uiText(name)}</text>)}
          </g>
        </g>
        {resizeHandles.map(({ edge, cursor }, index) => {
          const x = draftPage.x + (edge.x + 1) * draftPage.width / 2;
          const y = draftPage.y + (edge.y + 1) * draftPage.height / 2;
          return <g key={index} transform={`translate(${x} ${y})`}>
            <rect data-page-resize={index} className="page-resize-handle"
              x={-handleSize.x / 2} y={-handleSize.y / 2} width={handleSize.x} height={handleSize.y}
              style={{ cursor }} onPointerEnter={() => setHoverHandle(index)} onPointerLeave={() => setHoverHandle(null)}
              onPointerDown={event => {
                if (event.button !== 0) return;
                event.stopPropagation();
                event.currentTarget.setPointerCapture(event.pointerId);
                const screenToPage = event.currentTarget.ownerSVGElement?.getScreenCTM()?.inverse();
                if (!screenToPage) return;
                const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(screenToPage);
                drag.current = { kind: "resize-page", edge, index, screenToPage, px: event.clientX, py: event.clientY,
                  ox: point.x, oy: point.y };
              }}><title>{uiText("ui.resizePage")}</title></rect>
            {(pageSize ? drag.current?.index === index : hoverHandle === index) &&
              <text className={pageSize?.limited ? "canvas-id-label page-size-limited" : "canvas-id-label"} data-page-dimensions="" x={0} y={-9 / 6 * handleSize.y}
                pointerEvents="none">{draftPage.width}×{draftPage.height}</text>}
          </g>;
        })}
        {scrollBackground && backgroundUnlocked && <BackgroundHandles
          key={`${layerScope}:${scrollBackground.id}`} origin={origin(scrollBackground.scroll)} fixed={scrollBackground.scroll === "fixed"} locked={scrollBackground.lockAspect !== false}
          initial={scrollBackground.box} pixels={scrollBackground.pixels} preview={layerPreview} setPreview={setLayerPreview}
          handleSize={handleSize}
          onChange={placement => {
            const editor = useEditor.getState();
            editor.setLayers(layers.map(l => l === selected ? { ...l, placement } : l), editor.layerScope ?? "page");
          }} />}
      </svg>
      {clipboardStatus && <div className="link-mode-hint" role="status">{clipboardStatus}</div>}
      {!touch && linkFrom && !clipboardStatus && <div className="link-mode-hint" role="status">{uiText("ui.clickADestinationToConnectOrPressEsc")}</div>}
    </div>
      {bookTarget.kind === "phone" && <span className="phone-width-label phone-width-header">{phoneLabel}</span>}
      <button type="button" className="graph-zoom-reset" title={uiText("ui.resetTo100")}
        onClick={() => {
          const node = viewport.current;
          if (!node) return;
          const rect = node.getBoundingClientRect();
          zoomGraphAt(node, 1, { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
        }}>{Math.round(zoom * 100)}%</button>
      {touch && fit && !detail && zoom === 1 && <TouchFitHint stage={viewport} />}
      {touch && (linkFrom || (!moving && !backgroundUnlocked)) &&
        <TouchActions stage={viewport} ids={selectedIds(selection)} link={!!linkFrom} connect={setLinkFrom}
          anchor={activeEdge && edgeHit ? selectedPoint ?? edgeHit.at : undefined}>
          {activeEdge && edgeHit ? <>
            <button onClick={() => { useEditor.getState().deleteSelection(); setEdgeHit(undefined); }}>
              {uiText("ui.deleteConnection")}
            </button>
            <button onClick={() => insertWaypoint(edgeHit.index, edgeHit.at)}>{uiText("ui.touch.addWaypoint")}</button>
            <button disabled={!activeEdge.waypoints?.length} onClick={() => {
              useEditor.getState().clearWaypoints(edgeHit.index);
              setEdgeHit({ index: edgeHit.index, at: selectedPoint ?? edgeHit.at });
            }}>{uiText("ui.clearWaypoints")}</button>
            {selectedPoint && <button onClick={() => {
              if (edgeHit.waypoint !== undefined) removeWaypoint(edgeHit.index, edgeHit.waypoint);
              setEdgeHit({ index: edgeHit.index, at: selectedPoint });
            }}>{uiText("ui.touch.deleteWaypoint")}</button>}
            {edgeOptions(activeEdge, edgeHit.index).map(option =>
              <button key={option.label} disabled={option.disabled} onClick={option.run}>{option.label}</button>)}
          </> : undefined}
        </TouchActions>}
      <CanvasStatusBar cursor={cursor} page={page} />
      {!touch && wheelHint && <div className={`graph-wheel-hint${wheelHintFaded ? " faded" : ""}`}>
        <span>{uiText("ui.wheelToScrollShiftToPanOrResize")}</span>
        <button type="button" onClick={() => {
          localStorage.setItem("tzgq.hideWheelHint", "true");
          setWheelHint(false);
        }}>{uiText("ui.donTShowAgain")}</button>
      </div>}
      {linkingAt && <QuestSearch title={uiText("ui.link.here")} close={() => setLinkingAt(undefined)}
        accepts={quest => !nodeAt(quest, chapterId, pageId)} choose={quest => {
          const store = useEditor.getState();
          if (!store.addLinks([quest], undefined, linkingAt) && !store.addLinks([quest])) store.notifyPlacement();
        }} />}
      {creation && <QuestCreation initial={creation.condition} onClose={() => setCreation(undefined)}
        onCommit={condition => useEditor.getState().updateQuest(creation.id, { conditions: [condition] }, true)} />}
    </>
  );
}

function clampGraphZoom(value: number): number {
  return Math.max(0.25, Math.min(4, value));
}

function zoomGraphAt(node: HTMLDivElement, value: number, from: Point, to = from) {
  const svg = node.querySelector<SVGSVGElement>(".quest-map-svg");
  const before = svg?.getScreenCTM();
  if (!svg || !before) return;
  const point = new DOMPoint(from.x, from.y).matrixTransform(before.inverse());
  const editor = useEditor.getState();
  const next = clampGraphZoom(value);
  if (next !== editor.zoom) flushSync(() => editor.setZoom(next, editor.pan));
  const matrix = svg.getScreenCTM();
  const rect = svg.getBoundingClientRect();
  if (!matrix || !rect.width || !rect.height) return;
  const projected = point.matrixTransform(matrix);
  node.scrollBy((projected.x - to.x) * svg.clientWidth / rect.width, (projected.y - to.y) * svg.clientHeight / rect.height);
}

function BackgroundHandles({ origin, fixed, initial, preview, setPreview, pixels, onChange, locked, handleSize }: {
  handleSize: Point;
  origin: Point;
  locked: boolean;
  fixed: boolean;
  initial: BackgroundPlacement;
  preview?: BackgroundPlacement;
  setPreview: (value?: BackgroundPlacement) => void;
  pixels: readonly [number, number];
  onChange: (placement: BackgroundPlacement) => void;
}) {
  const box = preview ?? initial;
  const pointers = useRef(new Map<number, { node: SVGRectElement; start: Point; at: Point; resize: boolean }>());
  const pinchStart = useRef<BackgroundPlacement>(initial);

  function cancel() {
    const held = pointers.current;
    if (!held.size) return;
    pointers.current = new Map();
    for (const [id, { node }] of held) {
      if (node.hasPointerCapture(id)) node.releasePointerCapture(id);
    }
    setPreview(undefined);
  }
  useLayoutEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") cancel(); };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("blur", cancel);
      cancel();
    };
  }, [initial, setPreview]);

  // The translated group is in layer space, even after scrolling or zooming.
  function point(event: ReactPointerEvent<SVGRectElement>) {
    const matrix = event.currentTarget.getScreenCTM();
    return matrix && new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }
  function placement(event: ReactPointerEvent<SVGRectElement>) {
    const held = pointers.current.get(event.pointerId);
    const at = point(event);
    if (!held || !at) return;
    held.at = at;
    const step = event.altKey ? 1 : 16;
    const snap = (n: number) => Math.round(n / step) * step;
    const [a, b] = pointers.current.values();
    if (b) {
      // Pinch around the point under the two fingers, not the page origin.
      const base = pinchStart.current;
      const startDistance = Math.hypot(a.start.x - b.start.x, a.start.y - b.start.y);
      if (startDistance < 0.5) return base;
      const scale = Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) / startDistance;
      const width = Math.max(step, snap(base.width * scale));
      const height = width * (locked ? pixels[1] / pixels[0] : base.height / base.width);
      const x = (a.at.x + b.at.x) / 2 - ((a.start.x + b.start.x) / 2 - base.x) * width / base.width;
      const y = (a.at.y + b.at.y) / 2 - ((a.start.y + b.start.y) / 2 - base.y) * height / base.height;
      return { x, y, width, height };
    }
    const dx = at.x - held.start.x;
    const dy = at.y - held.start.y;
    if (Math.hypot(dx, dy) < 0.5) return;
    if (!held.resize) {
      return { ...initial, x: snap(initial.x + dx), y: snap(initial.y + dy) };
    }
    let width = Math.max(step, snap(initial.width + dx));
    let height = Math.max(step, snap(initial.height + dy));
    if (locked || event.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) height = width * pixels[1] / pixels[0];
      else width = height * pixels[0] / pixels[1];
    }
    return { ...initial, width, height };
  }
  function handlers(resize: boolean) {
    return {
      onPointerDown(event: ReactPointerEvent<SVGRectElement>) {
        if (event.button !== 0 || event.ctrlKey || event.metaKey) return;
        event.stopPropagation();
        const start = point(event);
        if (!start || pointers.current.size >= 2) return;
        if (pointers.current.size) {
          if (event.pointerType !== "touch") return;
          pinchStart.current = box;
          for (const first of pointers.current.values()) first.start = first.at;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        pointers.current.set(event.pointerId, { node: event.currentTarget, start, at: start, resize });
      },
      onPointerMove(event: ReactPointerEvent<SVGRectElement>) {
        if (!pointers.current.has(event.pointerId)) return;
        if (!event.buttons) cancel();
        else setPreview(placement(event));
      },
      onPointerUp(event: ReactPointerEvent<SVGRectElement>) {
        if (!pointers.current.has(event.pointerId)) return;
        const next = placement(event);
        cancel();
        if (next && (next.x !== initial.x || next.y !== initial.y ||
          next.width !== initial.width || next.height !== initial.height)) onChange(next);
      },
      onPointerCancel(event: ReactPointerEvent<SVGRectElement>) {
        if (pointers.current.has(event.pointerId)) cancel();
      },
      onLostPointerCapture(event: ReactPointerEvent<SVGRectElement>) {
        if (pointers.current.has(event.pointerId)) cancel();
      },
    };
  }
  // Match the hit area to the physical screen, even with a zoomed-out graph.
  const hitX = Math.max(6, handleSize.x * 3);
  const hitY = Math.max(6, handleSize.y * 3);
  return <g data-layer-handles="" className={fixed ? "fixed-layer-origin" : undefined} transform={`translate(${origin.x} ${origin.y})`}
    onDoubleClick={event => event.stopPropagation()} onContextMenu={event => { event.preventDefault(); event.stopPropagation(); }}>
    <rect className="background-handles" x={box.x} y={box.y} width={box.width} height={box.height} fill="transparent"
      stroke="var(--accent)" strokeDasharray="4 3" style={{ cursor: "move" }} {...handlers(false)} />
    <rect x={box.x + box.width - 6} y={box.y + box.height - 6} width={12} height={12}
      fill="var(--accent)" pointerEvents="none" />
    <rect data-layer-resize="" x={box.x + box.width - hitX} y={box.y + box.height - hitY} width={hitX * 2} height={hitY * 2}
      fill="transparent" style={{ cursor: "nwse-resize" }} {...handlers(true)} />
  </g>;
}

function ScrollBackground({ background, url, x, y, width, height }: {
  background: { fit: "stretch" | "cover" | "tile" | "original"; opacity: number; pixels: readonly [number, number] };
  url: string; x: number; y: number; width: number; height: number;
}) {
  const id = useId();
  if (background.fit === "tile") {
    const [tileWidth, tileHeight] = background.pixels;
    return <g pointerEvents="none" opacity={background.opacity}>
      <defs><pattern id={id} patternUnits="userSpaceOnUse" x={x} y={y} width={tileWidth} height={tileHeight}>
        <image href={url} width={tileWidth} height={tileHeight} />
      </pattern></defs>
      <rect x={x} y={y} width={width} height={height} fill={`url(#${id})`} />
    </g>;
  }
  return <image href={url} x={x} y={y} width={width} height={height} opacity={background.opacity} pointerEvents="none"
    preserveAspectRatio={background.fit === "cover" ? "xMidYMid slice" : "none"} />;
}

function EdgeArtwork({ width, height, origin, points, state, stroke, own, color, hoverKind }: { own?: string; width: number; height: number; origin: Point; points: Point[]; state: EdgeTextureState; stroke: EdgeWidth; color?: [number, number, number]; hoverKind?: "incoming" | "outgoing" }) {
  const id = useId();
  const { x: dx, y: dy } = origin;
  const path = points.map(({ x, y }) => `${x + dx},${y + dy}`).join(" ");
  const sprite = useMemo(() => {
    if (!path.includes(" ")) return;
    const vertices = path.split(" ").map(point => { const [x, y] = point.split(",").map(Number); return { x, y }; });
    const image = edgeTexture(width, height, vertices, state, true, stroke, own);
    let binary = "";
    for (const byte of image.bytes) binary += String.fromCharCode(byte);
    return { ...image, href: `data:image/png;base64,${btoa(binary)}` };
  }, [width, height, path, state, stroke, own]);
  const tint = color ? `${id}-edge-tint` : undefined;
  return sprite && <>
    {tint && color && <defs><filter id={tint}><feColorMatrix type="matrix"
      values={`${color[0]} 0 0 0 0 0 ${color[1]} 0 0 0 0 0 ${color[2]} 0 0 0 0 0 1 0`} /></filter></defs>}
    <image data-edge-sprite data-hover-edge={hoverKind} x={sprite.x - dx} y={sprite.y - dy} width={sprite.width} height={sprite.height}
      preserveAspectRatio="none" href={sprite.href} filter={tint ? `url(#${tint})` : undefined} pointerEvents="none" />
  </>;
}
