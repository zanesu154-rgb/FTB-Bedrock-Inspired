import { useEffect, useRef, useState, type WheelEvent } from "react";
import { ACTIVE, FRAME_PREFIX, type QuestState } from "../export/contract";
import { publicUrl } from "../publicUrl";
import { edgeVisual, nodeVisual } from "./preview";
import { useEditor, polylineFor, currentEdges } from "../store/editorStore";
import { questShape } from "../schema/quest";

export function GraphCanvas() {
  const config = useEditor((state) => state.config);
  const campaignId = useEditor((state) => state.campaignId);
  const chapterId = useEditor((state) => state.chapterId);
  const pageId = useEditor((state) => state.pageId);
  const preview = useEditor((state) => state.preview);
  const skinId = useEditor((state) => state.skinId);
  const zoom = useEditor((state) => state.zoom);
  const pan = useEditor((state) => state.pan);
  const selection = useEditor((state) => state.selection);
  const setZoom = useEditor((state) => state.setZoom);
  const select = useEditor((state) => state.select);
  const moveQuest = useEditor((state) => state.moveQuest);
  const addQuest = useEditor((state) => state.addQuest);
  const addDep = useEditor((state) => state.addDep);
  const setWaypoint = useEditor((state) => state.setWaypoint);
  const viewport = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const space = useRef(false);
  const drag = useRef<{ kind: "pan" | "node" | "link" | "point"; id?: string; index?: number; point?: number; px: number; py: number; ox: number; oy: number } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [draftNode, setDraftNode] = useState<{ id: string; x: number; y: number } | null>(null);
  const [draftPoint, setDraftPoint] = useState<{ index: number; point: number; x: number; y: number } | null>(null);
  const draftNodeRef = useRef(draftNode);
  const draftPointRef = useRef(draftPoint);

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

  if (!page) return <div className="grid h-full place-items-center text-stone-400">这一页不存在</div>;

  const pointOf = (event: { clientX: number; clientY: number }) => {
    const rect = svgRef.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * page.width,
      y: ((event.clientY - rect.top) / rect.height) * page.height,
    };
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const rect = viewport.current!.getBoundingClientRect();
    const mx = event.clientX - rect.left;
    const my = event.clientY - rect.top;
    const next = Math.max(0.25, Math.min(12, Number((zoom * (event.deltaY < 0 ? 1.15 : 1 / 1.15)).toFixed(3))));
    const ratio = next / zoom;
    setZoom(next, { x: mx - (mx - pan.x) * ratio, y: my - (my - pan.y) * ratio });
  };

  return (
    <div className="grid h-full place-items-center overflow-auto p-8">
    <div className="page-frame">
      <div className="page-frame-bar">
        <span>{page.id}</span>
        <span>{page.width}×{page.height}</span>
      </div>
    <div
      ref={viewport}
      className="page-stage"
      style={{ cursor: spaceDown ? "grab" : "default", touchAction: "none", width: page.width * zoom + 48, height: page.height * zoom + 48 }}
      onWheel={onWheel}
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
      <div style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, transformOrigin: "0 0" }}>
        <svg ref={svgRef} width={page.width} height={page.height} viewBox={`0 0 ${page.width} ${page.height}`} className="bg-stone-800 shadow-lg">
          <defs>
            <pattern id="grid" width="8" height="8" patternUnits="userSpaceOnUse">
              <path d="M 8 0 L 0 0 0 8" fill="none" stroke="#44403c" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect width={page.width} height={page.height} fill="url(#grid)" />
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
            const color = visual === "complete" ? "#40a860" : visual === "active" ? "#d6a83e" : "#6b7280";
            const selected = selection?.kind === "edge" && selection.index === index;
            return (
              <g key={`${edge.from}-${edge.to}-${index}`}>
                <polyline
                  points={points.map((point) => `${point.x},${point.y}`).join(" ")}
                  fill="none"
                  stroke={color}
                  strokeWidth={selected ? 4 : 2}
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
                transform={`translate(${placed.x - 17} ${placed.y - 17})`}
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
                <image href={frameUrl(skinId, questShape(quest), state)} width="34" height="34" />
                <image href={publicUrl(`template/Quests_RP/textures/tzgq/${quest.icon}_${ACTIVE}.png`)} x="7" y="7" width="20" height="20" />
                {state === "claimable" && <image href={publicUrl("template/Quests_RP/textures/tzgq/start_badge_claimable.png")} x="24" y="0" width="10" height="10" />}
                {state === "complete" && <image href={publicUrl("template/Quests_RP/textures/tzgq/start_badge_complete.png")} x="24" y="0" width="10" height="10" />}
                {selected && <rect width="34" height="34" fill="none" stroke="#f5f5f4" strokeWidth="1" />}
                <circle data-port="1" cx="34" cy="17" r="3" fill="#e7e5e4" />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
    </div>
    </div>
  );
}

function frameUrl(skinId: string, shape: string, state: string) {
  if (skinId === "prototype") return publicUrl(`template/Quests_RP/textures/tzgq/${FRAME_PREFIX}${shape}_${state}.png`);
  const mapped = state === "claimable" || state === "active" ? "uncomplete" : state === "complete" ? "complete" : "locked";
  return publicUrl(`assets/quests/background_${mapped}_${shape}.png`);
}
