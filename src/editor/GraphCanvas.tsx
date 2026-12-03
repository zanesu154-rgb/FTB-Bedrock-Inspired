import { useEffect, useRef, useState } from "react";
import { questShape } from "../schema/quest";
import { resolveFrame } from "../skin/frames";
import { NODE_HALF, NODE_SIZE, edgePolyline, screenToWorld, viewCamera, zoomAt } from "./geometry";
import { shownIcon } from "../skin/itemArt";
import { publicUrl } from "../publicUrl";
import { edgeVisual, nodeVisual } from "./preview";
import { pointsInMarquee, snapToAxes } from "./editGeometry";
import { EDGE_COLORS, STROKE } from "../export/raster";
import { useEditor, selectedIds, currentEdges } from "../store/editorStore";

export function GraphCanvas() {
  const config = useEditor((state) => state.config);
  const campaignId = useEditor((state) => state.campaignId);
  const chapterId = useEditor((state) => state.chapterId);
  const pageId = useEditor((state) => state.pageId);
  const preview = useEditor((state) => state.preview);
  const zoom = useEditor((state) => state.zoom);
  const pan = useEditor((state) => state.pan);
  const selection = useEditor((state) => state.selection);
  const setZoom = useEditor((state) => state.setZoom);
  const select = useEditor((state) => state.select);
  const moveQuest = useEditor((state) => state.moveQuest);
  const addQuest = useEditor((state) => state.addQuest);
  const addDep = useEditor((state) => state.addDep);
  const setWaypoint = useEditor((state) => state.setWaypoint);
  const skinId = useEditor((state) => state.skinId);
  const iconUrls = useEditor((state) => state.iconUrls);
  const viewport = useRef<HTMLDivElement>(null);
  const space = useRef(false);
  const drag = useRef<{ kind: "pan" | "node" | "link" | "point" | "marquee"; id?: string; index?: number; point?: number; px: number; py: number; ox: number; oy: number } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [draftNode, setDraftNode] = useState<{ id: string; x: number; y: number } | null>(null);
  const [draftPoint, setDraftPoint] = useState<{ index: number; point: number; x: number; y: number } | null>(null);
  const draftNodeRef = useRef(draftNode);
  const draftPointRef = useRef(draftPoint);
  const [marquee, setMarquee] = useState<{ start: { x: number; y: number }; end: { x: number; y: number } } | null>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });

  const campaign = config.campaigns.find((entry) => entry.id === campaignId);
  const page = campaign?.chapters.find((entry) => entry.id === chapterId)?.pages.find((entry) => entry.id === pageId);
  const quests = campaign?.quests.filter((quest) => quest.chapterId === chapterId && quest.pageId === pageId) ?? [];
  const edges = currentEdges({ config, campaignId, chapterId, pageId });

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
    if (!node) return;
    const measure = () => {
      const { width, height } = node.getBoundingClientRect();
      setStage({ w: width, h: height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [page]);

  useEffect(() => {
    const node = viewport.current;
    if (!node || !page) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      const next = Math.max(0.25, Math.min(12, Number((zoom * (event.deltaY < 0 ? 1.15 : 1 / 1.15)).toFixed(3))));
      const framed = zoomAt(rect.width, rect.height, page.width, page.height, zoom, pan, event.clientX - rect.left, event.clientY - rect.top, next);
      setZoom(framed.zoom, framed.pan);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [page, pan, setZoom, zoom]);

  if (!page) return <div className="grid h-full place-items-center text-stone-400">这一页不存在</div>;

  const stageW = stage.w || page.width;
  const stageH = stage.h || page.height;
  const camera = viewCamera(stageW, stageH, page.width, page.height, zoom, pan);

  const pointOf = (event: { clientX: number; clientY: number }) => {
    const rect = viewport.current!.getBoundingClientRect();
    return screenToWorld(event.clientX, event.clientY, rect, camera);
  };

  return (
    <div
      ref={viewport}
      className="quest-map-stage"
      tabIndex={0}
      aria-label="任务画布"
      style={{ cursor: spaceDown ? "grab" : "default", touchAction: "none" }}
      onPointerDown={(event) => {
        if (event.button === 1 || space.current || event.ctrlKey || event.metaKey) {
          drag.current = { kind: "pan", px: event.clientX, py: event.clientY, ox: pan.x, oy: pan.y };
          event.currentTarget.setPointerCapture(event.pointerId);
        } else if (event.button === 0) {
          const point = pointOf(event);
          drag.current = { kind: "marquee", px: event.clientX, py: event.clientY, ox: point.x, oy: point.y };
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (!current) return;
        if (current.kind === "pan") setZoom(zoom, { x: current.ox + event.clientX - current.px, y: current.oy + event.clientY - current.py });
        if (current.kind === "node" && current.id) {
          if (Math.hypot(event.clientX - current.px, event.clientY - current.py) < 2) return;
          const point = pointOf(event);
          const snapped = snapToAxes({ x: point.x + current.ox, y: point.y + current.oy }, quests.filter(({ id }) => id !== current.id));
          const next = { id: current.id, ...snapped };
          draftNodeRef.current = next;
          setDraftNode(next);
        }
        if (current.kind === "marquee" && Math.hypot(event.clientX - current.px, event.clientY - current.py) >= 4) {
          setMarquee({ start: { x: current.ox, y: current.oy }, end: pointOf(event) });
        }
        if (current.kind === "point" && current.index !== undefined && current.point !== undefined) {
          const point = pointOf(event);
          const next = { index: current.index, point: current.point, x: Math.round(point.x), y: Math.round(point.y) };
          draftPointRef.current = next;
          setDraftPoint(next);
        }
      }}
      onPointerUp={(event) => {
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
        const dropped = draftNodeRef.current;
        const droppedPoint = draftPointRef.current;
        if (current?.kind === "node" && dropped) moveQuest(dropped.id, dropped.x, dropped.y);
        if (current?.kind === "point" && droppedPoint) setWaypoint(droppedPoint.index, droppedPoint.point, droppedPoint.x, droppedPoint.y);
        draftNodeRef.current = null;
        draftPointRef.current = null;
        setDraftNode(null);
        setDraftPoint(null);
        drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
        draftNodeRef.current = null;
        draftPointRef.current = null;
        setDraftNode(null);
        setDraftPoint(null);
        setMarquee(null);
      }}
      onDoubleClick={(event) => {
        if ((event.target as Element).closest("[data-quest]")) return;
        const point = pointOf(event);
        addQuest(point.x, point.y);
      }}
    >
      <svg width="100%" height="100%" viewBox={`0 0 ${stageW} ${stageH}`} className="quest-map-svg">
        <g transform={`translate(${camera.originX} ${camera.originY}) scale(${camera.scale})`}>
          {edges.map((edge, index) => {
            const waypoints = edge.waypoints?.map((point, pointIndex) =>
              draftPoint?.index === index && draftPoint.point === pointIndex ? draftPoint : point);
            const points = edgePolyline(
              draftNode ? quests.map((quest) => quest.id === draftNode.id ? { ...quest, ...draftNode } : quest) : quests,
              { ...edge, waypoints },
            );
            const from = quests.find((quest) => quest.id === edge.from);
            const to = quests.find((quest) => quest.id === edge.to);
            const visual = from && to ? edgeVisual(preview, from.deps, to.deps) : "locked";
            const color = `rgb(${EDGE_COLORS[visual].slice(0, 3).join(" ")})`;
            const selected = selection?.kind === "edge" && selection.index === index;
            return (
              <g key={`${edge.from}-${edge.to}-${index}`}>
                <polyline
                  points={points.map((point) => `${point.x},${point.y}`).join(" ")}
                  fill="none"
                  stroke={color}
                  strokeWidth={selected ? STROKE + 1 : STROKE}
                  strokeLinejoin="miter"
                  strokeLinecap="square"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    select({ kind: "edge", index });
                  }}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    const point = pointOf(event);
                    setWaypoint(index, edge.waypoints?.length ?? 0, point.x, point.y);
                  }}
                />
                {selected && waypoints?.map((point, pointIndex) => (
                  <circle
                    key={pointIndex}
                    cx={point.x}
                    cy={point.y}
                    r={3}
                    fill="#fafaf9"
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      viewport.current?.setPointerCapture(event.pointerId);
                      drag.current = { kind: "point", index, point: pointIndex, px: event.clientX, py: event.clientY, ox: point.x, oy: point.y };
                    }}
                  />
                ))}
              </g>
            );
          })}
          {quests.map((quest) => {
            const placed = draftNode?.id === quest.id ? { ...quest, x: draftNode.x, y: draftNode.y } : quest;
            const state = nodeVisual(preview, quest.deps);
            const frame = resolveFrame(skinId, questShape(quest), state);
            const icon = shownIcon(quest.icon, iconUrls[quest.icon]);
            const selected = selectedIds(selection).includes(quest.id);
            return (
              <g
                key={quest.id}
                data-quest={quest.id}
                transform={`translate(${placed.x - NODE_HALF} ${placed.y - NODE_HALF})`}
                onPointerDown={(event) => {
                  if (space.current || event.button === 1) return;
                  event.stopPropagation();
                  const target = event.target as Element;
                  if (target.closest("[data-successor]")) return;
                  viewport.current?.focus({ preventScroll: true });
                  if (event.shiftKey) {
                    const existing = selectedIds(selection);
                    const ids = selected ? existing.filter((id) => id !== quest.id) : [...existing, quest.id];
                    select(ids.length > 1 ? { kind: "quests", ids } : ids.length === 1 ? { kind: "quest", id: ids[0] } : null);
                    return;
                  }
                  viewport.current?.setPointerCapture(event.pointerId);
                  select({ kind: "quest", id: quest.id });
                  if (target.closest("[data-port]")) {
                    drag.current = { kind: "link", id: quest.id, px: event.clientX, py: event.clientY, ox: 0, oy: 0 };
                    return;
                  }
                  const point = pointOf(event);
                  drag.current = { kind: "node", id: quest.id, px: event.clientX, py: event.clientY, ox: quest.x - point.x, oy: quest.y - point.y };
                }}
              >
                <svg x="0" y="0" width={NODE_SIZE} height={NODE_SIZE} viewBox={`0 0 ${NODE_SIZE} ${NODE_SIZE}`}>
                  {frame && <image href={publicUrl(frame)} width={NODE_SIZE} height={NODE_SIZE} />}
                  {icon && <image href={icon} x="7" y="7" width="20" height="20" />}
                </svg>
                {selected && <circle cx={NODE_HALF} cy={NODE_HALF} r={NODE_HALF - 0.5} fill="none" stroke="#ffffff" strokeWidth="1" />}
                {selected && <circle data-port="1" cx={NODE_HALF} cy={NODE_SIZE - 1} r="3" fill="#f4f4f5"><title>拖到另一个节点建立依赖</title></circle>}
                {selected && <g data-successor="true" className="quest-successor" onClick={() => {
                  const store = useEditor.getState();
                  if (!store.generateChain(1, "x", quest.id)) store.notifyPlacement();
                }}>
                  <title>添加后继（Tab）</title>
                  <circle cx={NODE_SIZE + 2} cy={NODE_HALF} r="5" fill="#192432" stroke="white" />
                  <path d={`M${NODE_SIZE - 1} ${NODE_HALF}h6m-3-3v6`} stroke="white" />
                </g>}
              </g>
            );
          })}
          {marquee && <rect pointerEvents="none" x={Math.min(marquee.start.x, marquee.end.x)} y={Math.min(marquee.start.y, marquee.end.y)}
            width={Math.abs(marquee.end.x - marquee.start.x)} height={Math.abs(marquee.end.y - marquee.start.y)}
            fill="#8eb6ff33" stroke="#8eb6ff" strokeWidth={1 / camera.scale} />}
        </g>
      </svg>
    </div>
  );
}
