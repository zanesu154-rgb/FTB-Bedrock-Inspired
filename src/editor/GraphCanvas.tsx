import { useEffect, useRef, useState } from "react";
import { type QuestState } from "../export/contract";
import { screenToWorld, viewCamera, zoomAt } from "./geometry";
import { shownIcon } from "../skin/itemArt";
import { publicUrl } from "../publicUrl";
import { edgeVisual, nodeVisual } from "./preview";
import { useEditor, polylineFor, currentEdges } from "../store/editorStore";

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
  const iconUrls = useEditor((state) => state.iconUrls);
  const viewport = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const space = useRef(false);
  const drag = useRef<{ kind: "pan" | "node" | "link" | "point"; id?: string; index?: number; point?: number; px: number; py: number; ox: number; oy: number } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [draftNode, setDraftNode] = useState<{ id: string; x: number; y: number } | null>(null);
  const [draftPoint, setDraftPoint] = useState<{ index: number; point: number; x: number; y: number } | null>(null);
  const draftNodeRef = useRef(draftNode);
  const draftPointRef = useRef(draftPoint);
  const [stage, setStage] = useState({ w: 0, h: 0 });

  const campaign = config.campaigns.find((entry) => entry.id === campaignId);
  const page = campaign?.chapters.find((entry) => entry.id === chapterId)?.pages.find((entry) => entry.id === pageId);
  const quests = campaign?.quests.filter((quest) => quest.chapterId === chapterId && quest.pageId === pageId) ?? [];
  const edges = currentEdges({ config, campaignId, chapterId, pageId });

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.code === "Space" && !(event.target instanceof HTMLInputElement) && !(event.target instanceof HTMLTextAreaElement)) {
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
    const measure = () => setStage({ w: node.clientWidth, h: node.clientHeight });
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
      style={{ cursor: spaceDown ? "grab" : "default", touchAction: "none" }}
      onPointerDown={(event) => {
        if (event.button === 1 || space.current || event.ctrlKey || event.metaKey) {
          drag.current = { kind: "pan", px: event.clientX, py: event.clientY, ox: pan.x, oy: pan.y };
          event.currentTarget.setPointerCapture(event.pointerId);
        }
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (!current) return;
        if (current.kind === "pan") setZoom(zoom, { x: current.ox + event.clientX - current.px, y: current.oy + event.clientY - current.py });
        if (current.kind === "node" && current.id) {
          const point = pointOf(event);
          const next = { id: current.id, x: Math.round(point.x), y: Math.round(point.y) };
          draftNodeRef.current = next;
          setDraftNode(next);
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
      onDoubleClick={(event) => {
        if ((event.target as Element).closest("[data-quest]")) return;
        const point = pointOf(event);
        addQuest(point.x, point.y);
      }}
    >
      <svg ref={svgRef} width="100%" height="100%" viewBox={`${camera.viewX} ${camera.viewY} ${camera.viewW} ${camera.viewH}`} preserveAspectRatio="none" className="quest-map-svg">
          <rect x={camera.viewX} y={camera.viewY} width={camera.viewW} height={camera.viewH} fill="transparent" />
          {edges.map((edge, index) => {
            const points = polylineFor({ config, campaignId }, edge).map((point, pointIndex, all) => {
              if (draftNode && pointIndex === 0 && edge.from === draftNode.id) return { x: draftNode.x, y: draftNode.y };
              if (draftNode && pointIndex === all.length - 1 && edge.to === draftNode.id) return { x: draftNode.x, y: draftNode.y };
              if (draftPoint?.index === index && pointIndex > 0 && pointIndex < all.length - 1 && pointIndex - 1 === draftPoint.point) {
                return { x: draftPoint.x, y: draftPoint.y };
              }
              return point;
            });
            const from = quests.find((quest) => quest.id === edge.from);
            const to = quests.find((quest) => quest.id === edge.to);
            const visual = from && to ? edgeVisual(preview, from.deps, to.deps) : "locked";
            const color = visual === "locked" ? "#6e6e6e" : "#d5d5d5";
            const selected = selection?.kind === "edge" && selection.index === index;
            return (
              <g key={`${edge.from}-${edge.to}-${index}`}>
                <polyline
                  points={points.map((point) => `${point.x},${point.y}`).join(" ")}
                  fill="none"
                  stroke={color}
                  strokeWidth={selected ? 3 : 2}
                  strokeLinejoin="miter"
                  strokeLinecap="square"
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    select({ kind: "edge", index });
                  }}
                />
                {selected && points.slice(1, -1).map((point, pointIndex) => (
                  <circle
                    key={pointIndex}
                    cx={point.x}
                    cy={point.y}
                    r={3}
                    fill="#fafaf9"
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      drag.current = { kind: "point", index, point: pointIndex, px: event.clientX, py: event.clientY, ox: point.x, oy: point.y };
                    }}
                  />
                ))}
              </g>
            );
          })}
          {quests.map((quest) => {
            const placed = draftNode?.id === quest.id ? { ...quest, x: draftNode.x, y: draftNode.y } : quest;
            const state = nodeVisual(preview, quest.deps) as QuestState;
            const selected = selection?.kind === "quest" && selection.id === quest.id;
            return (
              <g
                key={quest.id}
                data-quest={quest.id}
                transform={`translate(${placed.x - 16} ${placed.y - 16})`}
                onPointerDown={(event) => {
                  if (space.current || event.button === 1) return;
                  event.stopPropagation();
                  viewport.current?.setPointerCapture(event.pointerId);
                  select({ kind: "quest", id: quest.id });
                  const target = event.target as Element;
                  if (target.getAttribute("data-port")) {
                    drag.current = { kind: "link", id: quest.id, px: event.clientX, py: event.clientY, ox: 0, oy: 0 };
                    return;
                  }
                  drag.current = { kind: "node", id: quest.id, px: event.clientX, py: event.clientY, ox: quest.x, oy: quest.y };
                }}
              >
                <svg x="0" y="0" width="32" height="32" viewBox="315 315 394 394">
                  <image href={circleFrame(state)} width="1024" height="1024" />
                  {shownIcon(quest.icon, iconUrls[quest.icon]) && <image href={shownIcon(quest.icon, iconUrls[quest.icon]) ?? ""} x="432" y="432" width="160" height="160" />}
                </svg>
                {selected && <circle cx="16" cy="16" r="16" fill="none" stroke="#ffffff" strokeWidth="1" />}
                <circle data-port="1" cx="32" cy="16" r="2.5" fill="#f4f4f4" />
              </g>
            );
          })}
        </svg>
    </div>
  );
}

function circleFrame(state: QuestState) {
  const file = state === "locked" ? "background_locked_circle.png" : state === "complete" ? "background_complete_circle.png" : "background_uncomplete_circle.png";
  return publicUrl(`skin/quests/${file}`);
}
