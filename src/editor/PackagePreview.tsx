import { useEffect, useRef, useState, type CSSProperties } from "react";
import { CANVAS_X, CANVAS_Y, edgePolyline } from "./geometry";
import { anchorOffset, previewScale } from "./editGeometry";
import { edgeVisual, localized, nodeVisual } from "./preview";
import { pagePlacement, type PlacedAction } from "../export/layout";
import { EDGE_COLORS, STROKE } from "../export/raster";
import { resolveFrame, resolvePanelTexture } from "../skin/frames";
import { packageIconUrl } from "../skin/itemArt";
import { currentEdges, selectedIds, useEditor } from "../store/editorStore";
import { questShape } from "../schema/quest";
import { publicUrl } from "../publicUrl";

const messages = {
  en_US: { chapter: "Chapters", close: "Close", prev: "Previous", next: "Next", back: "Back", list: "List", claim_all: "Claim all" },
  zh_CN: { chapter: "章节", close: "关闭", prev: "上一页", next: "下一页", back: "返回", list: "列表", claim_all: "全部领取" },
};

export function PackagePreview({ reference }: { reference: string | null }) {
  const state = useEditor();
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  useEffect(() => {
    const element = container.current!;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const campaign = state.config.campaigns.find(({ id }) => id === state.campaignId);
  const chapter = campaign?.chapters.find(({ id }) => id === state.chapterId);
  const page = chapter?.pages.find(({ id }) => id === state.pageId);
  if (!campaign || !chapter || !page) return <div ref={container}>这一页不存在</div>;
  const quests = campaign.quests.filter((quest) => quest.chapterId === chapter.id && quest.pageId === page.id);
  const { screen, placed } = pagePlacement(campaign.chapters, chapter, page, quests);
  const scale = previewScale(width, screen.width);
  const parent = { x: 0, y: 0, ...screen };
  const labels = messages[state.locale];
  const text = (key: string) => localized(state.lang, state.locale, key);
  const selected = selectedIds(state.selection);
  const activeDetail = quests.find(({ id }) => id === detail);
  const pageIndex = chapter.pages.indexOf(page);
  const openChapter = (id: string) => {
    const next = campaign.chapters.find((entry) => entry.id === id);
    if (next) state.openPage(campaign.id, next.id, next.pages[0].id);
    setIndex(false);
    setDetail(null);
  };
  const handleAction = (action: PlacedAction) => {
    switch (action.kind) {
      case "chapter": if (action.id) openChapter(action.id); break;
      case "quest":
        if (action.id) {
          state.select({ kind: "quest", id: action.id });
          setDetail(action.id);
        }
        break;
      case "prev":
      case "next":
        state.openPage(campaign.id, chapter.id, chapter.pages[pageIndex + (action.kind === "prev" ? -1 : 1)].id);
        setDetail(null);
        break;
      case "close": state.setDisplay("graph"); break;
      case "back": setIndex(true); setDetail(null); break;
      case "list": state.setDisplay("list"); break;
      case "claim_all": setDetail(null); break;
    }
  };
  const shell = publicUrl(resolvePanelTexture("shell"));
  const sidebar = publicUrl(resolvePanelTexture("sidebar"));
  const canvas = publicUrl(resolvePanelTexture("canvas"));
  const position = (offset: [number, number], size: [number, number]): CSSProperties => {
    const { x, y } = anchorOffset(parent, size, offset);
    return { left: x, top: y, width: size[0], height: size[1] };
  };

  return <div ref={container} className="package-viewport">
    <div className="package-scaled" style={{ width: screen.width * scale, height: screen.height * scale }}>
      <div className="package-shell" data-package-scale={scale} style={{
        width: screen.width, height: screen.height, transform: `scale(${scale})`, borderImageSource: `url("${shell}")`,
      }}>
        <div className="package-side-title">{labels.chapter}</div>
        <div className="package-title" style={position([CANVAS_X, 4], [page.width, 18])}>{text(chapter.titleKey)}</div>
        <div className="package-sidebar" style={{ ...position([3, CANVAS_Y], [81, screen.sidebarH]), backgroundImage: `linear-gradient(#111720f0, #111720f0), url("${sidebar}")` }} />
        <div className="package-group" style={position([6, CANVAS_Y], [76, 21])} title={text(campaign.titleKey)}>{text(campaign.titleKey)}</div>
        <div className="package-map" style={{
          ...position([CANVAS_X, CANVAS_Y], [page.width, page.height]),
          backgroundImage: `linear-gradient(${reference ? "#0009, #0009" : "#0b111bf2, #0b111bf2"}), url("${reference ?? canvas}")`,
          backgroundSize: reference ? "cover, cover" : undefined,
          backgroundRepeat: reference ? "no-repeat" : undefined,
        }}>
          <svg width={page.width} height={page.height} aria-hidden="true">
            {currentEdges(state).map((edge, i) => {
              const points = edgePolyline(quests, edge);
              const from = quests.find(({ id }) => id === edge.from);
              const to = quests.find(({ id }) => id === edge.to);
              if (!from || !to) return null;
              const color = EDGE_COLORS[edgeVisual(state.preview, from.deps, to.deps)];
              return <polyline key={i} points={points.map(({ x, y }) => `${x},${y}`).join(" ")} fill="none" stroke={`rgb(${color.slice(0, 3).join(" ")})`} strokeWidth={STROKE} />;
            })}
          </svg>
        </div>
        {placed.map((action) => {
          const targetChapter = campaign.chapters.find(({ id }) => id === action.id);
          const quest = quests.find(({ id }) => id === action.id);
          const box = position(action.offset, action.size);
          if (action.kind === "chapter" && targetChapter) {
            const icon = packageIconUrl(targetChapter.icon, state.iconUrls[targetChapter.icon], true);
            return <button key={action.index} className="package-chapter" style={box} aria-current={chapter.id === targetChapter.id ? "true" : undefined} onClick={() => handleAction(action)}>
              {icon && <img src={icon} alt="" />}<span>{text(targetChapter.titleKey)}</span>
            </button>;
          }
          if (action.kind === "quest" && quest) {
            const phase = nodeVisual(state.preview, quest.deps);
            const resolved = resolveFrame(state.skinId, questShape(quest), phase);
            const icon = packageIconUrl(quest.icon, state.iconUrls[quest.icon]);
            const badge = phase === "claimable" || phase === "complete" ? publicUrl(resolvePanelTexture(phase)) : null;
            return <button key={action.index} className="package-node" style={box} title={text(quest.titleKey)}
              aria-label={text(quest.titleKey)} aria-pressed={selected.includes(quest.id)} onClick={() => handleAction(action)}>
              {resolved && <img className="package-node-frame" src={publicUrl(resolved)} alt="" />}
              {icon && <img className="package-node-icon" src={icon} alt="" />}
              {badge && <img className="package-node-badge" src={badge} alt="" />}
            </button>;
          }
          const label = labels[action.kind as keyof typeof labels];
          return <button key={action.index} className={action.kind === "close" ? "package-close" : "package-footer"} style={box}
            aria-label={label} disabled={action.kind === "claim_all"} onClick={() => handleAction(action)}>
            {action.kind === "close" ? <img src={publicUrl(resolvePanelTexture("close"))} alt="" /> : label}
          </button>;
        })}
        {(index || activeDetail) && <div className="package-info" style={position([CANVAS_X, CANVAS_Y], [page.width, page.height])}>
          <button aria-label={labels.close} onClick={() => { setIndex(false); setDetail(null); }}>×</button>
          {index ? campaign.chapters.map((entry) => <button key={entry.id} onClick={() => openChapter(entry.id)}>{text(entry.titleKey)}</button>) : activeDetail && <>
            <strong>{text(activeDetail.titleKey)}</strong>
            <p>{text(activeDetail.descriptionKey)}</p>
          </>}
        </div>}
      </div>
    </div>
  </div>;
}
