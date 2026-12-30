import { hasPictures, shownBlocks } from "../schema/questStructures";
import { useBlockLayer } from "./StructureArt";
import "./journalRewardDialog.css";
import { RELATED_FLAGS, relatedRows, relatedSetup, relatedSlotTexts } from "../schema/related";
import { JOURNAL_BAR, JOURNAL_BAR_TEXTURE, journalBarCode } from "../export/journalBar";
import { RELATED_ICON, RELATED_TEXTURE, relatedStart } from "../export/relatedUi";
import { linkAt, pageNodes, placeOf, type PageNode } from "../schema/links";
import { cardBoard, cardLayout } from "../export/bountyCards";
import { signBoard, signInk, signKey, signLayout } from "../export/bountySigns";
import { TOOLTIP_MAX_WIDTH, textWidth, wrapTooltipText } from "../export/tooltipText";
import { MiddleSelect } from "../ui/MiddleSelect";
import { pageArt } from "./tour/art";
import { createPortal } from "react-dom";
import { TouchGraph } from "./TouchGraph";
import { useTransientError } from "../ui/useSiteNotice";
import { pagePanelLayer } from "../export/uiLayers";
import type { BuiltPage } from "../export/layout";
import { resolveProjectText } from "../schema/projectText";
import { unzipSync } from "fflate";
import { PreviewScroll } from "./PreviewScroll";
import { chapterAvailable, thresholdMet } from "../schema/dependencies";
import { closedRoutes, exclusivePeers, type ClosedRoutes } from "../schema/exclusive";
import { questVisibility } from "./visibility";
import { useAnimatedEntityIcon, useAnimatedIconSequence, useIconFrame } from "./entityArtMotion";
import { LayeredPicture } from "./RecipePicture";
import { CANVAS_Y, frameSize } from "./geometry";
import { glassAlpha, glassPage, GLASS_SCREEN_ALPHA } from "../export/glass";
import dayScene from "./glass-scene/day.webp?url";
import nightScene from "./glass-scene/night.webp?url";
import { btbTexture } from "../skin/btb";
import { bookColors } from "../skin/colors";
import { paintBook } from "../export/bookColors";
import { backdropPage } from "../export/backdropUi";
import { BACKDROP_SCALE, canvasBlock } from "../skin/backdrop";
import { blueprintRow, blueprintTexture, canvasClear, skinParts } from "../skin/blueprint";
import { sidebarLabel, type SidebarKind } from "../export/sidebarText";
import { resolveForeground } from "../skin/vanilla-icons";
import { carouselFrames, conditionIcon, editorArtwork, getReleaseArt, loadPackReleaseIcons, useBackdrop, useReleaseArt, useReleaseArtEpoch } from "./releaseArt";
import { OVERLAY_MARKER } from "../export/contract";
import { depsListName, listName, modalButtons, modalTag, nextListName } from "../export/bookModals";
import type { FlowView } from "./journalFlow";
import { JournalPreview } from "./JournalPreview";
import { journalLines, JOURNAL_WRAP, JOURNAL_BOOK, JOURNAL_FRAME, JOURNAL_RIGHT_CONTENT } from "../export/journal";
import { JournalFlowShell } from "./JournalCanvas";
import { GraphCanvas } from "./GraphCanvas";
import { ExportedLayerContext, type ExportedLayer } from "./exportedLayer";
import { effectiveLayers, toPageBackground } from "../export/background";
import { CHEST_ROOT_SIZE, FULL_SCREEN, phoneFit, btbDrawer, btbFullscreen, pageUi, campaignTag, sidebarRowTag } from "../export/chestUi";
import { pagePlacement } from "../export/layout";
import { PANEL_TEXTURES, darkSkin, resolvePanelTexture } from "../skin/frames";
import shellMetadata from "../../public/template/Quests_RP/textures/tzgq/start_shell.json";
import sidebarMetadata from "../../public/template/Quests_RP/textures/tzgq/start_sidebar.json";
import hoverMetadata from "../../public/template/Quests_RP/textures/tzgq/start_hover.json";
import { editLanguage } from "./editLanguage";
import { uiText } from "../ui/siteLanguage";
import { demoClocks, demoFrame } from "./tour/demo";
import { publicUrl } from "../publicUrl";
import { expandChestControl } from "../export/chestTemplates";
import type { useComparison } from "./useComparison";
import { FULL_SCREENS, GUI_SCALES, PHONE_GUI, SCREEN_PRESETS, bookSize, canvasViewport, fullCanvas, pageInset, projectBook } from "./canvasFit";
import { Fragment, useContext, useLayoutEffect, useEffect, useRef, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { controlRect } from "./uiLayout";
import { simulationMetrics, type GuiScale, type Simulation } from "./guiLayout";
import { formatCooldown, simulatedNodeVisual } from "./preview";
import { openContextMenu } from "./ContextMenu";
import type { Bounty, BountyBoard, Quest } from "../schema/quest";
import { buildPackFiles } from "../export/mcaddon";
import { CLIENT_BUILD, fetchAsset, loadTemplate, verifyBuild } from "../export/loadTemplate";
import { conditionProgressText, EntryPlus } from "./EntryVisuals";
import { LOTTERY_SPIN_TICKS, lotteryAnimated, lotteryDistance, lotteryFrame, lotteryTag, type LotteryPhase, rarityCode } from "../export/lottery";
import { DETAIL_NEXT_SLOT, DETAIL_PIN_SLOT, DETAIL_PREV_SLOT, entrySlot, claimIndex, DETAIL_SHARED_OVERLAY, DETAIL_SHARED_UNDERLAY, detailMarker, OVERLAY_TEXTURE, VANILLA_TOOLTIP } from "../export/detailUi";
import { ACTIVE, CLAIMABLE, COMPLETE, PIN_START, dependencyState, LOCKED, type QuestState } from "../export/contract";
import { effectiveLockedProgress } from "../schema/lockedProgress";
import { modalStatusSlot, nodeStatusSlot, NODE_FRAME_TEXTURE, STATUS_BADGE_PREFIX, STATUS_BADGE_TEXTURE } from "../export/statusBadge";
import { type UiControl } from "../export/jsonUi";
import { skinView } from "../skin/vanilla-icons";
import { vanillaTextureUrl } from "../skin/itemArt";
import type { SiteLocale } from "../i18n/registry";
import { gameLocales } from "../export/gameLanguages";
import { parseLang } from "../schema/lang";
import { McText, stripFormatting } from "./mcText";
import { useEditor } from "../store/editorStore";
import { currentQuestId, formerIds, questKey } from "./questIdentity";
import { DetailEditor, editorEntryShift } from "./DetailEditor";
import { newIdentity } from "../store/progressMode";
import { pngSize, type Rect, type TextureMetadata } from "./nineSlice";
import { UiTexture, type Texture } from "./UiTexture";
import { BOUNTY_CAMPAIGN, BOUNTY_SLOT_LIMIT, boardControl, boardRarities, boardSlots, bountyDetailId, bountyPage, bountyQuest, bountyUrgency, bountyWood } from "../schema/bounty";
import { bountyMetadataStart, cardFoot } from "../export/bountyUi";
import { useBountyPreview } from "./bountyPreview";
import { bountyActions } from "./BountyEditor";
import { BoardList, BoardPopover, boardPartLabel, openPool, useBoardPopover, type BoardPart } from "./BoardEditor";
import {
  addBounty, addPool, addThreshold, bountiesFull, boardFields, offerFields, POOL_LIMIT, poolFields, poolName, removeBounty, removePool,
  reputationFields, useAddBounty,
} from "./bountyFields";
import { leavePools, selectBounty, useBoard, useBountySelection } from "./bountySelection";
import { JournalBoardPage, JournalDataRows, JournalDivider, JournalPoolBounty } from "./JournalDataRows";
import { journalBoard } from "./journalBoard";

const isControl = (value: UiControl | string | undefined): value is UiControl => !!value && typeof value === "object";
type Artifact = Pick<Awaited<ReturnType<typeof buildPackFiles>>, "built"> & {
  /** The expanded root control that shows one page (with every detail), built on first use. */
  pageControl: (name: string, boardIndex?: number) => UiControl | undefined;
  scrollThumb?: UiControl;
  textures: Map<string, Texture>;
  language: Record<SiteLocale, Record<string, string>>;
  /** Rolling-cell texts per lottery reward (generated/lottery.js). */
  lotteryArt: Record<string, string[]>;
  bountyIcons: Map<string, string>;
};
type Slot = { tour?: string; index: number; questId?: string; label: string; texture?: string; icon?: string; data?: string };
async function loadPreviewInputs(): Promise<Map<string, Uint8Array>> {
  if (!import.meta.env.PROD) return loadTemplate();
  try {
    const bytes = await fetchAsset("template/preview.zip?v=" + encodeURIComponent(CLIENT_BUILD));
    return new Map(Object.entries(unzipSync(bytes)));
  } catch {
    // Old or partially deployed sites can still serve individual assets.
    return loadTemplate();
  }
}
let previewTemplate: ReturnType<typeof loadPreviewInputs> | undefined;

/** The same view once the book is closed: nothing darkens it any more. */
const openScene = (night: boolean): CSSProperties => ({ background: `url(${night ? nightScene : dayScene}) center / cover` });

/** A photo taken in the game stands in for the game behind a transparent canvas, under the dark the game adds. */
function glassScene(transparency: number, night: boolean, pane = "0 0 0", paneAlpha = 0): CSSProperties | undefined {
  if (!transparency) return undefined;
  const tint = (color: string, alpha: number) => `linear-gradient(rgb(${color} / ${alpha}), rgb(${color} / ${alpha}))`;
  return { background: `${tint(pane, glassAlpha(paneAlpha, transparency))}, ${tint("0 0 0", GLASS_SCREEN_ALPHA)}, url(${night ? nightScene : dayScene}) center / cover` };
}

const editTextures = new Map<string, Texture>((Object.keys(PANEL_TEXTURES) as (keyof typeof PANEL_TEXTURES)[]).map(part => {
  const metadata = ({ shell: shellMetadata, sidebar: sidebarMetadata, hover: hoverMetadata } as unknown as Record<string, TextureMetadata>)[part];
  return [`textures/tzgq/${PANEL_TEXTURES[part]}`, {
    url: publicUrl(resolvePanelTexture(part)), pixels: metadata?.base_size ?? [16, 16], metadata,
  }];
}));
editTextures.set("textures/tzgq/icon_lock", { url: publicUrl("template/Quests_RP/textures/tzgq/icon_lock.png"), pixels: [24, 22] });
editTextures.set("textures/tzgq/secret_mark", { url: publicUrl("template/Quests_RP/textures/tzgq/secret_mark.png"), pixels: [10, 14] });
// The chapter list is drawn before the pack of a newly opened page is ready.
for (const [name, pixels] of [["sidebar_current", [8, 8]], ["sidebar_group_open", [8, 8]], ["sidebar_group_closed", [8, 8]], ["sidebar_new", [32, 30]]] as const) {
  editTextures.set(`textures/tzgq/${name}`, { url: publicUrl(`template/Quests_RP/textures/tzgq/${name}.png`), pixels: [...pixels] });
}
editTextures.set("textures/tzgq/question_icon", { url: publicUrl("template/Quests_RP/textures/tzgq/question_icon.png"), pixels: [64, 64] });

type PreviewInputs = Pick<ReturnType<typeof useEditor.getState>,
  "config" | "lang" | "itemNames" | "importedResources" | "skinId" | "edgeWidth" | "bookTarget" | "iconUrls" | "uploadedIconIds" | "projectId" | "readUploads" | "backgroundFiles" | "campaignId" | "chapterId" | "pageId"> & { artEpoch?: number };

type PreviewEntry = {
  inputs: PreviewInputs;
  pending: Promise<void>;
  artifact?: Artifact;
};

// Limit the cache to the last generated pack, including any generation still in flight.
let lastPreview: PreviewEntry | undefined;

function findPreview(inputs: PreviewInputs) {
  const cached = lastPreview?.inputs;
  if (cached && cached.projectId === inputs.projectId && cached.config === inputs.config &&
      cached.lang === inputs.lang && cached.itemNames === inputs.itemNames && cached.importedResources === inputs.importedResources && cached.skinId === inputs.skinId && cached.edgeWidth === inputs.edgeWidth &&       cached.bookTarget === inputs.bookTarget && cached.iconUrls === inputs.iconUrls &&
      (inputs.artEpoch === undefined || cached.artEpoch === inputs.artEpoch) &&
      cached.readUploads === inputs.readUploads && cached.backgroundFiles === inputs.backgroundFiles &&
      cached.campaignId === inputs.campaignId && cached.chapterId === inputs.chapterId && cached.pageId === inputs.pageId) return lastPreview;
}

// A completed build can precede the DOM commit by several frames. Keep URLs valid
// for as long as any SVG/image needs them, including WebKit repaints after an edit.
// Weak keys reuse the encoding of unchanged textures without retaining old previews.
const textureUrls = new WeakMap<Uint8Array, string>();
function textureUrl(bytes: Uint8Array) {
  let url = textureUrls.get(bytes);
  if (!url) {
    let binary = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    url = "data:image/png;base64," + btoa(binary);
    textureUrls.set(bytes, url);
  }
  return url;
}

useEditor.subscribe((state, previous) => {
  if (state.packCatalog !== previous.packCatalog) lastPreview = undefined;
});

function cachedPreview(inputs: PreviewInputs): PreviewEntry {
  const match = findPreview(inputs);
  if (match) return match;
  const previous = lastPreview;
  const entry: PreviewEntry = {
    inputs,
    pending: generatePreview(inputs).then(artifact => {
      entry.artifact = artifact;
    }, error => {
      // A failed refresh (a new site build deployed meanwhile, a missing asset) leaves the previous
      // preview on screen, so it stays the live one and keeps its texture URLs.
      if (lastPreview === entry) lastPreview = previous?.artifact ? previous : undefined;
      throw error;
    }),
  };
  lastPreview = entry;
  return entry;
}

async function generatePreview({ config, lang, itemNames, importedResources, skinId, edgeWidth, bookTarget, iconUrls, uploadedIconIds, readUploads, backgroundFiles, campaignId, chapterId, pageId }: PreviewInputs): Promise<Artifact> {
  if (demoFrame) document.body.dataset.generations = String(Number(document.body.dataset.generations ?? 0) + 1);
  if (demoFrame) await pageArt(JSON.stringify([campaignId, chapterId, pageId]) + ":details");
  previewTemplate ??= loadPreviewInputs().catch((error: unknown) => { previewTemplate = undefined; throw error; });
  const [template, uploads, release] = await Promise.all([previewTemplate, readUploads(), loadPackReleaseIcons(config, uploadedIconIds), verifyBuild()]);
  if (demoFrame) demoClocks(release.icons);
  const result = await buildPackFiles({
    tutorialPreview: demoFrame, config, lang, itemNames, importedResources, edgeWidth, bookTarget, skin: skinView(skinId, Object.keys(iconUrls)), identity: newIdentity(),
    template, uploads, releaseIcons: release.icons, releaseArt: getReleaseArt(), releaseArtFailed: release.unavailable, uploadedIconIds, loadFrame: async path => template.get(path) ?? fetchAsset(path), confirmOverLimit: true,
    backgrounds: new Map(Object.entries(backgroundFiles)), focusPage: { campaignId, chapterId, pageId },
  }, true);
  const chest = result.chestUi as unknown as Record<string, UiControl>;
  const root = chest.tzgq_quest_book.controls![0].tzgq_data;
  const entries = root.controls ?? [];
  const shared = entries.filter(group => !Object.keys(group).some(name => /^(tzgq_page_|tzgq_detail_|tzgq_bounty_|tzgq_flow_)/.test(name)));
  const details = entries.filter(group => Object.keys(group)[0].startsWith("tzgq_detail_"));
  const pages = new Map(entries.flatMap(group => Object.entries(group)).filter(([name]) => name.startsWith("tzgq_page_")));
  const bounty = entries.filter(group => Object.keys(group)[0].startsWith("tzgq_bounty_"));
  const expanded = new Map<string, UiControl>();
  // Expanding templates for every page on each refresh is wasted work; expand the page on demand.
  const pageControl = (name: string, boardIndex = 0) => {
    if (name.startsWith("tzgq_journal_board")) {
      if (!expanded.has(name)) expanded.set(name, expandChestControl(chest, {
        ...root, controls: entries.filter(group => group[name] || Object.keys(group)[0].startsWith("tzgq_modal_")),
      }));
      return expanded.get(name);
    }
    if (name.startsWith("tzgq_bounty_")) {
      // A bounty opens over its own board.
      const below = boardControl("tzgq_bounty_board", boardIndex);
      const board = bounty.filter(group => group[below] || group[name]);
      if (!board.length) return undefined;
      let control = expanded.get(name);
      if (!control) {
        control = expandChestControl(chest, { ...root, controls: [...shared, ...board] });
        expanded.set(name, control);
      }
      return control;
    }
    if (name.startsWith("tzgq_modal_") || name.startsWith("tzgq_flow_")) {
      const modal = entries.find(group => group[name])?.[name];
      if (!modal) return undefined;
      let control = expanded.get(name);
      if (!control) {
        control = expandChestControl(chest, modal);
        expanded.set(name, control);
      }
      return control;
    }
    if (name === "tzgq_journal") {
      const book = entries.find(group => group.tzgq_journal)?.tzgq_journal;
      if (!book) return undefined;
      let control = expanded.get(name);
      if (!control) {
        control = expandChestControl(chest, book);
        expanded.set(name, control);
      }
      return control;
    }
    const page = pages.get(name);
    if (!page) return undefined;
    let control = expanded.get(name);
    if (!control) {
      // Expand local details here. The chapter list can also request a detail from another page.
      const built = result.built.pages.find(entry => `tzgq_page_${entry.layoutId}` === name);
      const own = new Set((built?.details ?? []).map(({ id }) => `tzgq_detail_${id}`));
      control = expandChestControl(chest, { ...root, controls: [...shared, { [name]: page },
        ...details.filter(group => own.has(Object.keys(group)[0]))] });
      expanded.set(name, control);
    }
    return control;
  };
  const textures = new Map<string, Texture>([[VANILLA_TOOLTIP, {
    url: publicUrl("skin/ui/purpleBorder.png"), pixels: [16, 16],
    metadata: { nineslice_size: 4, base_size: [16, 16] },
  }]]);
  for (const [path, bytes] of result.files) {
    if (!path.startsWith("Quests_RP/textures/") || !path.endsWith(".png")) continue;
    const url = textureUrl(bytes);
    textures.set(path.slice("Quests_RP/".length, -4), {
      url, pixels: pngSize(bytes), metadata: readJson<TextureMetadata>(result.files, path.replace(/\.png$/, ".json")),
    });
  }
  const languageFor = (locale: SiteLocale) => parseLang(
    new TextDecoder().decode(result.files.get(`Quests_RP/texts/${locale}.lang`)),
  );
  const lotterySource = new TextDecoder().decode(result.files.get("Quests_BP/scripts/generated/lottery.js") ?? new Uint8Array());
  const lotteryArt = JSON.parse(/^export const lotteryArt = (.*);\s*$/s.exec(lotterySource)?.[1] ?? "{}") as Record<string, string[]>;
  const bountySource = new TextDecoder().decode(result.files.get("Quests_BP/scripts/generated/bounty.js"));
  const bountyData = JSON.parse(/^export default (.*);\s*$/s.exec(bountySource)?.[1] ?? "null") as
    { pools: { bounties: { id: string; iconTexture: string }[] }[] }[] | null;
  const bountyIcons = new Map(bountyData?.flatMap(board => board.pools.flatMap(pool => pool.bounties.map(offer => [offer.id, offer.iconTexture] as const))));
  return { built: result.built, pageControl, scrollThumb: skinId === "journal" ? chest.journal_scroll_thumb : chest.graph_scroll_thumb, textures, lotteryArt, bountyIcons, language: Object.fromEntries(gameLocales.map(id => [id, languageFor(id)])) as Artifact["language"] };
}

/** The quest an open journal book shows: the selected one, else the current one, else the page's first. */
function bookQuest(state: ReturnType<typeof useEditor.getState>, current?: string): string | null {
  const quests = state.config.campaigns.find(entry => entry.id === state.campaignId)?.quests ?? [];
  const selected = state.selection?.kind === "quest" ? state.selection.id : undefined;
  const here = pageNodes({ quests }, state.chapterId, state.pageId);
  return (quests.find(quest => quest.id === selected) ?? here.find(quest => quest.id === current) ?? here[0])?.id ?? null;
}

/** Phone screens measured in game, in GUI units, by the interface size in the game's settings. Shown at GUI scale 3. */
const fullPhones = [
  { id: "phone100", scale: "100%", ...FULL_SCREENS.phone },
  { id: "phone80", scale: "80%", width: 603, height: 270 },
];

export function PackagePreview({ onSkippedPages, resetSimulation, liveOnly, proofOpen, setProofOpen, comparison, proofPanel, proofHost, phone, previewLocale, reference, referenceControls, simulation, setSimulation, zoom, bountyOpen, onBounty }: {
  onSkippedPages: (ids: string[]) => void;
  resetSimulation: number; liveOnly?: boolean; proofOpen: boolean; setProofOpen: (open: boolean) => void; comparison: ReturnType<typeof useComparison>;
  proofPanel?: HTMLDivElement | null;
  proofHost?: HTMLDivElement | null; phone?: boolean;
  previewLocale: SiteLocale;
  reference: string | null; referenceControls: ReactNode; simulation: Simulation;
  setSimulation: (value: Simulation) => void; bountyOpen: boolean; onBounty: (open: boolean) => void; zoom: "fit" | "100" | "200";
}) {
  const state = useEditor();
  const [journalVisit, setJournalVisit] = useState(0);
  const release = useReleaseArt();
  const viewport = useRef<HTMLDivElement>(null);
  const tools = useContext(TouchGraph);
  const savedScroll = useRef<{ left: number; top: number; graph?: { left: number; top: number } } | null>(null);
  const [space, setSpace] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(() => {
    const cached = findPreview(state);
    return cached?.artifact ? cached : undefined;
  });
  // While a refresh is generating, keep showing the last preview of the same project and look.
  // The journal book lists every page at once, so its preview also survives a page change.
  const fresh = ready === findPreview(state) ? ready?.artifact : undefined;
  const stale = ready?.artifact && ready.inputs.projectId === state.projectId && ready.inputs.skinId === state.skinId &&
    ready.inputs.bookTarget === state.bookTarget && (state.skinId === "journal" || ready.inputs.campaignId === state.campaignId &&
    ready.inputs.chapterId === state.chapterId && ready.inputs.pageId === state.pageId) ? ready.artifact : undefined;
  const artifact = fresh ?? stale;
  const previewConfig = artifact ? ready?.inputs.config : undefined;
  const [error, setError] = useTransientError();
  const { resolution, guiScale } = simulation;
  const defaultPreset = fullPhones.find(entry => entry.width * 3 === resolution.width && entry.height * 3 === resolution.height)?.id ?? (resolution.width === PHONE_GUI.width && resolution.height === PHONE_GUI.height ? "phone" : SCREEN_PRESETS.some(preset => preset.width === resolution.width && preset.height === resolution.height)
    ? `${resolution.width}x${resolution.height}` : "custom");
  const [preset, setPreset] = useState(defaultPreset);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const setResolution = (value: Simulation["resolution"]) => setSimulation({ ...simulation, resolution: value });
  const setGuiScale = (value: GuiScale) => setSimulation({ ...simulation, guiScale: value });
  const [inspect, setInspect] = useState(false);
  const editing = !bountyOpen && state.display === "graph";
  const [closed, setClosed] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, QuestState | "cooldown" | "hourglass">>({});
  const [pins, setPins] = useState(new Map<string, string[]>());
  const [pinLimit, setPinLimit] = useState(false);
  useEffect(() => {
    if (!pinLimit) return;
    const timer = window.setTimeout(() => setPinLimit(false), 3000);
    return () => window.clearTimeout(timer);
  }, [pinLimit]);
  // Remove completed pins even when completion came from the simulation menu.
  useEffect(() => {
    setPins(current => {
      let next = current;
      for (const [campaign, ids] of current) {
        const remaining = ids.filter(id => {
          const mode = overrides[campaign + "/" + id] ?? state.preview;
          return mode !== COMPLETE && mode !== "cooldown";
        });
        if (ids.length !== remaining.length) {
          if (next === current) next = new Map(current);
          next.set(campaign, remaining);
        }
      }
      return next;
    });
  }, [overrides, state.preview]);
  const questStatus = (quest: Quest) => simulatedNodeVisual(editing ? "derived" : state.preview, quest.deps,
    editing ? undefined : overrides[`${state.campaignId}/${quest.id}`]);
  const contextQuest = editing ? undefined : (id: string, x: number, y: number) => {
    const key = `${state.campaignId}/${id}`;
    const targetQuest = state.config.campaigns.find(entry => entry.id === state.campaignId)?.quests.find(entry => entry.id === id);
    const targetCampaign = state.config.campaigns.find(entry => entry.id === state.campaignId);
    const options: readonly (readonly [QuestState | "cooldown" | "hourglass", string])[] = [
      [LOCKED, "ui.locked"], [ACTIVE, "ui.inProgress"], [CLAIMABLE, "ui.claimable"], [COMPLETE, "ui.completed"],
      ...(targetQuest && targetCampaign && effectiveLockedProgress(targetCampaign, targetQuest) === "remember" ? [["hourglass", "ui.waitingUnlock"] as const] : []),
      ...(targetQuest?.repeatable ? [["cooldown", "ui.cooldown2"] as const] : []),
    ];
    openContextMenu(x, y, [
      ...options.map(([status, label]) => ({
        label: uiText(label), run: () => setOverrides(current => ({ ...current, [key]: status })),
      })),
      { label: uiText("ui.clearSimulation"), disabled: !overrides[key], run: () => setOverrides(current => {
        const next = { ...current };
        delete next[key];
        return next;
      }) },
    ]);
  };
  useEffect(() => { if (editing) setClosed(false); }, [editing]);
  // Both views draw from the generated pack; editing adds an interaction layer on top (spec §4.1).
  const loadPack = !liveOnly || !editing;
  const [bounds, setBounds] = useState(false);
  const [openDetail, setDetail] = useState<string | null>(null);
  const detail = openDetail && currentQuestId(openDetail);
  /** The default skin's and BTB's boards are edited in place; the journal has its own pages for this. */
  const boardEditing = bountyOpen && state.display === "graph" && state.skinId !== "journal";
  const widthFit = state.skinId !== "journal" && !!detail && (editing && tools.touch || boardEditing && !!phone);
  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) return;
    if (widthFit) {
      node.scrollTo(0, 0);
    } else if (!widthFit && savedScroll.current) {
      node.scrollTo(savedScroll.current);
      if (savedScroll.current.graph) node.querySelector(".graph-embedded")?.scrollTo(savedScroll.current.graph);
      savedScroll.current = null;
    }
  }, [widthFit]);
  const openBoard = useBoard();
  const boardSelection = useBountySelection(openBoard);
  const newOffer = useAddBounty(openBoard);
  const boardPopover = useBoardPopover();
  const boardWasOpen = useRef(bountyOpen);
  const [boardActive, setBoardActive] = useState(false);
  const [boardRarity, setBoardRarity] = useState<string>();
  const [boardSpecial, setBoardSpecial] = useState<number>();
  const [bountyAbandon, setBountyAbandon] = useState(false);
  /** Groups the preview player folded or unfolded, keyed campaign/group (chapter-sidebar.md §5). */
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const [confirmBatch, setConfirmBatch] = useState(false);
  const [journalClaims, setJournalClaims] = useState(new Set<string>());
  const [choicePreview, setChoicePreview] = useState<number | null>(null);
  const [modal, setModal] = useState<string | null>(null);
  const [modalReturn, setModalReturn] = useState<string | null>(null);
  const [detailReturn, setDetailReturn] = useState<string | null>(null);
  useEffect(() => {
    setJournalClaims(new Set());
    setOverrides({});
    setPins(new Map());
    setModal(null);
    setModalReturn(null);
    setDetailReturn(null);
  }, [state.projectId, resetSimulation]);
  /** The lottery panel as the preview player sees it (docs/spec/lottery.md). */
  const [lotteryPreview, setLotteryPreview] = useState<{
    reward: number; size: number; position: number; sub: number; phase: LotteryPhase; pick: number; started: number; claimed: boolean;
  } | null>(null);
  const keepReward = useRef(false);
  useEffect(() => {
    if (keepReward.current) { keepReward.current = false; return; }
    setPinLimit(false); setConfirmBatch(false); setChoicePreview(null); setLotteryPreview(null);
  }, [detail]);
  useEffect(() => {
    if (lotteryPreview?.phase !== "spin") return;
    // One game tick is 50 ms; the strip follows the same ease-out curve as the runtime.
    const timer = window.setTimeout(() => setLotteryPreview(current => {
      if (current?.phase !== "spin") return current;
      const elapsed = Math.floor((performance.now() - current.started) / 50);
      if (elapsed >= LOTTERY_SPIN_TICKS) return { ...current, phase: "done", position: current.pick, sub: 0 };
      const { position, sub } = lotteryFrame(elapsed, lotteryDistance(current.pick, current.size), current.size);
      return { ...current, position, sub };
    }), 50);
    return () => window.clearTimeout(timer);
  }, [lotteryPreview]);
  useEffect(() => {
    if (!demoFrame) return;
    const clear = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (id === "p-claim") setOverrides({});
      setDetail(id.startsWith("d-") && id !== "d-open" ? useEditor.getState().config.campaigns[0].quests[0].id : null);
      setClosed(false);
    };
    window.addEventListener("btb:tour-reset", clear);
    return () => window.removeEventListener("btb:tour-reset", clear);
  }, []);
  useEffect(() => {
    // Restoring the graph after the final demonstration also reopens the
    // practice detail. Do not undo that reset when the display effect runs.
    // Leaving the journal's bounty board returns to the book, not to the flowchart.
    if (!demoFrame || !editing) setDetail(editing && boardWasOpen.current && state.skinId === "journal" ? bookQuest(useEditor.getState()) : null);
    boardWasOpen.current = bountyOpen;
    setBoardActive(false);
    setBoardRarity(undefined);
    setBoardSpecial(undefined);
    setBountyAbandon(false);
    setClosed(false);
  }, [editing, bountyOpen, bountyOpen && openBoard?.id, state.projectId, resetSimulation]);
  // An open bounty follows the bounty list, and closes when something other than a bounty is chosen there.
  const chosenBounty = boardSelection.kind === "bounty" ? boardSelection.id : undefined;
  useEffect(() => {
    if (boardEditing) setDetail(current => current && (chosenBounty ?? null));
    boardPopover.close();
  }, [boardEditing, chosenBounty]);
  useEffect(() => {
    if (!boardEditing) return;
    const open = (event: Event) => setDetail((event as CustomEvent<string>).detail);
    window.addEventListener("tzgq:edit-bounty", open);
    return () => window.removeEventListener("tzgq:edit-bounty", open);
  }, [boardEditing]);
  // The open journal book follows the sidebar. An empty page has nothing to open, so it shows its flowchart.
  useEffect(() => {
    if (editing && state.skinId === "journal") setDetail(current => current && bookQuest(useEditor.getState(), current));
  }, [editing, state.skinId, state.campaignId, state.chapterId, state.pageId, state.selection]);
  // Edit view: double-click, "打开详情" or Enter opens the selected quest's detail for editing (spec §4.7).
  useEffect(() => {
    if (!editing) return;
    const open = () => {
      const selection = useEditor.getState().selection;
      if (selection?.kind === "quest") {
        const node = viewport.current;
        if (tools.touch && node && !savedScroll.current) {
          const stage = node.querySelector(".graph-embedded");
          savedScroll.current = { left: node.scrollLeft, top: node.scrollTop,
            graph: stage ? { left: stage.scrollLeft, top: stage.scrollTop } : undefined };
        }
        setDetail(selection.id);
      }
    };
    window.addEventListener("tzgq:edit-detail", open);
    return () => window.removeEventListener("tzgq:edit-detail", open);
  }, [editing, tools.touch]);
  useEffect(() => {
    setModal(null);
    setModalReturn(null);
    setDetailReturn(null);
    setChoicePreview(null);
    setLotteryPreview(null);
  }, [editing, state.campaignId, state.chapterId, state.pageId]);
  const artEpoch = useReleaseArtEpoch();
  const { config, lang, itemNames, importedResources, skinId, edgeWidth, bookTarget, iconUrls, uploadedIconIds, readUploads, projectId, backgroundFiles, backgroundUrls, backgroundSizes } = state;
  useEffect(() => { setDrawerOpen(false); }, [projectId, skinId, state.display]);

  const overlay = comparison.settings;
  const screen = overlay?.enabled ? { width: overlay.width, height: overlay.height } : resolution;
  const scale = overlay?.enabled ? overlay.scale : guiScale;


  useEffect(() => {
    const element = viewport.current!;
    const observer = new ResizeObserver(([entry]) => {
      // Proof controls borrow the top margin without changing fit scale.
      const width = entry.contentRect.width;
      const height = entry.borderBoxSize[0].blockSize;
      // Keep the last scene mounted while the keyboard temporarily hides the canvas.
      if (width && height) setSpace({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!loadPack) return;
    const entry = cachedPreview({ config, lang, itemNames, importedResources, skinId, edgeWidth, bookTarget, iconUrls, uploadedIconIds, projectId, readUploads, backgroundFiles,
      campaignId: state.campaignId, chapterId: state.chapterId, pageId: state.pageId, artEpoch });
    let canceled = false;
    setError("");
    void entry.pending.then(() => {
      if (!canceled) setReady(entry);
    }, failure => {
      if (!canceled) setError(failure instanceof Error ? failure.message : String(failure));
    });
    return () => { canceled = true; };
  }, [config, lang, itemNames, importedResources, skinId, edgeWidth, bookTarget, iconUrls, uploadedIconIds, projectId, readUploads, backgroundFiles, loadPack, state.campaignId, state.chapterId, state.pageId, artEpoch]);

  const campaign = config.campaigns.find(({ id }) => id === state.campaignId);
  const chapter = campaign?.chapters.find(({ id }) => id === state.chapterId);
  const completed = (target: NonNullable<typeof campaign>, id: string) => {
    if (!target.quests.some(quest => quest.id === id)) return false;
    const visual = overrides[`${target.id}/${id}`] ?? state.preview;
    return visual === "complete" || visual === "claimable" || visual === "cooldown";
  };
  // What the simulated choices have shut, per campaign (docs/spec/exclusive-quests.md §4).
  const closedCache = new Map<string, ClosedRoutes>();
  const closedIn = (target: NonNullable<typeof campaign>) => {
    let routes = closedCache.get(target.id);
    if (!routes) closedCache.set(target.id, routes = closedRoutes(target, id => !editing && completed(target, id)));
    return routes;
  };
  const bountyAvailable = (bountyUnlock: BountyBoard["unlock"]) => !bountyUnlock || config.campaigns.some(target => {
    if ("questId" in bountyUnlock) return completed(target, bountyUnlock.questId);
    const required = target.quests.filter(quest => quest.chapterId === bountyUnlock.chapterId && !quest.optional && !closedIn(target).quests.has(quest.id));
    return required.length > 0 && required.every(quest => completed(target, quest.id));
  });
  const boardIndex = Math.max(0, previewConfig?.bounties?.findIndex(entry => entry.id === openBoard?.id) ?? 0);
  const board = previewConfig?.bounties?.[boardIndex];
  const unlockOf = (id?: string) => config.bounties?.find(entry => entry.id === id)?.unlock;
  const bounty = useBountyPreview(board, bountyOpen && !closed, id => config.campaigns.some(target => completed(target, id)));
  const bountyIndex = bountyOpen && detail ? bounty.slots.findIndex(slot => slot && "instance" in slot && String(slot.instance) === detail) : -1;
  const bountySlot = bounty.slots[bountyIndex];
  const editedBounty = boardEditing && detail ? openBoard?.pools.flatMap(pool => pool.bounties).find(offer => offer.id === detail) : undefined;
  // A bounty added a moment ago has no detail page until the preview is generated again; the board stays until then.
  const editedPage = editedBounty && `tzgq_bounty_detail_${bountyDetailId(editedBounty.id)}`;
  const editedLayer = editedPage && artifact?.pageControl(editedPage, boardIndex)?.controls?.find(group => group[editedPage])?.[editedPage];
  const editedDetail = editedLayer ? editedBounty : undefined;
  const bountyDetail: { offer: Bounty; status: "offered" | "active" | "ready" | "failed"; instance: number; deadline?: number } | undefined =
    editedDetail ? { offer: editedDetail, status: "offered", instance: -1 } : bountySlot && "offer" in bountySlot ? bountySlot : undefined;
  const bountyRemaining = bountyDetail?.status === "active" && bountyDetail.deadline !== undefined ? Math.max(0, bountyDetail.deadline - bounty.now) : 0;
  const chapterOpen = (target: NonNullable<typeof campaign>, entry: NonNullable<typeof chapter>) =>
    editing || chapterAvailable(target, entry, id => completed(target, id), undefined, closedIn(target));
  const chapterLocked = Boolean(campaign && chapter && !chapterOpen(campaign, chapter));
  const fallbackChapter = chapterLocked && campaign
    ? [...campaign.chapters].sort((a, b) => a.order - b.order).find(entry => chapterOpen(campaign, entry)) : undefined;
  useEffect(() => {
    if (campaign && fallbackChapter) state.openPage(campaign.id, fallbackChapter.id, fallbackChapter.pages[0].id);
  }, [campaign, fallbackChapter, state.openPage]);
  const authored = chapter?.pages.find(({ id }) => id === state.pageId);
  const book = projectBook(config.campaigns, bookTarget, skinId);
  const fullBook = bookTarget.kind === "full" && skinId !== "journal";
  let canvas = canvasViewport(book, skinId);
  const artifactPage = artifact?.built.pages.find((entry) =>
    entry.campaignId === state.campaignId && entry.chapterId === state.chapterId && entry.pageId === state.pageId);
  // Before the first pack exists (or for a page it does not have yet) draw the shell live.
  const liveShell = !artifactPage;
  const editPage = liveShell && campaign && chapter && authored ? {
    ...pagePlacement(campaign.chapters, chapter, authored, [], campaign.chapterGroups),
    layoutId: "editor", token: "", pageId: authored.id, width: authored.width, height: authored.height,
    campaignId: campaign.id, campaignTitleKey: campaign.titleKey, chapterId: chapter.id, chapterTitleKey: chapter.titleKey,
    chapterTitles: Object.fromEntries(campaign.chapters.map(entry => [entry.id, entry.titleKey])), edges: [],
    groupTitles: Object.fromEntries((campaign.chapterGroups ?? []).map(group => [group.id, group.titleKey])),
    details: undefined, detailStart: undefined, detailSlots: undefined, blockSlot: undefined,
  } : undefined;
  const page = editPage ?? artifactPage;
  const activeDetail = !bountyOpen && !chapterLocked && detail && campaign?.quests.find((quest) => quest.id === detail && (skinId === "journal" || quest.chapterId === state.chapterId || linkAt(quest, state.chapterId, state.pageId)));
  const remembered = useRef(new Map<string, string>());
  const memoryKey = (chapterId: string) => [projectId, state.campaignId, chapterId].join("/");
  let pageFallback: string | undefined;
  const glass = canvasClear(config, skinId);
  const block = canvasBlock(config, skinId);
  const blockUrl = useBackdrop(block?.texture);
  const previewBrightness = useEditor(state => state.previewBrightness);
  const colors = bookColors(config, skinId);
  let screenSize: { width: number; height: number } | undefined;
  let skipped = "";
  let screenStatus: ReactNode;
  let detailToggle: ReactNode;
  let detailEditor: ReactNode;
  let content: ReactNode = <p className="preview-message" role={error ? "alert" : "status"}>{error || uiText("ui.generatingPackagePreview")}</p>;

  if (page && campaign && chapter && (liveShell || artifact) && (!bountyOpen || board)) {
    const liveTextures = new Map(editTextures);
    for (const { file, texture, pixels, metadata } of skinParts(skinId)) {
      liveTextures.set(texture, { url: publicUrl(`${file}.png`), pixels: [...pixels], metadata });
    }
    const liveForeground = (id: string) => {
      const url = editorArtwork(id, iconUrls, release, uploadedIconIds);
      if (!url) return resolveForeground(id, false).texture;
      const key = `editor:icon/${id}`;
      liveTextures.set(key, { url, pixels: [64, 64] });
      return key;
    };
    const authoredPage = chapter.pages.find(entry => entry.id === state.pageId);
    if (liveShell) (page as BuiltPage).backgroundLayers = effectiveLayers(config, chapter, authoredPage).flatMap(layer => {
      const pixels = backgroundSizes[layer.assetId];
      const url = backgroundUrls[layer.assetId];
      if (!layer.visible || !pixels || !url) return [];
      const bg = toPageBackground(layer, pixels);
      liveTextures.set(bg.texture, { url, pixels });
      return [{ ...bg, id: layer.id, aboveGraph: layer.aboveGraph }];
    });
    const paperBoard = bountyOpen && skinId === "journal";
    // Edit view: the same book as quests, listing every authored bounty by rarity.
    const boardEdit = paperBoard && state.display === "graph" && openBoard ? journalBoard(openBoard) : undefined;
    const editedOffer = boardEdit && (boardEdit.offers.find(offer => boardSelection.kind === "bounty" && offer.id === boardSelection.id) ?? boardEdit.offers[0]);
    const journal = skinId === "journal" && !bountyOpen;
    const journalArt: Pick<ComponentProps<typeof JournalPreview>, "icon" | "conditionIcon" | "questFrames"> = {
      icon: id => editorArtwork(id, iconUrls, release, uploadedIconIds),
      conditionIcon: condition => conditionIcon(condition, iconUrls, release, uploadedIconIds),
      questFrames: quest => carouselFrames(quest, iconUrls, release, uploadedIconIds),
    };
    const control = journal ? { size: FULL_SCREEN, controls: [] } : liveShell ? {
      size: darkSkin(skinId) ? FULL_SCREEN : CHEST_ROOT_SIZE, controls: [
        ...(skinId === "btb" ? [btbFullscreen(), paintBook([btbDrawer([page], book, liveForeground)], colors)[0]] : []),
        { editor_book: glassPage(backdropPage(paintBook(pageUi(page, new Set(Object.keys(iconUrls)), book, liveForeground, skinId, undefined, undefined, undefined, undefined), colors), block), glass, false) },
      ],
    } : artifact?.pageControl(paperBoard ? boardControl("tzgq_journal_board", boardIndex) : bountyOpen ? bountyDetail ? `tzgq_bounty_detail_${bountyDetailId(bountyDetail.offer.id)}` : boardControl("tzgq_bounty_board", boardIndex) : `tzgq_page_${page.layoutId}`, boardIndex);
    /** The two pages of the journal's bounty editor: the board's settings, and what follows a bounty's rewards. */
    const boardPages = (view: { titleKey: string }, offer: Bounty) => {
      const board = openBoard!;
      const rows = { icon: journalArt.icon, phone: !!phone };
      const page = { subtitle: text(view.titleKey), art: journalArt.icon };
      const pool = boardSelection.kind === "pool" ? board.pools.find(entry => entry.id === boardSelection.id) : undefined;
      return {
        info: {
          open: boardSelection.kind === "info", select: () => selectBounty(),
          page: <JournalBoardPage kind="board" title={text("tzgq.ui.journal_board_info")} icon={board.icon} {...page}>
            <JournalDataRows fields={boardFields(board)} {...rows} />
            <JournalDivider>{text("tzgq.ui.bounty_reputation")}</JournalDivider>
            <JournalDataRows fields={reputationFields(board)} {...rows} />
            <button type="button" className="journal-action journal-settings-action" data-journal-threshold="" onClick={addThreshold}>+ {uiText("ui.reputationThreshold")}</button>
          </JournalBoardPage>,
        },
        pools: {
          open: !!pool,
          show: (open: boolean) => open ? selectBounty({ kind: "pool", id: (board.pools.find(entry => entry.bounties.some(item =>
            boardSelection.kind === "bounty" && item.id === boardSelection.id)) ?? board.pools[0]).id }) : leavePools(),
          rows: board.pools.map(entry => ({ id: entry.id, name: poolName(board, entry), selected: entry === pool })),
          select: (id: string) => selectBounty({ kind: "pool", id }),
          add: !bountiesFull(config) ? () => addPool() : undefined,
          page: pool && <JournalBoardPage key={pool.id} kind="pool" title={poolName(board, pool)} icon={pool.bounties[0].icon} {...page}>
            <div className="journal-count">{uiText("ui.bounty")}<i /><b>{pool.bounties.length}</b></div>
            {pool.bounties.map(entry => <JournalPoolBounty key={entry.id} offer={entry} name={text(entry.titleKey)} art={journalArt.icon}
              rarity={text("tzgq.ui.bounty_rarity_" + (entry.rarity ?? "common"))} open={() => selectBounty({ kind: "bounty", id: entry.id })} />)}
            {pool.bounties.length < POOL_LIMIT && !bountiesFull(config) && <div className="journal-condition journal-pool-add">
              <button type="button" className="detail-add" data-journal-pool-add="" aria-label={uiText("ui.bounty")} onClick={() => addBounty(pool.id)}><EntryPlus /></button>
            </div>}
            <JournalDivider>{uiText("ui.bounty.poolSettings")}</JournalDivider>
            <JournalDataRows fields={poolFields(board, pool)} {...rows} />
            {board.pools.length > 1 && <button type="button" className="journal-action journal-settings-action" data-journal-remove=""
              onClick={() => removePool(pool.id)}>{uiText("ui.removePool")}</button>}
          </JournalBoardPage>,
        },
        add: newOffer.add && ((level: string) => newOffer.add!(level as NonNullable<Bounty["rarity"]>)),
        settings: <>
          <JournalDivider>{uiText("ui.bounty.settings")}</JournalDivider>
          <JournalDataRows key={offer.id} fields={offerFields(board, offer, bountyActions(offer).change)} {...rows} />
          {board.pools.some(pool => pool.bounties.length > 1 && pool.bounties.some(entry => entry.id === offer.id)) &&
            <button type="button" className="journal-action journal-settings-action" data-journal-remove="" onClick={() => removeBounty(offer.id)}>{uiText("ui.removeBounty")}</button>}
        </>,
      };
    };
    const localized = (key: string) => (liveShell ? resolveProjectText(lang, state.locale, key).value || editLanguage[state.locale]?.[key] || editLanguage.en_US[key] :
      artifact?.language[previewLocale]?.[key] ?? artifact?.language.en_US[key] ??
      // A quest or bounty added a moment ago is not in the generated pack yet.
      (resolveProjectText(lang, state.locale, key).value || undefined)) ?? key;
    const text = (key: string) => {
      const sign = boardEditing && /^tzgq\.bounty\.sign\.(.+)\.(name|about|rarity|foot)$/.exec(key);
      const live = sign && openBoard?.pools.flatMap(pool => pool.bounties).find(offer => offer.id === sign[1]);
      // While editing, a sign follows the project at once instead of waiting for the next generated preview.
      if (live && sign[2] === "rarity") return (rarityCode(live.rarity) ?? "§f") + localized("tzgq.ui.bounty_rarity_" + (live.rarity ?? "common"));
      if (live && sign[2] === "foot") return cardFoot(live.rarity ?? "common", localized("tzgq.ui.bounty_rarity_" + (live.rarity ?? "common")), localized("tzgq.ui.bounty_reputation"), live.reputation);
      if (live) return resolveProjectText(lang, state.locale, sign[2] === "name" ? live.titleKey : live.descriptionKey).value.replace(/§./g, "").replace(/\s+/g, " ").trim() || localized(key);
      const match = liveShell && /^(.*)\.sidebar_(chapter|member|group|campaign)_([01])$/.exec(key);
      return match ? sidebarLabel(localized(match[1]), match[2] as SidebarKind)[Number(match[3])] : localized(key);
    };
    const quests = new Map(campaign.quests.map((quest) => [quest.id, quest]));
    const status = (quest: Quest) => {
      if (editing) return questStatus(quest);
      if (closedIn(campaign).quests.has(quest.id)) return "locked";
      const owner = campaign.chapters.find(value => value.id === quest.chapterId);
      if (owner && !chapterOpen(campaign, owner)) return "locked";
      if (!overrides[`${campaign.id}/${quest.id}`] && state.preview === "derived") {
        return thresholdMet(quest.deps, quest.depMode ?? "all", quest.depCount, id => completed(campaign, id)) ? "active" : "locked";
      }
      return questStatus(quest);
    };
    /** Mirrors routeTag in ui/chest.js. */
    const routeState = (quest: Quest) => closedIn(campaign).quests.has(quest.id) ? "closed" as const :
      exclusivePeers(campaign, quest).length && (editing || !completed(campaign, quest.id)) ? "pick" as const : undefined;
    const visibilitySnapshot = {
      complete: (id: string) => completed(campaign, id),
      unlocked: (id: string) => {
        const target = quests.get(id);
        if (!target) return false;
        const owner = campaign.chapters.find(value => value.id === target.chapterId);
        if (owner && !chapterOpen(campaign, owner)) return false;
        return status(target) !== "locked";
      },
      questsById: quests,
    };
    const questVis = (quest: Quest) => {
      if (editing) return "visible" as const;
      const questPage = campaign.chapters.find(entry => entry.id === quest.chapterId)?.pages.find(entry => entry.id === quest.pageId);
      return questVisibility(quest, visibilitySnapshot, questPage);
    };
    /** Mirrors visibilityOn in ui/chest.js: how the page of this node shows it. */
    const nodeVis = (node: PageNode) => {
      const { link } = node;
      if (!link || editing) return questVis(node);
      const owner = campaign.chapters.find(entry => entry.id === node.chapterId);
      if (link.hideUntilOriginal && (!owner || !chapterOpen(campaign, owner) || questVis(node) === "hidden")) return "hidden" as const;
      return questVisibility(node, visibilitySnapshot, campaign.chapters.find(entry => entry.id === link.chapterId)?.pages.find(entry => entry.id === link.pageId));
    };
    const nodes = new Map<string, PageNode>(pageNodes(campaign, state.chapterId, state.pageId).map(node => [node.id, node]));
    // Use the very same visibility snapshot as the graph. A question mark is
    // visible, and a page without any quests may contain instructions or art.
    let pages = chapter.pages;
    if (!editing && !bountyOpen && !chapterLocked && chapter.pages.some(p => p.skipWhenEmpty)) {
      const populated = new Set<string>();
      const visible = new Set<string>();
      for (const { id } of chapter.pages) for (const node of pageNodes(campaign, chapter.id, id)) {
        populated.add(id);
        if (!visible.has(id) && nodeVis(node) !== "hidden") visible.add(id);
      }
      pages = chapter.pages.filter(p => !p.skipWhenEmpty || !populated.has(p.id) || visible.has(p.id));
      if (!pages.length) pages = [chapter.pages[0]];
      skipped = chapter.pages.filter(p => !pages.includes(p)).map(p => p.id).join(",");
      if (!pages.some(p => p.id === state.pageId)) pageFallback = pages[0].id;
    }
    const pageIndex = pages.findIndex(p => p.id === state.pageId);
    const adjacent = (kind: string) => pages[pageIndex + (kind === "prev" ? -1 : 1)];
    const available = campaign.quests.filter(q => q.chapterId === state.chapterId && q.pageId === state.pageId &&
      questVis(q) === "visible" && status(q) === CLAIMABLE);
    const simulate = (targets: Quest[], result: QuestState) => {
      if (editing || bountyOpen || !targets.length) return;
      setOverrides(current => {
        const next = { ...current };
        for (const quest of targets) next[campaign.id + "/" + quest.id] = result;
        return next;
      });
    };
    // Sidebar rows, as chestSlots.js assigns them: hidden chapters and folded groups take no row.
    const shownChapter = (id?: string) => {
      const entry = campaign.chapters.find(chapter => chapter.id === id);
      return Boolean(entry && (chapterOpen(campaign, entry) || !entry.hiddenUntilUnlocked));
    };
    const groupFolded = (action: { id?: string; collapsed?: boolean }) => folded[`${campaign.id}/${action.id}`] ?? action.collapsed === true;
    const sidebarRow = new Map<number, string>();
    let nextRow = 0;
    for (let index = 0; index < page.actions.length; index++) {
      const action = page.actions[index];
      if (action.kind === "group") {
        const members: number[] = [];
        for (let next = index + 1; page.actions[next]?.kind === "chapter" && page.actions[next].group === action.id; next++) members.push(next);
        const visible = members.filter(member => shownChapter(page.actions[member].id));
        if (visible.length) {
          sidebarRow.set(index, sidebarRowTag(nextRow++));
          if (!groupFolded(action)) for (const member of visible) sidebarRow.set(member, sidebarRowTag(nextRow++));
        }
        index += members.length;
      } else if (action.kind === "chapter" && shownChapter(action.id)) sidebarRow.set(index, sidebarRowTag(nextRow++));
    }
    const allPages = chapter.pages;
    const slots: Slot[] = page.actions.map((action, index) => {
      if (action.kind === "prev" || action.kind === "next") {
        const target = adjacent(action.kind);
        return { index, label: text("tzgq.ui." + action.kind), data: target ? `|page:${allPages.indexOf(target)}|` : "|batch_disabled|" };
      }
      const chapter = campaign.chapters.find(({ id }) => id === action.id);
      if (action.kind === "group") {
        const row = sidebarRow.get(index);
        return { index, label: text(campaign.chapterGroups?.find(group => group.id === action.id)?.titleKey ?? ""),
          data: row ? row + (groupFolded(action) ? "|group_closed|" : "|group_open|") : "|group_hidden|" };
      }
      const quest = action.id ? quests.get(action.id) : undefined;
      if (action.kind === "quest" && quest) {
        const vis = nodeVis(nodes.get(quest.id) ?? quest);
        if (vis === "hidden") return { index, questId: quest.id, label: "", data: "n|textures/tzgq/start_concealed_hidden" };
        if (vis === "secret") return { index, questId: quest.id, label: text("tzgq.ui.secret_quest"),
          data: `n|textures/tzgq/start_concealed_secret_${page.placed[index].shape}` };
        const rawSim = overrides[`${campaign.id}/${quest.id}`] ?? state.preview;
        const waiting = rawSim === "hourglass";
        const simState = waiting ? LOCKED : status(quest);
        const adornment = waiting ? "hourglass" : quest.repeatable && simState === COMPLETE && rawSim === "cooldown" ? "cooldown" : undefined;
        return { index, questId: quest.id, label: text(quest.titleKey), icon: quest.icon,
          data: nodeStatusSlot(page.placed[index].shape ?? "normal", simState, adornment) };
      }
      if (action.kind === "chapter" && chapter) {
        const claimable = campaign.quests.some(quest => quest.chapterId === chapter.id &&
          !quest.optional && questVis(quest) === "visible" && status(quest) === "claimable");
        const required = campaign.quests.filter(quest => quest.chapterId === chapter.id && !quest.optional && !closedIn(campaign).quests.has(quest.id));
        const progress = required.length ? `${required.filter(quest => completed(campaign, quest.id)).length}/${required.length}` : "|chapter_empty|";
        const row = sidebarRow.get(index);
        const current = chapter.id === state.chapterId ? "|cur|" : "";
        return { index, label: text(chapter.titleKey), icon: chapter.icon,
          data: !row ? (shownChapter(chapter.id) ? "|chapter_collapsed|" : "|chapter_hidden|")
            : row + current + (chapterOpen(campaign, chapter) ? (claimable ? "|chapter_claimable|" : "") +
              (required.length && required.every(quest => completed(campaign, quest.id)) ? "|chapter_done|" : "") + progress : "|chapter_locked|") };

      }
      if (action.kind === "claim_all") {
        // Keep the confirmation demo accessible when no reward is being simulated.
        if (available.length && available.every(q => q.excludeFromClaimAll)) {
          return { index, label: text("tzgq.ui.claim_all_short"), data: "|batch_disabled|" };
        }
      }
      return { index, label: text(`tzgq.ui.${action.kind}`) };
    });
    for (const [index, edge] of page.edges.entries()) {
      const from = nodes.get(edge.from);
      const to = nodes.get(edge.to);
      if (!from || !to) continue;
      const texture = nodeVis(from) === "hidden" || nodeVis(to) === "hidden"
        ? "textures/tzgq/edge_hidden"
        : `textures/tzgq/${edge.texture}_${dependencyState(status(from), status(edge.decorative ? from : to))}`;
      slots.push({ index: page.actions.length + index, label: "", texture });
    }
    const detailPage = activeDetail && artifact?.built.pages.find(entry => entry.campaignId === campaign.id &&
      entry.chapterId === activeDetail.chapterId && entry.pageId === activeDetail.pageId);
    const detailEntry = bountyDetail ? { id: bountyDetailId(bountyDetail.offer.id), quest: bountyQuest(bountyDetail.offer) } :
      activeDetail && nodeVis(nodes.get(activeDetail.id) ?? activeDetail) === "visible" && detailPage && [activeDetail.id, ...formerIds(activeDetail.id)].flatMap(id => detailPage.details?.find(({ quest }) => quest.id === id) ?? [])[0] || undefined;
    const shownQuests = page.details ? [...nodes.values()].filter(node => nodeVis(node) === "visible") : [];
    const firstQuest = shownQuests[0]?.id;
    const selectedQuest = state.selection?.kind === "quest" ? state.selection.id : firstQuest;
    const claimLabel = !editing && !bountyDetail && detailEntry && status(detailEntry.quest) === CLAIMABLE;
    const activeModal = liveShell ? undefined : artifact?.built.modals.find(entry => entry.tag === (modal ?? (!bountyOpen && chapterLocked ? modalTag("no_chapter") : null)));
    const modalStart = artifact?.built.modalStart ?? Infinity;
    const controls = activeModal ? modalButtons(activeModal) : [];
    const pinned = (pins.get(campaign.id) ?? []).map(id => quests.get(id)).filter((quest): quest is Quest => {
      if (!quest || questVis(quest) !== "visible") return false;
      const visual = status(quest);
      return visual === ACTIVE || visual === CLAIMABLE;
    });
    const togglePin = (quest: Quest) => {
      const ids = pinned.map(q => q.id);
      const remove = ids.includes(quest.id);
      if (!remove && ids.length >= 3) { setPinLimit(true); return; }
      setPins(current => new Map(current).set(campaign.id, remove ? ids.filter(id => id !== quest.id) : [...ids, quest.id]));
    };
    const rewardKey = (q: Quest, index: number) => JSON.stringify([paperBoard ? "board:" + board?.id + ":" + bountyDetail?.instance : campaign.id, q.id, q.rewards[index].id]);
    const claimed = (q: Quest, index: number) => journalClaims.has(rewardKey(q, index));
    const claimSlot = (q: Quest, index: number) => {
      if (status(q) !== CLAIMABLE || claimed(q, index)) return;
      setJournalClaims(previous => new Set(previous).add(rewardKey(q, index)));
      if (q.rewards.every((_, i) => i === index || claimed(q, i))) simulate([q], COMPLETE);
    };
    const checkOrClaim = (quest: Quest) => {
      const visual = status(quest);
      if (visual === ACTIVE) simulate([quest], quest.autoClaim ? COMPLETE : CLAIMABLE);
      if (visual === CLAIMABLE) simulate([quest], COMPLETE);
    };
    const showPins = !editing && activeModal && activeModal.tag.startsWith("|modal:list:") && pinned.length > 0;
    const modalMarker = showPins
      ? activeModal.tag.replace("|modal:list:", "|modal:pinlist:") + `|pinned:${campaign.id}|`
      : activeModal?.tag ?? "";
    let rootData = (bountyOpen ? bountyPage(boardIndex) : chapterLocked ? "" : "page:" + page.layoutId + campaignTag(campaign.id)) +
      (!paperBoard && bountyDetail ? `|detail:${bountyDetailId(bountyDetail.offer.id)}|bounty_panel|` : detailEntry ? detailMarker(detailEntry.id) : "") +
      modalMarker + (detailEntry || activeModal ? OVERLAY_MARKER : "");
    const d = page.detailStart ?? 0;
    const addData = (index: number, data: string, label = "", questId?: string) => {
      slots[index - 1] = { index: index - 1, data, label, questId };
    };
    if (paperBoard && board) {
      slots.length = 0;
      const m = bountyMetadataStart(d, page.detailSlots);
      let cells = "";
      const value = (i: number, n: number | string) => {
        cells += "|w" + i + ":" + Math.min(11, Math.ceil(textWidth(String(n)) / 6)) + "|";
        addData(m + i, "§r" + n);
      };
      const unlocks = (board.reputation?.unlocks ?? []).flatMap(u => Array<number>(u.slots ?? 0).fill(u.at)).sort((a, b) => a - b);
      addData(1, boardActive ? "" : "|selected|");
      addData(2, boardActive ? "|selected|" : "");
      boardRarities(board).forEach((r, i) => addData(4 + i, r === boardRarity ? "|selected|" : "|ribbon|", text("tzgq.ui.bounty_rarity_" + r)));
      addData(12, "|enabled|");
      addData(13, "", text("tzgq.ui.close"));
      addData(16, "", text(board.titleKey));
      addData(17, "", text("tzgq.ui.journal_board_info"));
      let special = "";
      const rows: number[] = [];
      for (let i = 0; i < Math.min(8, boardSlots(board)); i++) {
        const entry = bounty.slots[i];
        const item = entry && "offer" in entry ? entry : undefined;
        if (boardActive && (!item || item.status === "offered")) continue;
        if (boardRarity && (!item || (item.offer.rarity ?? "common") !== boardRarity)) continue;
        const locked = i >= bounty.capacity;
        const icon = !item ? locked ? "locked" : "waiting" : item.instance === bounty.lock ? "pinned" :
          item.status === "ready" ? "claimable" : item.status === "failed" ? "failed" : "active";
        if (!item && boardSpecial === i) {
          special = "|special||" + icon + "|";
          value(13, locked ? unlocks[i - board.slots] : formatCooldown((entry && "readyAt" in entry ? entry.readyAt : bounty.nextRefresh) - bounty.now));
        }
        const name = text(item?.offer.titleKey ?? (locked ? "tzgq.ui.journal_locked" : "tzgq.ui.bounty_waiting"));
        const label = journalLines(name, JOURNAL_WRAP.quest);
        const n = label.split("\n").length;
        const selected = i === (bountyDetail ? bountyIndex : boardSpecial);
        addData(18 + i, "", name);
        addData(m + i, "|show||" + icon + "||n" + n + "|" + (selected ? "|selected|" : ""), label);
        rows.push(i);
      }
      rows.forEach((i, k) => {
        const row = slots[m + i - 1];
        row.data += k === rows.length - 1 ? "|last|" : "|cont|" + (row.label.includes("\n") ? "|l2c|" : "") + (row.label.split("\n").length === 3 ? "|l3c|" : "");
      });
      if (!bountyDetail) rootData += special || "|info|";
      rootData += "|scope:" + (boardRarity ?? "all") + "|";
      value(8, bounty.reputation);
      value(9, bounty.completed);
      value(10, bounty.active + "/" + board.maxActive);
      value(11, formatCooldown(bounty.nextRefresh - bounty.now));
      if (bounty.price !== undefined) {
        const cost = board.reroll!.cost;
        value(12, cost.type === "item" ? bounty.price + "x" : cost.type === "xp" && cost.unit === "levels" ? "Lv." + bounty.price : bounty.price);
        const waiting = special.includes("|waiting|") ? boardSpecial : undefined;
        const ready = bounty.canRefreshSlot(waiting);
        addData(m + 14, (ready ? "|refreshable|" : "|disabled|") + (bounty.price ? "|paid|" : "|free|"));
        if (ready && (waiting !== undefined || !special)) {
          addData(26, "|enabled|", text(waiting === undefined ? "tzgq.ui.journal_refresh" : "tzgq.ui.journal_refresh_now"));
        }
      }
      addData(m + 15, cells);
    } else if (boardEditing && openBoard) {
      slots.length = 0;
      addData(17, "0");
      addData(18, signTime(openBoard.refreshMinutes * 60000).replace(/ 0s$/, ""));
      addData(20, "", text("tzgq.ui.switch_campaign"));
      addData(29, "", text("tzgq.ui.close"));
      const cost = openBoard.reroll?.cost;
      const price = cost && `|price:${cost.type === "item" ? cost.count : cost.amount}|`;
      const cards = cardBoard(skinId), signs = signBoard(skinId) || cards;
      if (price) addData(19, "|enabled|" + (signs ? price : ""));
      if (cards) addData(30, "0/" + openBoard.maxActive);
      else if (signs) addData(30, "", text("tzgq.ui.back"));
      else if (price) addData(30, price);
    } else if (bountyOpen && board) {
      slots.length = 0;
      const metadata = bountyMetadataStart(d, page.detailSlots);
      const cards = cardBoard(skinId), signs = signBoard(skinId) || cards;
      for (let index = 0; index < Math.min(BOUNTY_SLOT_LIMIT, boardSlots(board)); index++) {
        const entry = bounty.slots[index];
        const locked = index >= bounty.capacity;
        if (entry && "offer" in entry && (!locked || entry.status !== "offered")) {
          const { offer, status, deadline } = entry;
          const wood = bountyWood(offer);
          const urgency = status === "failed" ? "none" : bountyUrgency(offer);
          const sign = signs && signStatus(entry, bounty.now);
          addData(1 + index, sign ? `|bty:${status}||urg:${urgency}||ink:${signInk(wood)}|${cards ? `|rar:${offer.rarity ?? "common"}|` : ""}${signMarks(sign)}`
            : `|bty:${status}||wood:${wood}||urg:${urgency}|`, text(offer.titleKey));
          addData(9 + index, artifact?.bountyIcons.get(offer.id) ?? "");
          addData(21 + index, `textures/tzgq/bounty/hanging_sign_${wood}_no_chains`);
          addData(metadata + BOUNTY_SLOT_LIMIT + index, `|offer:${offer.id}|`);
          if (sign) { if (sign.text) addData(metadata + index, sign.text); }
          else if (status === "active" && deadline !== undefined) addData(metadata + index, formatCooldown(deadline - bounty.now));
        } else {
          addData(1 + index, locked ? "|barrier||rep_locked|" : "|barrier||slot_empty|");
          if (signs) addData(21 + index, "textures/tzgq/bounty/hanging_sign_oak_no_chains");
          if (!locked) addData(metadata + index, formatCooldown((entry && "readyAt" in entry ? entry.readyAt : bounty.nextRefresh) - bounty.now));
        }
      }
      addData(17, String(bounty.reputation));
      addData(18, (signs ? signTime : formatCooldown)(bounty.nextRefresh - bounty.now));
      addData(20, "", text("tzgq.ui.switch_campaign"));
      addData(29, "", text("tzgq.ui.close"));
      if (bounty.price !== undefined) {
        const price = `|${bounty.affordable ? "price" : "need"}:${bounty.price}|`;
        addData(19, (bounty.canRefresh ? "|enabled|" : "|disabled|") + (signs ? price : ""));
        if (!signs) addData(30, price);
      }
      if (cards) addData(30, bounty.active + "/" + board.maxActive);
      else if (signs) addData(30, "", text("tzgq.ui.back"));
    }
    const isNavModalTag = (tag?: string) => Boolean(tag && (tag.startsWith("|modal:deps:") || tag.startsWith("|modal:next:")));
    for (const entry of controls) {
      const target = entry.action.kind === "modal_campaign" ? config.campaigns.find(row => row.id === entry.action.id) : undefined;
      const quest = entry.action.kind === "modal_quest" && entry.action.id ? quests.get(entry.action.id) : undefined;
      const questVisState = quest ? questVis(quest) : undefined;
      const data = quest
        ? (questVisState === "hidden" || (isNavModalTag(activeModal?.tag) && questVisState !== "visible") ? "n|hidden|"
          : questVisState === "secret" ? "n|secret|" : modalStatusSlot(status(quest), isNavModalTag(activeModal?.tag)))
        : entry.action.kind === "modal_bounty" ? (!bountyAvailable(unlockOf(entry.action.id)) && state.display !== "graph" ? "|unavailable|" : bountyOpen && entry.action.id === openBoard?.id ? "|selected|" : "")
        : !bountyOpen && target?.id === campaign.id ? "|selected|" : target?.progressMode === "team" ? "|unavailable|" : "";
      addData(modalStart + entry.offset, data, text(entry.label), quest?.id);
    }
    if (showPins) {
      for (let i = 0; i < 3; i++) {
        const quest = pinned[i];
        const slot = modalStart + PIN_START + i;
        if (!quest) addData(slot, "|hidden|");
        else {
          const ready = status(quest) === CLAIMABLE;
          const entry = ready ? quest.conditions.at(-1) : quest.conditions[0];
          const progress = entry ? conditionProgressText(entry, ready) : "";
          addData(slot, `|pin:${quest.id}|${progress}`, text(quest.titleKey), quest.id);
        }
      }
    }
    const detailNav = (quest: Quest) => {
      const prev = quest.deps.map(id => quests.get(id)).filter((q): q is Quest => Boolean(q && questVis(q) === "visible"));
      const next = campaign.quests.filter(q => q.deps.includes(quest.id) && questVis(q) === "visible");
      return { prev, next };
    };
    /** Mirrors relatedRows in ui/chest.js. */
    const relatedOf = (quest: Quest) => {
      const setup = relatedSetup(campaign, quest, lang);
      return setup ? relatedRows(campaign, quest, setup, {
        visibility: target => {
          const home = campaign.chapters.find(entry => entry.id === target.chapterId);
          return !editing && home?.hiddenUntilUnlocked && !chapterOpen(campaign, home) ? "hidden" : questVis(target);
        },
        state: status, complete: id => completed(campaign, id),
      }) : [];
    };
    const relatedShown = detailEntry && !bountyDetail ? relatedOf(detailEntry.quest) : [];
    if (detailEntry?.quest.related && page.detailSlots) {
      const idle = !confirmBatch && !lotteryPreview && choicePreview === null;
      relatedSlotTexts(relatedShown, campaign.id, idle, hasPictures(detailEntry.quest)).forEach((data, index) => addData(relatedStart(d, page.detailSlots!) + index, data));
    }
    if (detailEntry) {
      const { quest } = detailEntry;
      const { blockSlot } = page;
      if (blockSlot !== undefined) shownBlocks(quest).forEach((id, index) => addData(d + blockSlot + index, id));
      const visual = bountyDetail ? bountyDetail.status === "ready" ? CLAIMABLE : bountyDetail.status === "active" ? ACTIVE : LOCKED : status(quest);
      const rawSim = overrides[`${campaign.id}/${quest.id}`] ?? state.preview;
      const inCooldown = Boolean(quest.repeatable) && rawSim === "cooldown";
      const activeChoice = choicePreview !== null && quest.rewards[choicePreview]?.type === "choice"
        ? quest.rewards[choicePreview] : undefined;
      const activeLottery = lotteryPreview && quest.rewards[lotteryPreview.reward];
      if (lotteryPreview && activeLottery?.type === "random") {
        const canSpin = visual === "claimable" && !lotteryPreview.claimed && (!journal || !claimed(quest, lotteryPreview.reward));
        addData(d + 4, lotteryTag(lotteryPreview.reward, lotteryPreview.position, lotteryPreview.sub, lotteryPreview.phase,
          { canSpin, rarity: activeLottery.pool[lotteryPreview.position]?.reward.rarity }));
        const art = artifact?.lotteryArt[`${bountyDetail ? BOUNTY_CAMPAIGN : campaign.id}/${quest.id}/${activeLottery.id}`] ?? [];
        if (lotteryPreview.phase !== "idle" && art.length) for (let k = -2; k <= 3; k++) {
          addData(d + 19 + k, art[((lotteryPreview.position + k) % art.length + art.length) % art.length]);
        }
        if (lotteryPreview.phase === "idle") {
          if (canSpin) addData(d + 29, "|enabled|", text("tzgq.ui.lottery_spin"));
          addData(d + 30, "|enabled|", text("tzgq.ui.back"));
        } else if (lotteryPreview.phase === "spin") addData(d + 23, "|enabled|", text("tzgq.ui.lottery_skip"));
        else addData(d + 24, "|enabled|", text("tzgq.ui.lottery_ok"));
      } else if (activeChoice && choicePreview !== null) {
        addData(d + 4, `|choice:${choicePreview}|`);
        quest.conditions.forEach((entry, i) => {
          const complete = visual === "claimable" || visual === "complete";
          addData(d + entrySlot("condition", i), complete ? "|done|" : "|incomplete|");
          addData(d + entrySlot("progress", i), conditionProgressText(entry, complete));
        });
        quest.rewards.forEach((_, i) => {
          addData(d + entrySlot("reward", i), visual === "complete" ? "|claimed|" : visual === "locked" ? "|locked|" :
            visual === "claimable" ? "|available|" : "|reward|");
        });
        activeChoice.options.forEach((_, k) => {
          addData(d + 23 + k, "|enabled|", text("tzgq.ui.detail_click_choose"));
        });
        addData(d + 30, "|enabled|", text("tzgq.ui.back"));
      } else {
        const { prev, next } = detailNav(quest);
        const navTags = `${prev.length ? "|nav_prev|" : "|no_prev|"}${next.length ? "|nav_next|" : "|no_next|"}`;
        addData(d, "|enabled|", text("tzgq.ui.back"));
        if (demoFrame) slots[d - 1].tour = "detail-close";
        if (bountyDetail) {
          const state = bountyRemaining > 0 ? "time" : bountyDetail.status;
          const action = { offered: "accept", active: "abandon", ready: "claim", failed: "cancel_failed" }[bountyDetail.status];
          const limit = !editedDetail && bountyDetail.status === "offered" && (!bounty.canAccept || bountyIndex >= bounty.capacity);
          addData(d + 4, `|${visual}||bty_status_${state}|${bountyAbandon ? "|confirm||abandon|" : limit ? "|bty_limit|" : ""}`);
          if (paperBoard && !bountyAbandon) {
            const stamp = { offered: "locked", active: "active", ready: "claimable", failed: "complete" }[bountyDetail.status];
            slots[d + 3].data += "|stamp_" + stamp + "||button_" + (limit ? "limit" : action) + "|";
            if (bountyDetail.status === "offered") {
              const key = bounty.lock === bountyDetail.instance ? "unlock" : "lock";
              slots[d + 3].data += "|" + key + "|";
              addData(d + 38, "|enabled|", text("tzgq.ui.journal_" + key));
            }
            addData(d + 37, (bountyDetail.status === "ready" ? quest.conditions.length : 0) + "/" + quest.conditions.length);
          }
          if (bountyRemaining > 0) addData(d + 2, formatCooldown(bountyRemaining));
          if (bountyAbandon) {
            addData(d + 29, "|enabled|");
            addData(d + 30, "|enabled|");
          } else if (!limit) addData(d + 1, `|bty_${action}|enabled|`);
        } else if (inCooldown && quest.repeatable) {
          addData(d + 4, `|cooldown|${navTags}`);
          addData(d + 2, formatCooldown(quest.repeatable.cooldownSec * 1000));
        } else {
          addData(d + 4, `|${visual}|${navTags}${routeState(quest) ? `|${routeState(quest)}|` : ""}`);
        }
        if (confirmBatch && !bountyDetail) {
          addData(d + 4, "|confirm|claim_all_quest|");
          addData(d + 29, "|enabled|", text("tzgq.ui.confirm"));
          addData(d + 30, "|enabled|", text("tzgq.ui.back"));
        } else if (!bountyDetail) {
          if (!editing && (visual === ACTIVE || visual === CLAIMABLE)) {
            const pin = pinned.some(q => q.id === quest.id) ? "unpin" : pinned.length >= 3 ? "pin_limit" : "pin";
            addData(d + DETAIL_PIN_SLOT, `|${pin}|`, text(`tzgq.ui.${pin}`));
          }
          const kind = visual === "claimable" && quest.rewards.filter(r => r.type !== "choice").length >= 2
            ? "claim_all_quest" : "inspect";
          addData(d + 1, `|enabled|${kind}|`, text(`tzgq.ui.${kind}`));
          if (demoFrame) slots[d].tour = "detail-check";
        }
        if (prev.length) addData(d + DETAIL_PREV_SLOT, "|enabled|", text("tzgq.ui.nav_view_prev"));
        if (next.length) addData(d + DETAIL_NEXT_SLOT, "|enabled|", text("tzgq.ui.nav_view_next"));
        quest.conditions.forEach((entry, i) => {
          const complete = visual === "claimable" || visual === "complete";
          const ready = visual === "active" && entry.type === "checkmark";
          addData(d + entrySlot("condition", i), complete ? "|done|" : ready ? "|ready|" : "|incomplete|");
          addData(d + entrySlot("progress", i), conditionProgressText(entry, complete));
          if (paperBoard) {
            const slot = slots[d + entrySlot("condition", i) - 1];
            slot.data = journalBarCode(complete ? 60 : 0) + slot.data + (complete ? "|show_done|" : "|show_count||show_bar||show_qty|" + (ready ? "|show_action|" : ""));
          }
          if (ready) {
            addData(d + entrySlot("submit", i), "|enabled|", text("tzgq.ui.submit"));
          }
        });
        quest.rewards.forEach((reward, i) => {
          addData(d + entrySlot("reward", i), visual === "complete" ? "|claimed|" : visual === "locked" ? "|locked|" :
            visual === "claimable" ? "|available|" : "|reward|");
          if (paperBoard) slots[d + entrySlot("reward", i) - 1].data += claimed(quest, i) ? "|show_claimed|" : visual === "claimable" ? "|show_claimable|" : "|show_qty|";
          if (paperBoard && claimed(quest, i)) return;
          if (lotteryAnimated(reward)) addData(d + entrySlot("claim", i), "|enabled|", text("tzgq.ui.detail_click_lottery"));
          else if (visual === "claimable") {
            addData(d + entrySlot("claim", i), "|enabled|", text(reward.type === "choice" ? "tzgq.ui.detail_click_choose" : "tzgq.ui.claim"));
          }
        });
      }
    }
    if (editedDetail && detailEntry && openBoard) {
      detailEditor = <DetailEditor key={editedDetail.id} phone={!!phone} quest={bountyQuest(editedDetail)} coveredByModal={Boolean(activeModal)}
        target={{ ...bountyActions(editedDetail),
          settings: offerFields(openBoard, editedDetail, bountyActions(editedDetail).change).map(field => <Fragment key={field.id}>{field.editor}</Fragment>) }}
        onClose={() => setDetail(null)} />;
    }
    if (!journal && editing && detailEntry && activeDetail) {
      detailEditor = <DetailEditor key={questKey(activeDetail.id)} phone={!!phone} quest={activeDetail} coveredByModal={Boolean(activeModal)} onClose={() => {
        if (activeModal) {
          setModal(modalReturn);
          setModalReturn(null);
        } else {
          setDetail(null);
        }
      }} />;
    }
    const firstChoiceIndex = detailEntry?.quest.rewards.findIndex(reward => reward.type === "choice") ?? -1;
    detailToggle = bountyOpen ? <>
      <button type="button" disabled={!bountyDetail || bountyDetail.status !== "active"} onClick={() => bounty.act(bountyIndex, "ready")}>{uiText("ui.markAsReady")}</button>
      {bounty.price !== undefined && <label>{uiText("ui.previewRefreshBalance")}<input type="number" min={0} step={1}
        key={bounty.balance ?? "unlimited"} defaultValue={bounty.balance} placeholder={uiText("ui.enoughToRefresh")}
        onBlur={event => {
          const input = event.currentTarget;
          if (!input.value && input.validity.valid) bounty.setBalance(undefined);
          else if (input.validity.valid && Number.isSafeInteger(input.valueAsNumber)) bounty.setBalance(input.valueAsNumber);
          else input.value = String(bounty.balance ?? "");
        }} /></label>}
      {bounty.timings && ([
        ["refresh", "ui.previewRefreshGameMinutes"], ["failed", "ui.previewFailedBountyRefillGameMinutes"], ["abandon", "ui.previewAbandonedBountyRefillGameMinutes"],
      ] as const).map(([key, label]) => {
        const minutes = bounty.timings![key];
        return <label key={key}>{uiText(label)}<input type="number" min={0} max={1440} step="any" key={minutes} defaultValue={minutes}
          onBlur={event => {
            const input = event.currentTarget;
            const value = input.valueAsNumber;
            if (!input.validity.valid || !Number.isFinite(value) || (key === "refresh" && value === 0)) input.value = String(minutes);
            else if (value !== minutes) bounty.setTimer(key, value);
          }} /></label>;
      })}
    </> : !editing && <>
      <button type="button" aria-pressed={!!detailEntry} disabled={!firstQuest || chapterLocked} onClick={() =>
        setDetail(detailEntry ? null : shownQuests.find(quest => quest.id === selectedQuest)?.id ?? firstQuest ?? null)}>{uiText("ui.questDetails")}</button>
      {detailEntry && firstChoiceIndex >= 0 && <button type="button" aria-pressed={choicePreview !== null}
        onClick={() => setChoicePreview(current => current === null ? firstChoiceIndex : null)}>{uiText("ui.previewChoicePanel")}</button>}
    </>;
    const navigatePreviewQuest = (targetQuest: PageNode) => {
      // Stay on the page when it links to the quest, or go to the page whose row was picked.
      const linked = targetQuest.link ? targetQuest : nodes.get(targetQuest.id);
      if (linked?.link) {
        const target = campaign.chapters.find(entry => entry.id === linked.link!.chapterId);
        if (target && chapterOpen(campaign, target) && nodeVis(linked) === "visible") {
          followQuest(linked);
          setDetail(linked.id);
          return;
        }
      }
      const targetChapter = campaign.chapters.find(entry => entry.id === targetQuest.chapterId);
      if (!targetChapter || !chapterOpen(campaign, targetChapter) || questVis(targetQuest) !== "visible") return;
      if (targetQuest.chapterId !== state.chapterId || targetQuest.pageId !== state.pageId) {
        state.openPage(campaign.id, targetQuest.chapterId, targetQuest.pageId);
      }
      if (editing) state.select({ kind: "quest", id: targetQuest.id });
      setDetail(targetQuest.id);
    };
    /** Player view: the page and selection follow the quest opened in the book. */
    const followQuest = (target: PageNode) => {
      const { chapterId, pageId } = placeOf(target);
      if (chapterId !== state.chapterId || pageId !== state.pageId) state.openPage(campaign.id, chapterId, pageId);
      state.select({ kind: "quest", id: target.id });
    };
    // Closing the flowchart returns to the book, as in game: the selected quest, else the first one on this page.
    const openSeriesBook = (target: typeof campaign, chapterId: string) => {
      const first = target.quests.find(quest => quest.chapterId === chapterId) ?? target.quests[0];
      state.openPage(target.id, first?.chapterId ?? chapterId, first?.pageId ?? target.chapters.find(entry => entry.id === chapterId)!.pages[0].id);
      if (first) state.select({ kind: "quest", id: first.id });
      setDetail(first?.id ?? null);
    };
    const openBook = () => {
      const selected = state.selection?.kind === "quest" ? state.selection.id : undefined;
      const target = campaign.quests.find(quest => quest.id === selected) ??
        [...nodes.values()][0] ?? campaign.quests[0];
      if (!target) return state.setDisplay("package");
      if (!nodes.has(target.id)) {
        state.openPage(campaign.id, target.chapterId, target.pageId);
      }
      state.select({ kind: "quest", id: target.id });
      setDetail(target.id);
    };
    // Keep choice and lottery picks separate across instances of the same bounty.
    const deliver = (picked?: number) => {
      if (paperBoard && bountyDetail?.status === "ready") {
        const quest = bountyQuest(bountyDetail.offer);
        if (picked !== undefined) setJournalClaims(previous => new Set(previous).add(rewardKey(quest, picked)));
        const next = quest.rewards.findIndex((r, i) => i !== picked && !claimed(quest, i) && (r.type === "choice" || lotteryAnimated(r)));
        if (next >= 0) {
          if (picked !== undefined) return;
          const reward = quest.rewards[next];
          if (reward.type === "choice") setChoicePreview(next);
          else if (reward.type === "random") setLotteryPreview({ reward: next, size: reward.pool.length, position: 0, sub: 0, phase: "idle", pick: 0, started: 0, claimed: false });
          return;
        }
      }
      bounty.act(bountyIndex, "remove");
      setDetail(null);
    };
    const act = (slot: Slot) => {
      if (activeModal) {
        if (showPins && slot.index + 1 >= modalStart + PIN_START) {
          const target = pinned[slot.index + 1 - modalStart - PIN_START];
          if (target) {
            setModal(null);
            setDetailReturn(activeModal.tag);
            navigatePreviewQuest(target);
          }
          return;
        }
        const action = controls.find(entry => entry.offset === slot.index + 1 - modalStart)?.action;
        if (action?.kind === "modal_close") { setModal(modalReturn); setModalReturn(null); }
        if (action?.kind === "modal_quest" && action.id) {
          const targetQuest = quests.get(action.id);
          if (!targetQuest || questVis(targetQuest) !== "visible") return;
          if (isNavModalTag(activeModal.tag)) {
            setModal(null);
            navigatePreviewQuest(targetQuest);
          } else {
            setDetailReturn(activeModal.tag);
            setModal(null);
            setDetail(action.id);
          }
        }
        if (action?.kind === "modal_claim_all") {
          simulate(available.filter(q => !q.excludeFromClaimAll), COMPLETE);
          setModal(null);
        }
        if (action?.kind === "modal_page") setModal(action.id ?? null);
        if (action?.kind === "modal_bounty" && (bountyAvailable(unlockOf(action.id)) || state.display === "graph")) {
          setModal(null);
          selectBounty(undefined, action.id);
          onBounty(true);
        }
        if (action?.kind === "modal_campaign") {
          const target = config.campaigns.find(entry => entry.id === action.id);
          if (target?.progressMode === "team" && target.id !== campaign.id) {
            setModalReturn(activeModal.tag);
            setModal(modalTag("no_team"));
          } else if (target) {
            const first = [...target.chapters].sort((a, b) => a.order - b.order).find(entry => chapterOpen(target, entry));
            if (!first) { setModalReturn(activeModal.tag); setModal(modalTag("no_chapter")); return; }
            if (journal) setJournalVisit(n => n + 1);
            // The journal's edit view stays in the book; its flowchart is one click away.
            if (skinId === "journal" && state.display === "graph") openSeriesBook(target, first.id);
            else {
              state.openPage(target.id, first.id, first.pages[0].id);
              setDetail(null);
            }
            onBounty(false);
            setModal(null);
          }
        }
        return;
      }
      // While a board is edited its buttons only show where they are; × goes back to the quests.
      if (boardEditing && !detailEntry) {
        if (slot.index === 28) onBounty(false);
        return;
      }
      if (paperBoard && board && slot.index + 1 < d) {
        if (bountyAbandon || lotteryPreview || choicePreview !== null) return;
        const index = slot.index + 1;
        if (index === 16) { setModal(modalTag("campaign")); return; }
        if (index === 13) { onBounty(false); return; }
        setDetail(null);
        setBoardSpecial(undefined);
        if (index === 1 || index === 2) setBoardActive(index === 2);
        if (index >= 4 && index <= 8) {
          const rarity = boardRarities(board)[index - 4];
          setBoardRarity(boardRarity === rarity ? undefined : rarity);
        }
        if (index === 26 && bounty.canRefreshSlot(boardSpecial)) {
          bounty.refresh(boardSpecial);
          // Like the game, show the bounty that replaced the empty slot.
          if (boardSpecial !== undefined) setDetail(String(bounty.nextInstance));
        }
        if (index >= 18 && index <= 25) {
          const entry = bounty.slots[index - 18];
          if (entry && "offer" in entry) setDetail(String(entry.instance));
          else setBoardSpecial(index - 18);
        }
        return;
      }
      if (detailEntry) {
        const offset = slot.index + 1 - d;
        if (lotteryPreview) {
          const reward = detailEntry.quest.rewards[lotteryPreview.reward];
          if (paperBoard && offset === 24 && lotteryPreview.phase === "done") deliver(lotteryPreview.reward);
          if (offset === 30 && lotteryPreview.phase === "idle" || offset === 24 && lotteryPreview.phase === "done") setLotteryPreview(null);
          else if (offset === 23 && lotteryPreview.phase === "spin") setLotteryPreview({ ...lotteryPreview, phase: "done", position: lotteryPreview.pick, sub: 0 });
          else if (offset === 29 && lotteryPreview.phase === "idle" && reward?.type === "random") {
            if (journal) claimSlot(detailEntry.quest, lotteryPreview.reward);
            // Keep the weighted result in the preview session only.
            const total = reward.pool.reduce((sum, entry) => sum + entry.weight, 0);
            let roll = Math.random() * total;
            const pick = Math.max(0, reward.pool.findIndex(entry => (roll -= entry.weight) < 0));
            setLotteryPreview({ ...lotteryPreview, phase: "spin", pick, claimed: true, position: 0, sub: 0, started: performance.now() });
          }
          return;
        }
        if (choicePreview !== null) {
          const choice = detailEntry.quest.rewards[choicePreview];
          const pick = choice?.type === "choice" && choice.options[offset - 23];
          if (pick && paperBoard) deliver(choicePreview);
          if (pick && journal) claimSlot(detailEntry.quest, choicePreview);
          if (offset === 30 || pick) setChoicePreview(null);
          return;
        }
        if (bountyDetail) {
          if (paperBoard && offset === 38) { bounty.act(bountyIndex, "lock"); return; }
          if (bountyAbandon) {
            if (offset === 29) { bounty.act(bountyIndex, "remove"); setDetail(null); }
            if (offset === 29 || offset === 30) setBountyAbandon(false);
            return;
          }
          if (offset === 1) {
            if (bountyDetail.status === "offered") bounty.act(bountyIndex, "accept");
            else if (bountyDetail.status === "active") setBountyAbandon(true);
            else deliver();
            return;
          }
          if (paperBoard && claimIndex(offset) >= 0 && bountyDetail.status === "ready" &&
            detailEntry.quest.rewards[claimIndex(offset)]?.type !== "choice" && !lotteryAnimated(detailEntry.quest.rewards[claimIndex(offset)])) {
            deliver();
            return;
          }
          if (offset === 17 && detailEntry.quest.conditions.length === 1 && detailEntry.quest.conditions[0].type === "checkmark") {
            bounty.act(bountyIndex, "ready");
            return;
          }
        }
        const quest = detailEntry.quest;
        const visual = status(quest);
        const row = !confirmBatch && page.detailSlots ? relatedShown[slot.index + 1 - relatedStart(d, page.detailSlots)] : undefined;
        if (row) {
          const target = row.kind === "quest" ? row.quest : row.kind === "secret" ? row.need : undefined;
          if (target) navigatePreviewQuest(target);
          return;
        }
        if (confirmBatch) {
          if (offset === 29 && visual === CLAIMABLE) simulate([quest], COMPLETE);
          if (offset === 29 || offset === 30) setConfirmBatch(false);
          return;
        }
        if (!editing && !bountyDetail && offset === DETAIL_PIN_SLOT) {
          togglePin(quest);
        } else if (!editing && offset === 1 && slot.data?.includes("|claim_all_quest|")) {
          setConfirmBatch(true);
        } else if (!editing && !bountyDetail && offset === 1) {
          checkOrClaim(quest);
        } else if (editing && offset === 1) {
          window.dispatchEvent(new Event("tzgq:inspect-quest"));
        } else if (offset === 0) {
          setDetail(null);
          setModal(detailReturn);
          setDetailReturn(null);
        } else if (offset === DETAIL_PREV_SLOT || offset === DETAIL_NEXT_SLOT) {
          const { prev, next } = detailNav(detailEntry.quest);
          const targets = offset === DETAIL_PREV_SLOT ? prev : next;
          // One target jumps; several open the list over the detail, which stays as it is (docs/spec/ftb-parity.md §3).
          if (targets.length === 1) navigatePreviewQuest(targets[0]);
          else if (targets.length >= 2) {
            setModal(modalTag(offset === DETAIL_PREV_SLOT
              ? depsListName(campaign.id, detailEntry.quest.id)
              : nextListName(campaign.id, detailEntry.quest.id)));
          }
        } else if (detailEntry.quest.rewards[claimIndex(offset)]?.type === "choice") {
          setChoicePreview(claimIndex(offset));
        } else if (lotteryAnimated(detailEntry.quest.rewards[claimIndex(offset)] ?? { type: "" })) {
          const reward = detailEntry.quest.rewards[claimIndex(offset)];
          if (reward.type === "random") setLotteryPreview({ reward: claimIndex(offset), size: reward.pool.length, position: 0, sub: 0, phase: "idle", pick: 0, started: 0, claimed: false });
        } else if (quest.rewards[claimIndex(offset)] && visual === CLAIMABLE) {
          simulate([quest], COMPLETE);
        }
        return;
      }
      if (bountyOpen) {
        const index = slot.index + 1;
        if (index === 19 && bounty.canRefresh) bounty.refresh();
        else if (index === 20) setModal(modalTag("campaign"));
        else if (index === 29) {
          if (skinId === "journal") onBounty(false);
          else setClosed(true);
        }
        else if (index === 30 && signBoard(skinId)) onBounty(false);
        else if (index >= 1 && index <= BOUNTY_SLOT_LIMIT) {
          const entry = bounty.slots[index - 1];
          if (entry && "offer" in entry) { setBountyAbandon(false); setDetail(String(entry.instance)); }
        }
        return;
      }
      const action = page.actions[slot.index];
      if (!action || chapterLocked) return;
      if (action.kind === "group" && action.id) {
        const key = `${campaign.id}/${action.id}`;
        setFolded(current => ({ ...current, [key]: !(current[key] ?? action.collapsed === true) }));
      } else if (action.kind === "chapter") {
        const target = campaign.chapters.find(({ id }) => id === action.id);
        if (target && chapterOpen(campaign, target)) {
          const saved = !editing && target.pages.find(p => p.id === remembered.current.get(memoryKey(target.id)));
          state.openPage(campaign.id, target.id, saved ? saved.id : target.pages[0].id);
        }
      } else if (action.kind === "quest" && action.id) {
        const targetQuest = quests.get(action.id);
        if (!targetQuest || questVis(targetQuest) !== "visible") return;
        state.select({ kind: "quest", id: action.id });
        setDetail(action.id);
      } else if (action.kind === "prev" || action.kind === "next") {
        const target = adjacent(action.kind);
        if (target) state.openPage(campaign.id, chapter.id, target.id);
      } else if (action.kind === "close" && !editing) {
        setDetail(null);
        setClosed(true);
      }
      else if (action.kind === "claim_all" && slot.data !== "|batch_disabled|") setModal(modalTag("claim_all"));
      else if (action.kind === "back") setModal(modalTag("campaign"));
      else if (action.kind === "list") setModal(modalTag(listName(campaign.id, chapter.id)));
    };
    if (journal) detailToggle = null;
    if (isControl(control)) {
      // Edit and player views share one surface so every control sits where the game puts it.
      const journalBook = paperBoard || journal && (!editing || !!activeDetail);
      const fitFrame = journalBook ? { width: JOURNAL_BOOK[0] + 16, height: JOURNAL_BOOK[1] + 16 } : fullBook ? FULL_SCREENS.phone : darkSkin(skinId) && bookTarget.kind === "phone" ? phoneFit(book, skinId) : undefined;
      const { gui } = simulationMetrics(space, screen, scale, book, fitFrame);
      // Use the same GUI bounds that determine the phone canvas height.
      // Without proof tools the journal fills the canvas instead of simulating a whole game screen.
      const journalFit = (journalBook || journal) && !proofOpen && !overlay?.enabled;
      const surface = (journal || paperBoard) ? !journalFit ? screen : { width: JOURNAL_FRAME.width * gui.scale, height: JOURNAL_FRAME.height * gui.scale } : tools.frame && !tools.taskFit ? {
        width: tools.frame.width * gui.scale, height: tools.frame.height * gui.scale,
      } : screen;
      // The frame follows this screen, so the canvas does too.
      if (fullBook) canvas = canvasViewport({ ...book, ...fullCanvas({ width: surface.width / gui.scale, height: surface.height / gui.scale }, skinId) }, skinId);
      const fit = Math.min(space.width / surface.width, space.height / surface.height, phone ? Infinity : 1);
      // Snap the combined GUI and viewport scale to whole device pixels, unless even 1× cannot fit.
      // Browser zoom changes the CSS pixel, so snapping to CSS pixels would shrink the book when zooming in.
      const pixelRatio = window.devicePixelRatio || 1;
      const fitScale = journalFit && fit * gui.scale * pixelRatio >= 1
        ? Math.floor(fit * gui.scale * pixelRatio + 1e-6) / pixelRatio / gui.scale : fit;
      const rect = controlRect({ x: 0, y: 0, width: surface.width / gui.scale, height: surface.height / gui.scale }, control);
      // Only the detail body should occupy the preview width, independent of book chrome.
      const layer = editedLayer || detailEntry && control.controls?.find(group => group[`tzgq_detail_${detailEntry.id}`])?.[`tzgq_detail_${detailEntry.id}`];
      const drawnBody = layer && layer.controls?.find(group => group.body)?.body;
      const body = drawnBody?.max_size && (editing || boardEditing) ? { ...drawnBody, size: drawnBody.max_size as UiControl["size"] } : drawnBody;
      const crop = widthFit && body && layer ? controlRect(controlRect(rect, layer), body)
        : undefined;
      const frameRect = crop ?? rect;
      const displayScale = crop ? space.width / crop.width / gui.scale
        : zoom === "fit" ? fitScale : Number(zoom) / 100;
      screenSize = { width: surface.width * displayScale, height: surface.height * displayScale };
      const offset = pageInset(canvas, page);
      screenStatus = <output>GUI ×{gui.scale} · {Number(gui.screen.width.toFixed(2))} × {Number(gui.screen.height.toFixed(2))} {uiText("ui.guiUnits")}
        {!gui.fits && <strong role="alert"> · {uiText("ui.thisPageDoesNotFitAtTheCurrent")} ({gui.maxScale ? uiText("ui.maximumN").replace("{n}", String(gui.maxScale)) : uiText("ui.noScaleFits")})</strong>}
      </output>;
      const sceneBase: Scene = {
        // Export can trim unused phone columns. The warning needs the original width.
        pageSize: authoredPage ?? page,
        scrollThumb: artifact?.scrollThumb,
        backdrop: blockUrl ? { texture: { url: blockUrl, pixels: [16, 16], metadata: { base_size: [16 * BACKDROP_SCALE, 16 * BACKDROP_SCALE], nineslice_size: 0 } },
          light: previewBrightness === undefined ? undefined : [previewBrightness / 100, previewBrightness / 100, previewBrightness / 100] } : undefined,
        plainCanvas: skinId === "blueprint" ? blueprintTexture("canvas") : "textures/tzgq/chest_panel_shade",
        textures: liveShell ? liveTextures : artifact!.textures, slots, page,
        text: key => claimLabel && key === "tzgq.ui.inspect" ? uiText("ui.simulateClaim", previewLocale) : text(key),
        act, contextQuest, rootData, bounty: bountyOpen, paperBoard,
        phone: preset.startsWith("phone"), phoneTarget: bookTarget.kind === "phone", full: fullBook, editingDetail: editing || boardEditing,
        phoneOverflowNodes: new Map([...nodes.values()].map(quest => [quest.id, Math.ceil(
          quest.x + frameSize(quest) / 2 + offset.x - canvas.width,
        )])),
        drawerOpen, toggleDrawer: () => setDrawerOpen(open => !open),
      };
      if (boardEditing && openBoard) {
        const cards = cardBoard(skinId), signs = signBoard(skinId) || cards;
        const inner = findControl(control, "inner");
        const card = inner && findControl(inner, "bounty_slot_1");
        const bookRect = findControl(control, boardControl("tzgq_bounty_board", boardIndex));
        const area = inner && bookRect ? controlRect(controlRect(rect, bookRect), inner) : undefined;
        const { width, height } = area ?? { width: 0, height: 0 };
        // The signs of a full-screen board keep the size they have on the smallest screen.
        const signArea = fullBook && !cards ? { width: book.width, height: bookSize(book).height - CANVAS_Y - 7 } : { width, height };
        const signsX = (width - signArea.width) / 2;
        if (card) {
          const pool = openPool(openBoard, boardSelection.kind === "info" ? undefined : boardSelection.id);
          const layout = cards ? cardLayout(width) : signLayout(signArea.width, signArea.height, 0);
          const [cardWidth, cardHeight] = signs ? [layout.width, layout.height] : card.size as number[];
          const columns = signs ? 2 : Math.max(1, Math.min(4, Math.floor((signArea.width - 6) / (cardWidth + 12))));
          const step = (signArea.width - 6) / columns, row = cardHeight + 6;
          const at = signs ? (index: number) => ({ x: layout.at(index).x + signsX, y: layout.at(index).y }) : (index: number) => ({ x: signsX + index % columns * step + (step - cardWidth) / 2, y: 3 + Math.floor(index / columns) * row });
          const m = bountyMetadataStart(d, page.detailSlots);
          sceneBase.boardEditor = <BoardList board={openBoard} pool={pool} selected={boardSelection.kind === "bounty" ? boardSelection.id : undefined}
            width={width} height={height} card={{ width: cardWidth, height: cardHeight }} columns={columns} at={at}
            contentHeight={count => cards ? cardLayout(width).contentHeight(count) : signs ? signLayout(signArea.width, signArea.height, count).contentHeight : 6 + Math.ceil(count / columns) * row}
            plain={cards} caption={signs ? undefined : cardHeight - 12} open={id => { selectBounty({ kind: "bounty", id }); setDetail(id); }} add={() => { const id = addBounty(pool.id); if (id) setDetail(id); }}
            draw={(offer, activate) => {
              const wood = bountyWood(offer), sign = signStatus({ offer, status: "offered" }, 0);
              const own: Slot[] = [];
              const put = (index: number, data: string, label = "") => { own[index - 1] = { index: index - 1, data, label }; };
              put(1, `|bty:offered||wood:${wood}||urg:${bountyUrgency(offer)}||ink:${signInk(wood)}|${cards ? `|rar:${offer.rarity ?? "common"}|` : ""}${signMarks(sign)}`, text(offer.titleKey));
              put(9, artifact?.bountyIcons.get(offer.id) ?? "");
              put(21, `textures/tzgq/bounty/hanging_sign_${wood}_no_chains`);
              if (sign.text) put(m, sign.text);
              put(m + BOUNTY_SLOT_LIMIT, `|offer:${offer.id}|`);
              return drawControl("bounty_sign_card", { ...card, offset: [0, 0], size: [cardWidth, cardHeight] }, { x: 0, y: 0, width: cardWidth, height: cardHeight },
                { ...sceneBase, slots: own, act: activate });
            }} />;
        }
        const spot = (part: BoardPart, extra: Partial<Hotspot> = {}): Hotspot => ({ label: uiText(boardPartLabel[part]),
          open: element => boardPopover.toggle(part, element), expanded: boardPopover.state?.part === part, ...extra });
        const missing = spot("cost", { place: signs && !cards ? "above" : "right", caption: "+ " + uiText("ui.bountyRefreshCost") });
        // The left column of the Blueprint skin has a row for each setting, and room for the one that is not set.
        sceneBase.hotspots = skinId === "blueprint" ? { side_title: spot("title"), side_reputation: spot("reputation"), side_refresh: spot("refresh"), side_accepted: spot("accepted"),
          ...(openBoard.reroll ? { side_cost: spot("cost"), reroll: spot("cost") } : { side_chapters_line: { ...missing, at: { x: 3, y: blueprintRow(3), width: 89, height: 16 } } }),
        } : { heading: spot("title"), ...(signs
          ? { side_reputation: spot("reputation"), side_refresh: spot("refresh"), side_cost: spot("cost"), ...(openBoard.reroll ? {} : { campaigns: missing }) }
          : { reputation_label: spot("reputation", { width: 105 }), refresh_label: spot("refresh", { until: "refresh_time" }), reroll: spot("cost"), ...(openBoard.reroll ? {} : { campaigns: missing }) }) };
      }
      // Keep the list's original page and scroll position behind a cross-page detail.
      const otherPage = detailEntry && detailPage && detailPage.layoutId !== page.layoutId
        ? artifact?.pageControl(`tzgq_page_${detailPage.layoutId}`) : undefined;
      // The exported nodes and edges, drawn under the editing canvas (pointer events go to the canvas).
      const pageLayer = editing && !liveShell ? findControl(control, "page_layer") : undefined;
      const previewCampaign = previewConfig?.campaigns.find(entry => entry.id === campaign.id);
      // Quests and edges changed since this preview was generated are left out of the layer; the
      // canvas draws them live until the refreshed preview arrives, so nothing shows twice.
      const previewQuests = new Map(pageNodes(previewCampaign, state.chapterId, state.pageId).map(quest => [quest.id, quest]));
      const previewPage = previewCampaign?.chapters.find(entry => entry.id === chapter.id)?.pages.find(entry => entry.id === page.pageId);
      const staleQuest = (id?: string) => !id || previewQuests.get(id) !== nodes.get(id);
      const layerSlots = slots.map(slot => {
        const action = page.actions[slot.index];
        if (action?.kind === "quest" && staleQuest(action.id)) return { ...slot, data: "n|textures/tzgq/start_concealed_hidden" };
        const edge = slot.index >= page.actions.length ? page.edges[slot.index - page.actions.length] : undefined;
        if (edge && (previewPage !== authored || staleQuest(edge.from) || staleQuest(edge.to))) return { ...slot, texture: "textures/tzgq/edge_hidden" };
        return slot;
      });
      const editingScene = { ...sceneBase, slots: layerSlots, editor: true, editingLayer: true };
      const pageRect = { x: 0, y: 0, width: page.width, height: page.height };
      const exportedLayer: ExportedLayer | undefined = pageLayer && previewCampaign ? {
        edges: drawChildren({ controls: pageLayer.controls?.filter(group => Object.keys(group).some(name => /^edge_(?:active_|complete_)?\d+$/.test(name))) }, pageRect, editingScene),
        nodes: drawChildren({ controls: pageLayer.controls?.filter(group => Object.keys(group).some(name => /^action_\d+$/.test(name))) }, pageRect, editingScene),
        width: page.width, height: page.height,
        quests: previewQuests,
        page: previewCampaign.chapters.find(entry => entry.id === chapter.id)?.pages.find(entry => entry.id === page.pageId),
      } : undefined;
      const pageOnly = tools.taskFit && !activeDetail && !detailEditor && !proofOpen;
      const editor = editing && <>
        <ExportedLayerContext.Provider value={exportedLayer}>
          <TouchGraph.Provider value={{ ...tools, detail: !!detail }}><GraphCanvas pageOnly={pageOnly} view={fullBook ? canvas : undefined} /></TouchGraph.Provider>
        </ExportedLayerContext.Provider>
        {!nodes.size &&
          <div className="canvas-empty">{uiText("ui.doubleClickTheCanvasToAddYourFirst")}</div>}
      </>;
      if (pageOnly && authored && displayScale > 0) {
        const pageFrame = tools.frame ?? authored;
        const ratio = zoom === "fit" ? Math.min(space.width / pageFrame.width, space.height / pageFrame.height) : Number(zoom) / 100;
        content = <div className="package-scaled phone-graph" style={{ width: authored.width * ratio, height: authored.height * ratio, "--page-scale": ratio } as CSSProperties}>
          <div className="package-shell json-ui-scene" style={{ width: authored.width, height: authored.height, transform: `scale(${ratio})`, ...glassScene(glass, state.previewNight, skinId === "blueprint" ? "56 63 69" : skinId === "btb" ? "30 33 40" : "0 0 0", skinId === "blueprint" ? 1 : skinId === "btb" ? 0.96 : 0.8) }}>
            {editor}
          </div>
        </div>;
      } else if (displayScale > 0) content = <div className="package-scaled" data-journal-fit={journalFit ? "" : undefined}
        data-fit-width={zoom === "fit" && !crop ? surface.width * Math.min(space.height / surface.height, 1) : undefined}
        key={state.display} style={{
        // The whole screen, not only the book: the default skin leaves a margin around its frame.
        ...glassScene(glass, state.previewNight),
        width: (crop ? crop.width * gui.scale : surface.width) * displayScale,
        height: (crop ? crop.height * gui.scale : surface.height) * displayScale,
      }}>
        <div className="simulated-screen" style={{
          left: crop ? -crop.x * gui.scale * displayScale : 0, top: crop ? -crop.y * gui.scale * displayScale : 0,
          width: surface.width, height: surface.height, overflow: "hidden", transform: `scale(${displayScale})`,
          backgroundImage: reference ? `url("${reference}")` : undefined, backgroundSize: "cover", backgroundPosition: "center",
        }}>
          <div data-tour={editing || liveShell ? undefined : "player"} className={`package-shell json-ui-scene ${bounds ? "show-ui-bounds" : ""}${paperBoard ? " paper-board" : ""}${glass ? " glass-scene" : ""}`} lang={previewLocale}
            data-package-scale={gui.scale} style={{
              width: frameRect.width, height: frameRect.height, left: frameRect.x * gui.scale, top: frameRect.y * gui.scale,
              transform: `scale(${gui.scale})`,
            }}>
            <div style={crop ? { position: "absolute", width: rect.width, height: rect.height,
              left: rect.x - crop.x, top: rect.y - crop.y } : { display: "contents" }}>
            {boardEdit && editedOffer && artifact ? <JournalPreview key="board" board={{ ...boardEdit.view, ...boardPages(boardEdit.view, editedOffer) }} hasBounty campaign={boardEdit.campaign} campaigns={config.campaigns}
              text={text} textures={artifact.textures} related={{}} details={boardEdit.campaign.quests.map(quest => ({ id: bountyDetailId(quest.id), quest }))}
              edit={{ quest: boardEdit.campaign.quests.find(quest => quest.id === editedOffer.id)!, phone: !!phone, select: quest => selectBounty({ kind: "bounty", id: quest.id }), target: bountyActions(editedOffer) }}
              {...journalArt} visibility={() => "visible"} status={() => "active"}
              unlocked={() => true} pinned={[]} togglePin={() => {}} checkOrClaim={() => {}}
              close={() => {
                if (activeModal) { setModal(null); return; }
                openSeriesBook(campaign, chapter.id);
                onBounty(false);
              }} openSeries={() => setModal(modalTag("campaign"))} />
            : journal && editing && !activeDetail ? <JournalFlowShell title={text(chapter.titleKey)} onClose={openBook}>{editor}</JournalFlowShell>
            : journal ? artifact
              ? <JournalPreview key={campaign.id + ":" + journalVisit} hasBounty={!!config.bounties?.length} campaign={campaign} campaigns={config.campaigns} text={text} textures={artifact.textures}
                  edit={editing && activeDetail ? { quest: activeDetail, phone: !!phone, select: navigatePreviewQuest } : undefined} claimed={claimed}
                  addQuest={editing && activeDetail ? chapterId => {
                    const here = placeOf(activeDetail);
                    const pageId = here.chapterId === chapterId ? here.pageId : campaign.chapters.find(entry => entry.id === chapterId)!.pages.at(-1)!.id;
                    state.openPage(campaign.id, chapterId, pageId);
                    const added = useEditor.getState().addQuestToPage();
                    if (added) setDetail(added);
                  } : undefined}
                  follow={followQuest}
                  flowPages={artifact.built.pages.filter(p => p.campaignId === campaign.id && p.flow)}
                  drawFlow={flow => {
                    const name = "tzgq_flow_" + flow.page.layoutId;
                    const sheet = artifact.pageControl(name);
                    return sheet && <div key={name} className="journal-export-overlay journal-flow-dialog" role="dialog" aria-label={text("tzgq.ui.journal_flowchart")}>
                      {drawControl(name, sheet, { x: 0, y: 0, width: JOURNAL_BOOK[0], height: JOURNAL_BOOK[1] }, {
                        ...sceneBase, ...flow, flowSlots: flow.slots, pageSize: flow.page,
                        act: slot => flow.slots[slot.index]?.activate?.(),
                      })}
                    </div>;
                  }}
                  related={Object.assign({}, ...artifact.built.pages.filter(p => p.campaignId === campaign.id).map(p => p.related))}
                  details={artifact.built.pages.filter(p => p.campaignId === campaign.id).flatMap(p => p.details ?? [])}
                  {...journalArt} visibility={nodeVis} status={status} route={routeState} section={relatedOf}
                  unlocked={entry => chapterOpen(campaign, entry)} pinned={pinned} togglePin={togglePin}
                  checkOrClaim={checkOrClaim} contextQuest={contextQuest} close={() => activeModal ? setModal(null) : editing ? setDetail(null) : setClosed(true)}
                  openReward={(questId, index) => {
                    const quest = campaign.quests.find(entry => entry.id === questId);
                    const reward = quest?.rewards[index];
                    keepReward.current = detail !== questId;
                    setDetail(questId);
                    if (reward?.type === "choice") setChoicePreview(index);
                    else if (reward?.type === "random" && lotteryAnimated(reward)) {
                      setLotteryPreview({ reward: index, size: reward.pool.length, phase: "idle", position: 0, sub: 0, pick: 0, started: 0, claimed: false });
                    }
                  }}
                  openSeries={() => setModal(modalTag("campaign"))}
                  openCampaign={id => {
                    const next = config.campaigns.find(entry => entry.id === id);
                    const chapter = next?.chapters.slice().sort((a, b) => a.order - b.order)[0];
                    if (next && chapter) useEditor.getState().openPage(next.id, chapter.id, chapter.pages[0].id);
                  }} />
              : content
            : drawChildren(bountyOpen ? control : previewDetail(control, detailEntry?.id, otherPage), rect, {
              ...sceneBase,
              entryShift: detailEditor && detailEntry ? {
                condition: detailEntry.quest.conditions.length,
                reward: detailEntry.quest.rewards.length,
              } : undefined,
              editor: editor || (liveShell ? <div className="canvas-empty" role={error ? "alert" : "status"}>{error || uiText("ui.generatingPackagePreview")}</div> : undefined),
            })}
            {(journal || boardEdit) && artifact && activeModal && (() => {
              const index = artifact.built.modals.findIndex(entry => entry.tag === activeModal.tag);
              const modal = index >= 0 ? artifact.pageControl("tzgq_modal_" + index) : undefined;
              return modal ? <div className="journal-export-overlay" data-journal-series-dialog="">
                {drawChildren({ size: [...JOURNAL_BOOK], controls: [{ journal_modal: modal }] }, { x: 0, y: 0, width: JOURNAL_BOOK[0], height: JOURNAL_BOOK[1] }, sceneBase)}
              </div> : null;
            })()}
            {journal && artifact && detailEntry && (lotteryPreview || choicePreview !== null) && (() => {
              const pageUi = artifact.pageControl("tzgq_journal");
              const name = lotteryPreview ? `lottery_dialog_${lotteryPreview.reward}` : `choice_dialog_${choicePreview}`;
              const owner = pageUi && findControl(pageUi, "tzgq_detail_" + detailEntry.id);
              const dialog = owner && findControl(owner, name);
              return dialog ? <div className="journal-export-overlay journal-reward-dialog">
                <div className="journal-export-page" style={{ left: JOURNAL_RIGHT_CONTENT.x, top: JOURNAL_RIGHT_CONTENT.y, width: JOURNAL_RIGHT_CONTENT.width, height: JOURNAL_RIGHT_CONTENT.height }}>
                  {drawChildren({ size: [JOURNAL_RIGHT_CONTENT.width, JOURNAL_RIGHT_CONTENT.height], controls: [{ reward_dialog: dialog }] }, { x: 0, y: 0, width: JOURNAL_RIGHT_CONTENT.width, height: JOURNAL_RIGHT_CONTENT.height }, sceneBase)}
                </div>
              </div> : null;
            })()}
            </div>
          </div>
          {pinLimit && <div className="detail-preparing" role="status">{text("tzgq.ui.pin_limit")}</div>}
          {overlay?.enabled && comparison.url && <img className="screenshot-overlay" src={comparison.url} alt=""
            style={{ opacity: overlay.opacity, mixBlendMode: overlay.difference ? "difference" : "normal" }} />}
        </div>
      </div>;
    }
  }
  // The editor can lay out the live graph synchronously. The player view
  // depends on generated slots. Keep its last committed scene inert until
  // the new page has both a control and measured viewport dimensions.
  useLayoutEffect(() => {
    onSkippedPages(skipped ? skipped.split(",") : []);
  }, [skipped, onSkippedPages]);
  const chapterKey = memoryKey(state.chapterId);
  useLayoutEffect(() => {
    if (editing || bountyOpen || chapterLocked) return;
    if (pageFallback) state.openPage(state.campaignId, state.chapterId, pageFallback);
    else remembered.current.set(chapterKey, state.pageId);
  }, [chapterKey, state.pageId, state.campaignId, state.chapterId, state.openPage, pageFallback, editing, bountyOpen, chapterLocked]);
  const previous = useRef<{ project: typeof projectId; content: ReactNode } | null>(null);
  const player = !editing && !bountyOpen && !closed && !inspect;
  const measured = !!artifactPage && space.width > 0 && space.height > 0;
  const pending = player && !measured && !error && previous.current?.project === projectId;
  useLayoutEffect(() => {
    if (!player || error) previous.current = null;
    else if (measured) previous.current = { project: projectId, content };
  });
  // Edge jumps borrow space only for the current page and zoom.
  useLayoutEffect(() => {
    viewport.current?.querySelector<HTMLElement>(".package-scaled")?.style.removeProperty("margin");
  }, [projectId, state.campaignId, state.chapterId, state.pageId, zoom, editing]);
  useLayoutEffect(() => {
    if (!pending && !widthFit) viewport.current?.scrollTo(0, 0);
  }, [state.campaignId, state.chapterId, state.pageId, pending]);

  const proofTools = <details className="proof-tools" open={proofOpen} onToggle={event => {
      const open = event.currentTarget.open;
      setProofOpen(open);
      localStorage.setItem("tzgq.proofOpen", String(open));
    }}>
      <summary aria-label={uiText("ui.parityTools")}>{phone ? "⚙" : uiText("ui.parityTools")}</summary>
      {proofOpen && proofPanel && createPortal(<div className="preview-boundaries simulation-controls">
      {referenceControls}
      <label><input type="checkbox" checked={bounds} onChange={(event) => setBounds(event.target.checked)} />{uiText("ui.showControlBounds")}</label>
      {detailToggle}
      <button type="button" aria-pressed={inspect} onClick={() => setInspect(!inspect)}>{uiText("ui.textureInspector")}</button>
      <label>{uiText("ui.screenSimulation")} <MiddleSelect aria-label={uiText("ui.screenSimulation")} value={preset} onChange={(event) => {
        const value = event.target.value;
        setPreset(value);
        const phoneScreen = fullPhones.find(entry => entry.id === value);
        if (phoneScreen) {
          setSimulation({ resolution: { width: phoneScreen.width * 3, height: phoneScreen.height * 3 }, guiScale: 3 });
        } else if (value === "phone") {
          setSimulation({ resolution: PHONE_GUI, guiScale: 1 });
        } else if (value !== "custom") {
          const [width, height] = value.split("x").map(Number);
          // Phone screens fix the scale, which would make a computer's book tiny.
          setSimulation({ resolution: { width, height }, guiScale: preset.startsWith("phone") ? "auto" : guiScale });
        }
      }}>
        {fullBook && fullPhones.map(({ id, width, height, scale }) => <option key={id} value={id}>{uiText("ui.phone")} {scale}（{width}×{height}）</option>)}
        {SCREEN_PRESETS.map(({ width, height }) => <option key={width} value={`${width}x${height}`}>{width}×{height}{darkSkin(skinId) && width === 1920 ? " · 16:9" : darkSkin(skinId) && width / height === 19.5 / 9 ? " · 19.5:9" : ""}</option>)}
        {darkSkin(skinId) && <>
          <option value="2340x1080">2340×1080 · 19.5:9</option>
          <option value="1440x1080">1440×1080 · 4:3</option>
        </>}
        <option value="phone">{uiText("ui.phoneApprox427240GUI")}</option>
        <option value="custom">{uiText("ui.custom")}</option>
      </MiddleSelect></label>
      {preset === "custom" && (["width", "height"] as const).map((axis) => {
        const label = uiText(axis === "width" ? "ui.screenWidth" : "ui.screenHeight");
        return <label key={axis}>{label}<input type="number" min={1} max={16384}
          value={resolution[axis]} onChange={(event) => {
            const value = event.target.valueAsNumber;
            if (Number.isFinite(value)) setResolution({ ...resolution, [axis]: Math.min(16384, Math.max(1, Math.round(value))) });
          }} /></label>;
      })}
      <label>{uiText("ui.guiScale")} <MiddleSelect value={guiScale} onChange={(event) => {
        setGuiScale(event.target.value === "auto" ? "auto" : Number(event.target.value) as GuiScale);
      }}>
        <option value="auto">{uiText("ui.auto")}</option>{GUI_SCALES.map((value) => <option key={value}>{value}</option>)}
      </MiddleSelect></label>
      {overlay && <label><input type="checkbox" checked={overlay.enabled}
        onChange={event => comparison.update({ enabled: event.target.checked })} />{uiText("ui.screenshotOverlay")}</label>}
      {overlay?.enabled && <>
        <label className="ghost">{uiText("ui.gameScreenshot")}<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp"
          onChange={event => {
            const file = event.target.files?.[0];
            if (file) comparison.update({ screenshot: file });
          }} /></label>
        {overlay.screenshot && <button type="button" onClick={() => comparison.update({ screenshot: undefined })}>{uiText("ui.clearScreenshot")}</button>}
        {(["width", "height"] as const).map(axis => <label key={axis}>{axis === "width" ? uiText("ui.screenshotWidth") : uiText("ui.screenshotHeight")}
          <input type="number" min={1} max={16384} key={overlay.projectId} defaultValue={overlay[axis]}
            onBlur={event => {
              const value = event.target.valueAsNumber;
              if (Number.isInteger(value) && value > 0 && value <= 16384) comparison.update({ [axis]: value });
              else event.target.value = String(overlay[axis]);
            }} />
        </label>)}
        <label>{uiText("ui.screenshotGUIScale")} <MiddleSelect value={overlay.scale} onChange={event => comparison.update({
          scale: Number(event.target.value) as typeof overlay.scale,
        })}>{GUI_SCALES.map(value => <option key={value}>{value}</option>)}</MiddleSelect></label>
        <label>{uiText("ui.overlayOpacity")} <input type="range" min={0} max={1} step={.05} value={overlay.opacity}
          onChange={event => comparison.update({ opacity: event.target.valueAsNumber })} /></label>
        <label><input type="checkbox" checked={overlay.difference}
          onChange={event => comparison.update({ difference: event.target.checked })} />{uiText("ui.highlightDifferences")}</label>
      </>}
      {comparison.error && <span role="alert">{comparison.error}</span>}
      {screenStatus}
      </div>, proofPanel)}
    </details>;
  const shown = demoFrame && detail ? campaign?.quests.find(({ id }) => id === detail) : undefined;
  return <div className="package-preview" data-preview-ready={!!fresh} data-tour-detail={demoFrame ? detail : undefined}
    data-tour-status={shown && !editing ? questStatus(shown) : undefined} data-tour-fresh={demoFrame && fresh ? "true" : undefined}>
    {newOffer.dialog}
    {proofHost ? createPortal(proofTools, proofHost) : proofTools}
    {detailEditor}
    {boardEditing && openBoard && boardPopover.state && createPortal(<BoardPopover key={boardPopover.state.part} board={openBoard} part={boardPopover.state.part}
      anchor={boardPopover.state.anchor} phone={!!phone} close={boardPopover.close} />, document.body)}
    {editing && activeDetail && !detailEditor && (skinId === "journal" ? !artifact || error : !fresh) && (
      <div className="detail-preparing" role={error ? "alert" : "status"}>
        {error || uiText("ui.preparing") + "…"}
      </div>
    )}
    {/* Phones choose chapters in the overview tab and keep this height for the canvas. */}
    {editing && !phone && !activeDetail && state.skinId === "journal" && campaign && <label className="journal-chapter-switch">{uiText("ui.chapter")}
      <select aria-label={uiText("ui.chapter")} value={state.chapterId} onChange={event => {
        const next = campaign.chapters.find(chapter => chapter.id === event.target.value);
        if (next) useEditor.getState().openPage(campaign.id, next.id, next.pages[0].id);
      }}>
        {[...campaign.chapters].sort((a, b) => a.order - b.order).map(chapter =>
          <option key={chapter.id} value={chapter.id}>{resolveProjectText(lang, state.locale, chapter.titleKey).value || chapter.titleKey}</option>)}
      </select>
    </label>}
    <div ref={viewport} data-fit-detail={widthFit || undefined} className="package-viewport" inert={pending} hidden={inspect}>{closed && !editing ? <div className={glass && screenSize ? "package-scaled closed-scene" : "preview-message"} style={glass && screenSize ? { ...screenSize, ...openScene(state.previewNight) } : undefined}>
      <button className="ghost" onClick={() => { setDrawerOpen(false); setClosed(false); }}>{uiText("ui.reopenQuestBook")}</button>
    </div> : pending ? previous.current?.content : content}</div>
    {inspect && <div className="texture-inspector">
      {artifact ? [...artifact.textures.entries()].map(([name, texture]) => <section key={name}>
        <h3>{name}</h3>
        <div><img src={texture.url} alt={uiText("ui.original")} loading="lazy" /><span>{texture.pixels.join("×")}</span>
          {texture.metadata && <UiTexture texture={texture} width={120} height={64} />}</div>
        {texture.metadata && <code>{JSON.stringify(texture.metadata)}</code>}
      </section>) : <p>{error || uiText("ui.loadingTextures")}</p>}
    </div>}
  </div>;
}

/** A place on a board that opens one of its settings while editing. */
type Hotspot = {
  label: string; open: (element: Element) => void; expanded: boolean; caption?: string;
  /** Beside or above the control instead of on it. */
  place?: "above" | "right"; width?: number; until?: string;
  /** A place of its own, beside the control it belongs to. */
  at?: { x: number; y: number; width: number; height: number };
};

type Scene = {
  /** The block behind the quests, with the brightness while its slider moves. */
  backdrop?: { texture: Texture; light?: [number, number, number] };
  plainCanvas: string;
  /** Replaces the signs of a bounty board while it is edited. */
  boardEditor?: ReactNode;
  hotspots?: Record<string, Hotspot>;
  /** Accumulated layer inside the journal's bookmark group. */
  ribbonLayer?: number;
  flowSlots?: FlowView["slots"];
  pageSize: { width: number; height: number };
  scrollThumb?: UiControl;
  textures: Map<string, Texture>;
  editor?: ReactNode;
  slots: Slot[];
  rootData: string;
  bounty: boolean;
  paperBoard?: boolean;
  phone: boolean;
  phoneTarget: boolean;
  /** The page stays in the middle of the screen and is cut off on both sides, as in game. */
  full?: boolean;
  editingDetail?: boolean;
  phoneOverflowNodes: Map<string, number>;
  drawerOpen: boolean;
  toggleDrawer: () => void;
  page: Artifact["built"]["pages"][number];
  act: (slot: Slot) => void;
  contextQuest?: (id: string, x: number, y: number) => void;
  text: (key: string) => string;
  /** Drawing the exported page layer under the editing canvas. */
  editingLayer?: boolean;
  /** While a detail is edited, its icons move over so they and the "+" after them are laid out together. Entry counts. */
  entryShift?: { condition: number; reward: number };
};

function findControl(control: UiControl, name: string): UiControl | undefined {
  for (const group of control.controls ?? []) {
    for (const [key, child] of Object.entries(group)) {
      if (key === name) return child;
      const found = findControl(child, name);
      if (found) return found;
    }
  }
  return undefined;
}

function previewDetail(root: UiControl, id?: string, otherPage?: UiControl): UiControl {
  if (!id) return root;
  const entries = [...(root.controls ?? []), ...(otherPage?.controls?.filter(group => group[`tzgq_detail_${id}`]) ?? [])];
  const underlay = entries.find(group => group[DETAIL_SHARED_UNDERLAY])?.[DETAIL_SHARED_UNDERLAY];
  const overlay = entries.find(group => group[DETAIL_SHARED_OVERLAY])?.[DETAIL_SHARED_OVERLAY];
  const detailName = `tzgq_detail_${id}`;
  const detail = entries.find(group => group[detailName])?.[detailName];
  if (!underlay || !overlay || !detail) return root;
  const body = (layer: UiControl) => layer.controls?.find(group => group.body)?.body;
  const content = body(detail);
  if (!content) return root;
  // Bedrock layers add across the tree. Put them in one CSS stacking context for the active detail.
  const combined = { ...content, controls: [
    ...(body(underlay)?.controls ?? []), ...(content.controls ?? []), ...(body(overlay)?.controls ?? []),
  ] };
  return { ...root, controls: entries
    .filter(group => !group[DETAIL_SHARED_UNDERLAY] && !group[DETAIL_SHARED_OVERLAY])
    .map(group => group[detailName] ? {
      [detailName]: { ...detail, controls: [
        ...(underlay.controls ?? []).filter(entry => !entry.body),
        { body: combined },
      ] },
    } : group) };
}

const isHoverEdge = (group: Record<string, UiControl>) => Object.keys(group).some(name => /^hover_edge_\d+$/.test(name));

function drawChildren(control: UiControl, parent: Rect, scene: Scene, slot?: Slot): ReactNode {
  const children = control.controls?.flatMap((group) => Object.entries(group)) ?? [];
  const caption = children.find(([name]) => name === "caption")?.[1].text ??
    (children.some(([name]) => name === "close_icon") ? "tzgq.ui.close" : undefined);
  return children.flatMap(([name, value]) => {
    const child = drawControl(name, value, parent, scene, slot, caption);
    if (scene.editingLayer || !/^action_\d+$/.test(name)) return [child];
    const press = value.controls?.find(group => group.press)?.press;
    const highlight = press?.controls?.find(group => group.highlight)?.highlight;
    const edges = highlight?.controls?.filter(isHoverEdge);
    if (!edges?.length) return [child];
    // Detach the hover edges from the node's button stacking context. The following node still controls hover and focus visibility.
    return [drawControl(`preview_edges_${name}`, { ...value, layer: 2, controls: edges }, parent, scene, slot), child];
  });
}

const cssNames: Record<string, string> = {
  sidebar: "tzgq-sidebar", campaign: "tzgq-campaign", graph: "tzgq-canvas",
  title: "tzgq-title", selected: "tzgq-chapter-selected", frame: "tzgq-frame",
};

function drawTooltip(name: string, control: UiControl, scene: Scene) {
  if (control.type !== "panel" && control.type !== "collection_panel") return undefined;
  const body = control.controls?.find(group => group.body_text)?.body_text;
  const background = control.controls?.find(group => group.background)?.background;
  if (!body || background?.texture !== VANILLA_TOOLTIP) return undefined;
  const rows = body.controls?.flatMap(group => Object.entries(group)).map(([key, row]) => {
    const data = typeof row.collection_index === "number" ? scene.slots[row.collection_index - 1]?.data : undefined;
    const value = row.bindings?.some(binding => binding.binding_name_override === row.text)
      ? data : row.text ? scene.text(row.text) : undefined;
    return { key, row, value };
  }) ?? [];
  const anchor = background.anchor_to ?? "top_left";
  const transform = `translate(${anchor.endsWith("right") ? "-100%" : anchor.endsWith("middle") ? "-50%" : "0"}, ${anchor.startsWith("bottom") ? "-100%" : "0"})`;
  const width = background.size?.[0];
  return <div key={name} className="preview-tooltip" data-ui-control="reward-tooltip" data-texture={VANILLA_TOOLTIP}
    style={{
      left: Number(control.offset?.[0] ?? 22),
      top: Number(control.offset?.[1] ?? -8),
      width: typeof width === "number" ? width : undefined, maxWidth: TOOLTIP_MAX_WIDTH + 8, transform,
      borderImageSource: `url("${publicUrl("skin/ui/purpleBorder.png")}")`,
    }}>
    {rows.map(({ key, row, value }) => {
      return value ? <div key={key} style={{ whiteSpace: "pre-wrap", color: row.color && `rgb(${row.color.map(channel => 255 * channel).join(" ")})` }}>
        <McText text={value} />
      </div> : null;
    })}
  </div>;
}

// The CSS fade masks everything inside the reel, including the exported non-clipping tooltip.
// Keep its hit target attached to the sliding cell, but paint the tooltip in the dialog.
function ReelHover({ name, style, label, children }: { name: string; style: CSSProperties; label: string; children: ReactNode }) {
  const [anchor, setAnchor] = useState<{ host: HTMLElement; left: number; top: number }>();
  function show(button: HTMLButtonElement) {
    const host = button.closest<HTMLElement>(".preview-lottery-reel")?.parentElement;
    if (!host) return;
    const area = host.getBoundingClientRect();
    const target = button.getBoundingClientRect();
    const scale = area.width / host.offsetWidth;
    setAnchor({ host, left: (target.left - area.left) / scale, top: (target.top - area.top) / scale });
  }
  return <button type="button" className="json-ui-control json-ui-button" data-ui-control={name} aria-label={label}
    style={style} onPointerEnter={event => show(event.currentTarget)} onPointerLeave={() => setAnchor(undefined)}
    onFocus={event => show(event.currentTarget)} onBlur={() => setAnchor(undefined)}>
    {anchor && createPortal(<div className="json-ui-control" style={{ left: anchor.left, top: anchor.top, zIndex: 90 }}>{children}</div>, anchor.host)}
  </button>;
}

function drawControl(name: string, control: UiControl, parent: Rect, scene: Scene, inherited?: Slot, caption?: string): ReactNode {
  // The game darkens the world behind the book. The editor stage and
  // reference image must remain visible, including during live generation.
  if (name === "btb_fullscreen") return null;
  // The section's column (recipeUi.ts): the browser stacks it, because the description's height depends on its text.
  if (control.type === "stack_panel" && (name === "related" || name === "left")) return <div key={name} className="preview-column" data-ui-control={name}
    style={{ left: Number(control.offset?.[0]), top: 0, width: Number(control.size?.[0]) }}>
    {control.controls?.flatMap(group => Object.entries(group)).map(([key, item]) => {
      const row = /^related_(\d+)$/.test(key) && Object.values(item.controls?.[0] ?? {})[0];
      const data = row ? scene.slots[Number(row.collection_index) - 1]?.data : undefined;
      if (row && (!data || data.includes("|blank|"))) return null;
      const height = row ? 12 : item.size?.[1];
      return drawControl(key, { ...item, size: [item.size![0], height!] }, { x: 0, y: 0, width: Number(control.size?.[0]), height: 10 }, scene, inherited);
    })}
  </div>;
  // Keep fixed pictures in the same stacking context as the scrollable siblings.
  // The sticky wrappers consume no layout space and clip to the viewport.
  if (name === "graph" && !scene.editor && control.controls?.some(g => g.graph_port)) {
    const fixed = control.controls.filter(g => Object.keys(g)[0].startsWith("custom_bg"));
    if (fixed.length) control = { ...control, controls: control.controls.filter(g => !fixed.includes(g)).map(g =>
      g.graph_port ? { graph_port: { ...g.graph_port, controls: [...fixed, ...(g.graph_port.controls ?? [])] } } : g) };
  }
  const actionIndex = /^(?:action_(\d+)|entry_(\d+)_\d+)$/.exec(name)?.slice(1).find(Boolean);
  const slot = typeof control.collection_index === "number" ? scene.slots[control.collection_index - 1] :
    actionIndex === undefined ? inherited : scene.slots[Number(actionIndex)];
  const visible = control.bindings?.find(({ target_property_name }) => target_property_name === "#visible");
  if (visible && !previewVisible(visible.source_property_name ?? "",
    control.collection_index === 0 ? scene.rootData : slot?.data ?? slot?.texture ?? "")) return null;
  // The editor lays its fields over a detail of full height, on any screen.
  if (name === "body" && scene.editingDetail && control.max_size) control = { ...control, size: control.max_size as UiControl["size"] };
  if (scene.paperBoard) control = layoutPaperControl(control, parent, scene);
  const tooltip = drawTooltip(name, control, scene);
  if (tooltip) return tooltip;
  const placed = controlRect({ x: 0, y: 0, width: parent.width, height: parent.height }, control, (() => {
    const texture = control.texture ? scene.textures.get(control.texture) : undefined;
    const size = texture?.metadata?.base_size ?? texture?.pixels;
    return size ? { width: size[0], height: size[1] } : undefined;
  })());
  const entryGroup = scene.entryShift && /^(condition|reward)_(?:[a-z]+_)?(\d+)(?:_[a-z]+)?$/.exec(name);
  // Export centers desktop pages, even when wider than the graph. The
  // browser needs a nonnegative origin to make the entire page reachable.
  if (name === "page_layer" && !scene.editor && !scene.full) {
    placed.x = Math.max(0, placed.x);
    placed.width = scene.pageSize.width;
  }
  const shift = entryGroup ? editorEntryShift(Number(entryGroup[2]), scene.entryShift![entryGroup[1] as "condition" | "reward"]) : undefined;
  const rect = shift ? { ...placed, x: placed.x + shift.x, y: placed.y + shift.y } : placed;
  // These detail hover targets share the close button's exported layer. The browser paints later siblings on top.
  const detailTooltipTarget = name === "tag_repeatable_tip" || /^(condition|reward)_target_\d+$/.test(name);
  const layer = (control.layer ?? 0) + (detailTooltipTarget ? 1 : 0);
  // Game layers add up across nested panels, so an open journal bookmark rises above the cover (a sibling of
  // its group) while closed ones stay behind it. Flatten these groups to compare them with the cover here too.
  const ribbonGroup = /^(?:ribbons|bookmark)_/.test(name);
  const ribbonLayer = scene.ribbonLayer;
  if (ribbonGroup) scene = { ...scene, ribbonLayer: (ribbonLayer ?? 0) + layer };
  else if (ribbonLayer !== undefined) scene = { ...scene, ribbonLayer: undefined };
  const zIndex = ribbonGroup ? "auto" : ribbonLayer !== undefined ? ribbonLayer + layer + 1 :
    scene.bounty && name.startsWith("bounty_slot_") ? `var(--preview-bounty-slot-layer, ${layer})` : layer;
  const style = { left: rect.x, top: rect.y, width: rect.width, height: rect.height, zIndex, opacity: control.alpha };
  const className = scene.flowSlots || scene.paperBoard ? "json-ui-control" : `json-ui-control ${cssNames[name] ?? name.replaceAll("_", "-")}`;
  if (rect.width <= 0 || rect.height <= 0 || (name === "btb_drawer" && !scene.drawerOpen) || (name === "btb_drawer_rail" && scene.drawerOpen)) return null;
  // While editing, locks would hide the art being edited; the frame colour still shows the state.
  if (scene.editingLayer && (name === "locked_shade" || (name === "node_status" && slot?.data?.startsWith("l|")))) return null;
  if (name === "drawer_input_blocker") {
    return <button key={name} type="button" className={`${className} json-ui-button`} data-ui-control={name}
      style={style} tabIndex={-1} aria-label={uiText("ui.chapterDrawerBackground")} onContextMenu={event => event.preventDefault()} />;
  }
  if (control.type === "toggle") {
    const closes = name === "btb_drawer_toggle_close";
    if (closes !== scene.drawerOpen) return null;
    const key = btbTexture(closes ? "drawer_toggle_close" : "drawer_toggle_open");
    const texture = scene.textures.get(key);
    return <button key={name} type="button" className={`${className} json-ui-button preview-drawer-toggle`} data-ui-control={name} style={style}
      aria-label={uiText(scene.drawerOpen ? "ui.closeChapterDrawer" : "ui.openChapterDrawer")} aria-expanded={scene.drawerOpen}
      onClick={scene.toggleDrawer}>
      {texture && <UiTexture texture={texture} width={rect.width} height={rect.height} />}
    </button>;
  }
  const action = !scene.bounty && slot ? scene.page.actions[slot.index] : undefined;
  if (control.type === "button" && (slot || control.hover_control === "highlight")) {
    // Draw all three exported faces at their own size, inset and alpha. The hit area
    // extends past the frame.
    const face = (key: unknown) => {
      if (typeof key !== "string") return null;
      const image = control.controls?.find(group => group[key])?.[key];
      return image && <span className={"json-ui-button-" + (key === "default" ? "normal" : key)}>
        {drawControl(key, image, rect, scene, slot)}
      </span>;
    };
    if (scene.paperBoard && slot && control.hover_control === "hover") {
      return <button key={name} type="button" className={className + " json-ui-button"} data-ui-control={name} style={style}
        aria-label={stripFormatting(slot.label ?? "")} onClick={() => scene.act(slot)}>
        {face(control.default_control)}{face(control.hover_control)}{face(control.pressed_control)}
      </button>;
    }
    if (scene.flowSlots && slot) {
      const target = scene.flowSlots[slot.index];
      return <button key={name} type="button" className={className + " json-ui-button" + (target.flowAction ? " journal-flow-" + target.flowAction : "")}
        data-ui-control={name} data-flow-quest={target.questId} data-flow-ribbon={target.ribbonId}
        style={style} aria-label={stripFormatting(target.label)} disabled={!target.activate} onClick={target.activate}>
        {face(control.default_control)}{face(control.hover_control)}{face(control.pressed_control)}
      </button>;
    }
    const highlight = control.controls?.find(group => group.highlight)?.highlight;
    const defaultControl = control.default_control;
    const normal = typeof defaultControl === "string" ? control.controls?.find(group => group[defaultControl])?.[defaultControl] : undefined;
    const icon = control.controls?.find(group => group.icon)?.icon;
    const hover = highlight?.texture && scene.textures.get(highlight.texture);
    const pressedKey = control.controls?.find(group => group.pressed)?.pressed.texture;
    const pressed = pressedKey && scene.textures.get(pressedKey);
    // A tool of the Blueprint skin keeps its tooltip in a panel beside its highlight.
    const tip = highlight?.controls?.find(group => group.tool_name)?.tool_name ?? highlight;
    const tooltipKey = tip?.controls?.find(group => group.body_text)?.body_text.controls
      ?.find(group => group.name)?.name.text;
    const hoverPanel = tip ? drawTooltip(name, tip, scene) : undefined;
    if (name.startsWith("idle_bundle_") && hoverPanel && tooltipKey) {
      return <ReelHover key={name} name={name} style={style} label={stripFormatting(scene.text(tooltipKey))}>{hoverPanel}</ReelHover>;
    }
    // A tool of the Blueprint skin lights up besides showing its name.
    const hoverSurface = highlight?.controls?.find(group => group.surface)?.surface;
    const hoverChildren = !hover && !hoverPanel && (highlight?.type === "panel" || highlight?.type === "collection_panel") && highlight.controls?.length
      ? drawChildren({ ...highlight, controls: highlight.controls.filter(group => !isHoverEdge(group)) }, rect, scene, slot) : null;
    const buttonStyle = { ...style, "--ui-hover-opacity": highlight?.alpha ?? 1 } as CSSProperties;
    return <button key={name} type="button" className={`${className} json-ui-button`} data-ui-control={name}
      style={buttonStyle} data-tour={slot?.tour ?? (slot?.questId ? "preview-node" : undefined)} data-preview-quest={slot?.questId} aria-disabled={scene.bounty && name === "inactive" ? true : undefined}
      onContextMenu={slot?.questId && scene.contextQuest ? event => {
        event.preventDefault();
        scene.contextQuest?.(slot.questId!, event.clientX, event.clientY);
      } : undefined}
      aria-label={stripFormatting((action?.kind === "chapter" ? slot?.label : caption || tooltipKey ? scene.text((caption ?? tooltipKey)!) : slot?.label) ?? "")} onClick={slot && control.button_mappings ? () => scene.act(slot) : undefined}>
      {normal && <span className="json-ui-button-normal">{drawChildren(normal, rect, scene, slot)}</span>}
      {/* A picture that is neither a normal nor a hover state always shows, like the × of a board. */}
      {!normal && icon && drawControl("icon", icon, rect, scene, slot)}
      {(hover || hoverPanel || hoverChildren) && <span className="json-ui-button-hover">
        {hover ? <UiTexture texture={hover} width={rect.width} height={rect.height} /> : <>
          {hoverSurface && hoverPanel && drawChildren({ controls: [{ surface: hoverSurface }] }, rect, scene, slot)}{hoverPanel ?? hoverChildren}
        </>}
      </span>}
      {pressed && <span className="json-ui-button-pressed"><UiTexture texture={pressed} width={rect.width} height={rect.height} /></span>}
    </button>;
  }
  const extra = actionIndex !== undefined && action?.kind === "quest" ? " package-node" :
    actionIndex !== undefined && action?.kind === "chapter" ? " package-chapter" : "";
  const textureBinding = control.bindings?.find(({ target_property_name }) => target_property_name === "#texture");
  const textureKey = (textureBinding ? boundTexture(textureBinding.source_property_name, slot) : undefined) ?? control.texture;
  if (textureBinding?.source_property_name === STATUS_BADGE_TEXTURE && textureKey === `${STATUS_BADGE_PREFIX}n`) return null;
  const backdrop = name === "canvas_shade" && !!control.tiled_scale;
  // A block that has not loaded leaves the skin's own canvas.
  const texture = backdrop && scene.backdrop ? scene.backdrop.texture
    : textureKey && scene.textures.get(backdrop ? scene.plainCanvas : textureKey);
  const color = !backdrop ? control.color : scene.backdrop?.light ?? (scene.backdrop ? control.color : undefined);
  const fallback = !texture && textureKey ? vanillaTextureUrl(textureKey) : undefined;
  const dataLabel = control.text === "#text"
    ? scene.paperBoard && slot?.data?.includes("|show|") ? slot.label : (slot?.data ?? "").replace(/\|[^|]+\|/g, "")
    : control.text === "#hover_text" ? (slot?.data ?? "") : undefined;
  const label = (control.text === "#text" && name.startsWith("related_") ? scene.text((slot?.data ?? "").slice(RELATED_FLAGS)) : undefined) ?? (control.text === "#text" && !scene.paperBoard && !scene.flowSlots ? signText(control, slot?.data ?? "", scene.text) : undefined) ?? dataLabel ?? (control.localize && control.text ? scene.text(control.text) : control.text);
  const isLabel = control.type === "label";
  const scrollPort = name === "graph_port" && !scene.editor;
  const previewGraph = name === "graph" && !scene.editor;
  const flowPort = !!scene.flowSlots && name === "viewport";
  const descScroll = name === "signs_port" || scene.paperBoard && (name === "body" || name === "viewport") || name === "description_scroll" || name === "related_scroll" || name === "chapter_port" || flowPort;
  const directViewport = previewGraph && !control.controls?.some(group => group.graph_port);
  const canScroll = scrollPort || directViewport;
  const fixed = canScroll ? control.controls?.filter(g => Object.keys(g)[0].startsWith("custom_bg")) ?? [] : [];
  const moving = fixed.length ? { ...control, controls: control.controls?.filter(g => !fixed.includes(g)) } : control;
  const boardList = name === "inner" ? scene.boardEditor : undefined;
  if (boardList) control = { ...control, controls: control.controls?.filter(group => !Object.keys(group).some(key => key === "signs_port" || key === "bounty_grid" || key.startsWith("bounty_slot_"))) };
  const horizontal = canScroll && !scene.phoneTarget && !scene.full;
  const fontScale = control.font_scale_factor === "$btb_title_scale" ? (scene.phone ? 0.8 : 1) : Number(control.font_scale_factor ?? 1);
  const about = name === "sign_about";
  // Signs grow their text with the planks, so their lines follow the font.
  const signLine = /^(?:sign_|refill_timer$|need$|rarity$)/.test(name) || name === "status";
  const wraps = about || scene.paperBoard && control.text === "#text" || name === "description" || name === "materials" ||
    // Journal condition names have one line and end in "...".
    name === "name" && !(scene.paperBoard && rect.height <= 12) || name === "modal_message" || control.allow_clipping === false;
  // Fade and clip the same browser layer so fractional preview scaling can't expose the reel under the fade textures.
  const fadeWidth = name === "reel" ? control.controls?.find(group => group.fade_left)?.fade_left.size?.[0] : undefined;
  const maskReel = typeof fadeWidth === "number";
  const excess = scene.phoneTarget && actionIndex !== undefined && slot?.questId ? (scene.phoneOverflowNodes.get(slot.questId) ?? 0) : 0;
  if (name.startsWith("custom_bg") && scene.editor) return null;
  // The live shell's page and the generated page share one key, so the editing canvas inside
  // keeps its state (scroll, messages) when the first generated preview replaces the live shell.
  const key = name === "editor_book" || name.startsWith("tzgq_page_") ? "book_page" : name;
  const element = (port?: React.RefObject<HTMLDivElement | null>) => <div key={key} title={excess > 0 ? uiText("ui.nGUIUnitsPastPhoneWidth").replace("{n}", String(excess)) : undefined}
    onContextMenu={control.type === "input_panel" ? event => event.preventDefault() : undefined}
    ref={port}
    className={className + extra + (port ? " preview-game-port" : "") + (isLabel ? " json-ui-label" : "") + (maskReel ? " preview-lottery-reel" : "")} data-ui-control={name} data-texture={textureKey}
    style={{ ...style, ...slideAnimation(control),
      ...(maskReel ? { "--lottery-fade-width": `${fadeWidth}px` } : {}),
      color: control.color && `rgb(${control.color.map((channel) => channel * 255).join(" ")})`,
      textAlign: control.text_alignment === "center" || control.text_alignment === "right" ? control.text_alignment : undefined,
      textShadow: control.shadow ? "1px 1px 0 rgba(0, 0, 0, 0.85)" : undefined,
      outline: excess > 0 ? "1px solid var(--game-overflow)" : undefined,
      height: name === "description" ? "auto" : style.height,
      ...(name === "page_layer" ? { zIndex: "auto" } : {}),
      pointerEvents: name.startsWith("custom_bg") ? "none" : canScroll || descScroll || control.type === "input_panel" ? "auto" : undefined,
      overflow: horizontal ? "auto" : canScroll || descScroll ? "hidden auto" : isLabel ? (control.allow_clipping === false ? "visible" : "hidden") : control.clips_children ? "hidden" : undefined,
      ...(isLabel ? { fontSize: 8 * fontScale, lineHeight: signLine ? `${10 * fontScale}px` : fontScale < 0.7 ? `${Math.max(6, Math.round(10 * fontScale))}px` : control.font_scale_factor && !scene.paperBoard ? "9px" : "10px", margin: 0, padding: 0 } : {}),
      backgroundColor: textureKey === OVERLAY_TEXTURE || scene.editor && textureKey === "textures/tzgq/chest_panel_shade" ? "var(--game-ground)" : undefined }}>
    {texture ? <PreviewTexture textureKey={textureKey} texture={texture} width={rect.width} height={rect.height} tiled={control.tiled} color={color} crop={Array.isArray(control.uv) && Array.isArray(control.uv_size) ? { x: Number(control.uv[0]), y: Number(control.uv[1]), width: Number(control.uv_size[0]), height: Number(control.uv_size[1]) } : undefined}
      flip={flipBook(control)} /> :
      fallback && <img src={fallback} width={rect.width} height={rect.height} alt="" />}
    {isLabel && <div className="json-ui-label-text" title={label && stripFormatting(label)} style={{
      whiteSpace: wraps ? "pre-wrap" : "nowrap",
      overflowWrap: wraps ? "anywhere" : undefined,
      overflow: !wraps && control.allow_clipping !== false ? "hidden" : undefined,
      textOverflow: !wraps && control.allow_clipping !== false ? "ellipsis" : undefined,
      ...(about ? { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.floor(rect.height / (10 * fontScale) + 0.01), overflow: "hidden" } : {}),
    }}>{label && <McText text={label} />}</div>}
    {name === "structure_art" ? <StructurePictures control={control} scene={scene} /> : null}
    {/^recipe_\d+$/.test(name) ? <RecipePictures control={control} scene={scene} /> : null}
    {canScroll ? <div className="preview-scroll-extent" style={{
      position: "relative", height: scene.full ? Math.max(rect.height, scene.pageSize.height) : scene.pageSize.height, pointerEvents: "none",
      width: scene.full ? rect.width : horizontal ? scene.pageSize.width : Math.min(rect.width, scene.pageSize.width),
      overflow: scene.phoneTarget && scene.pageSize.width > rect.width ? "clip" : undefined,
    }}>
      {fixed.map(group => {
        const [id, image] = Object.entries(group)[0];
        const z = Math.max(0, (image.layer ?? 0) - pagePanelLayer(scrollPort));
        return <div key={id} style={{ position: "sticky", top: 0, left: 0, width: rect.width, height: 0, zIndex: z, pointerEvents: "none" }}>
          <div style={{ position: "absolute", width: rect.width, height: rect.height, overflow: "hidden" }}>
            {drawControl(id, image, rect, scene, slot)}
          </div>
        </div>;
      })}
      {drawChildren(moving, scene.full ? { ...rect, height: Math.max(rect.height, scene.pageSize.height) } : rect, scene, slot)}
    </div> : name === "structure_art" || name === "page_layer" && scene.editor ? null : drawChildren(/^recipe_\d+$/.test(name)
      ? { ...control, controls: control.controls?.filter(group => !isRecipePicture(group)) } : control, rect, scene, slot)}
    {boardList}
    {name === "graph" && scene.editor && <div style={{ position: "absolute", inset: 0, zIndex: 2, pointerEvents: "auto" }}>{scene.editor}</div>}

  </div>;
  const hotspot = scene.hotspots?.[name];
  if (hotspot) {
    const { place, caption, until, at } = hotspot;
    const width = hotspot.width ?? (until ? rect.width + 47 : rect.width);
    return <Fragment key={key}>
      {element()}
      <button type="button" className={"detail-hotspot board-hotspot" + (caption ? " board-missing" : "")} aria-label={hotspot.label} title={hotspot.label}
        data-place={place} aria-haspopup="dialog" aria-expanded={hotspot.expanded} onClick={event => hotspot.open(event.currentTarget)}
        style={{ position: "absolute", zIndex: 30, left: place === "right" ? rect.x + rect.width : rect.x, top: place === "above" ? rect.y - rect.height - 3 : rect.y, width, height: rect.height, ...(at ? { left: at.x, top: at.y, width: at.width, height: at.height } : {}) }}>{caption}</button>
    </Fragment>;
  }
  const rendered = !canScroll && !descScroll ? element() : <PreviewScroll key={key} style={style}
    horizontal={horizontal} thickness={flowPort ? 2 : name === "description_scroll" || name === "related_scroll" ? 5 : name === "chapter_port" ? 4 : 8}
    texture={scene.textures.get(scene.scrollThumb?.texture ?? "")} alpha={scene.scrollThumb?.alpha}>
    {element}
  </PreviewScroll>;
  // Keep diagnostics outside both graph and graph_port, including on tall pages.
  if (!previewGraph || !scene.phoneTarget || scene.pageSize.width <= rect.width) return rendered;
  return <Fragment key={key}>
    {rendered}
    <div className="phone-preview-overflow" style={{
      left: rect.x + rect.width, top: rect.y, width: scene.pageSize.width - rect.width, height: rect.height,
    }}>
      <span>{uiText("ui.phoneViewWidthWidth").replace("{width}", String(rect.width))}</span>
    </div>
  </Fragment>;
}

const isRecipePicture = (group: Record<string, UiControl>) => Object.entries(group).some(([key, child]) => child.type === "image" && /^(?:picture|item_)/.test(key));

/** The station and its items as one picture; see LayeredPicture. */
/** Blocks lie in slots, whose data names them here. */
function StructurePictures({ control, scene }: { control: UiControl; scene: Scene }) {
  const layer = useBlockLayer();
  return <LayeredPicture width={Number(control.size?.[0])} height={Number(control.size?.[1])} layers={(control.controls ?? []).flatMap(group => Object.values(group)).flatMap(block => {
    const id = scene.slots[Number(block.collection_index) - 1]?.data;
    return id ? [layer(id, Number(block.offset?.[0]), Number(block.offset?.[1]), Number(block.size?.[0]))] : [];
  })} />;
}
function RecipePictures({ control, scene }: { control: UiControl; scene: Scene }) {
  const animate = useEditor(state => state.animateIconSequences);
  const pictures = control.controls?.filter(isRecipePicture).flatMap(group => Object.values(group)) ?? [];
  const frame = useIconFrame(animate && pictures.some(child => flipBook(child)));
  return <LayeredPicture width={Number(control.size?.[0])} height={Number(control.size?.[1])} layers={pictures.map(child => {
    const url = child.texture && (scene.textures.get(child.texture)?.url ?? vanillaTextureUrl(child.texture));
    const flip = flipBook(child);
    return { url: url || "", x: Number(child.offset?.[0] ?? 0), y: Number(child.offset?.[1] ?? 0), width: Number(child.size?.[0]), height: Number(child.size?.[1]),
      ...(flip ? { crop: { x: frame % flip.count * flip.size, size: flip.size } } : {}) };
  })} />;
}

/**
 * Texture a #texture binding picks from slot data: edges use the whole text; lottery cells split it into a
 * fixed-length frame path ('%.Ns' * text) and the icon path after it.
 */
function boundTexture(source: string | undefined, slot: { data?: string; texture?: string } | undefined) {
  if (source === STATUS_BADGE_TEXTURE) return `${STATUS_BADGE_PREFIX}${slot?.data?.[0] ?? "n"}`;
  if (source === RELATED_TEXTURE) return RELATED_ICON + (slot?.data?.[0] ?? "n");
  if (source === JOURNAL_BAR_TEXTURE) return JOURNAL_BAR + (slot?.data?.[0] ?? "a");
  if (source === NODE_FRAME_TEXTURE) return slot?.data?.slice(2);
  if (source?.endsWith(" + '_backing')")) return slot?.data?.replace(/_no_chains$/, "_backing");
  const prefix = source && /'%\.(\d+)s' \*/.exec(source);
  if (!prefix || !slot?.data) return slot?.texture ?? slot?.data;
  const length = Number(prefix[1]);
  return source!.startsWith("('%.") ? slot.data.slice(0, length) : slot.data.slice(length);
}

/** The text a sign builds from its slot: a language key for the bounty in it, or the slot's own key or value. */
function signText(control: UiControl, data: string, text: (key: string) => string) {
  const source = control.bindings?.find(binding => binding.target_property_name === "#text")?.source_property_name ?? "";
  const part = /^\(\('tzgq\.bounty\.sign\.' .* \+ '\.(name|about|rarity|foot)'\)$/.exec(source)?.[1];
  if (part) {
    const id = /\|offer:([^|]+)\|/.exec(data)?.[1];
    return id ? text(signKey(id, part as "name")) : "";
  }
  return data.startsWith("tzgq.") ? text(data) : undefined;
}

/** Mirrors signTime and timed in the behavior pack's chest.js. */
const signTime = (ms: number) => formatCooldown(ms).replace(/(h \d+m) \d+s$/, "$1");
const timed = (text: string) => ({ status: "time", clock: `|clock:${[...text].reduce((width, char) => width + (char === " " ? 4 : 6), 0)}|`, text });
const signMarks = ({ status, clock }: { status?: string; clock?: string }) => (clock ?? (status ? `|badged||st:${status}|` : "")) + (clock || !status ? "|plain|" : "");

/** What the script writes in the corner of a sign. The simulation has no progress of its own, so an accepted bounty shows none. */
function signStatus({ offer, status, deadline }: { offer: Bounty; status: "offered" | "active" | "ready" | "failed"; deadline?: number }, now: number): { status?: string; clock?: string; text?: string } {
  if (status === "failed") return { status: "failed", text: "tzgq.ui.bounty_timed_out" };
  if (status === "ready") return { status: "ready", text: "tzgq.ui.bounty_claim_now" };
  if (status === "offered") return offer.timeLimitMinutes ? timed(signTime(offer.timeLimitMinutes * 60000).replace(/ 0s$/, "")) : {};
  if (deadline !== undefined) return timed(signTime(deadline - now));
  const [only] = offer.conditions;
  return { text: `0/${offer.conditions.length > 1 ? offer.conditions.length : "count" in only ? only.count ?? 1 : 1}` };
}

/** The lottery's idle strip: a looping offset animation ("@chest.tzgq_lot_slide_<cells>", one cell of 34 a second). */
function slideAnimation(control: UiControl): CSSProperties | undefined {
  const anim = Array.isArray(control.anims) ? control.anims.find(name => /^@chest\.tzgq_lot_slide_\d+$/.test(String(name))) : undefined;
  if (!anim) return undefined;
  const cells = Number(/(\d+)$/.exec(String(anim))![1]);
  return { ["--tzgq-slide" as string]: `${-cells * 34}px`, animation: `tzgq-lot-slide ${cells}s linear infinite` };
}

/** A strip image driven by a flip_book uv animation ("@chest.tzgq_flip_<frames>_<size>"). */
function flipBook(control: UiControl): { count: number; size: number } | undefined {
  const match = typeof control.uv === "string" ? /^@chest\.tzgq_flip_(\d+)_(\d+)$/.exec(control.uv) : null;
  return match ? { count: Number(match[1]), size: Number(match[2]) } : undefined;
}

/**
 * Evaluates the #visible expressions the exporter writes (tag tests joined by not / and) against slot data.
 * Anything else (toggle states, view properties) is unknown and counts as visible.
 */
function previewVisible(expression: string, data: string): boolean {
  return evaluateVisible(expression, data) !== false;
}

function evaluateVisible(expression: string, data: string): boolean | undefined {
  let value = expression.trim();
  while (value.startsWith("(") && value.endsWith(")")) {
    let depth = 0;
    let wraps = true;
    for (let i = 0; i < value.length - 1; i++) {
      if (value[i] === "(") depth++;
      if (value[i] === ")") depth--;
      if (depth === 0) { wraps = false; break; }
    }
    if (!wraps) break;
    value = value.slice(1, -1).trim();
  }
  if (value.startsWith("not ")) {
    const inner = evaluateVisible(value.slice(4), data);
    return inner === undefined ? undefined : !inner;
  }
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === "(") depth++;
    else if (value[i] === ")") depth--;
    else if (depth === 0 && value.startsWith(" and ", i)) {
      const left = evaluateVisible(value.slice(0, i), data);
      const right = evaluateVisible(value.slice(i + 5), data);
      return left === false || right === false ? false : left === undefined || right === undefined ? undefined : true;
    }
  }
  const tag = /^\(#hover_text - '([^']+)'\) = #hover_text$/.exec(value)?.[1];
  if (tag !== undefined) return !data.includes(tag);
  const exact = / = '([^']+)'$/.exec(value)?.[1];
  return exact === undefined ? undefined : exact === data;
}

const FRAME_INDICES = Array.from({ length: 64 }, (_, index) => String(index));

function PreviewTexture({ textureKey, texture, flip, ...props }: ComponentProps<typeof UiTexture> & { textureKey?: string; flip?: { count: number; size: number } }) {
  const animate = useEditor(state => state.animateIconSequences);
  const entity = textureKey?.match(/^(?:textures\/tzgq\/(?:icons|strips)\/(?:entity_)?|editor:icon\/minecraft:)((?:zombie_)?villager_v2)$/)?.[1];
  const url = useAnimatedEntityIcon(texture.url, entity ? `minecraft:${entity}` : undefined,
    Boolean(textureKey?.startsWith("textures/tzgq/icons/") || textureKey?.startsWith("textures/tzgq/strips/")));
  // Villager strips are swapped for editor art above; other strips show one frame at a time.
  const frames = flip && !entity ? FRAME_INDICES.slice(0, flip.count) : [];
  const frame = Number(useAnimatedIconSequence(frames, animate) ?? 0);
  const crop = flip && !entity ? { x: frame * flip.size, y: 0, width: flip.size, height: flip.size } : props.crop;
  return <UiTexture texture={url && url !== texture.url ? { ...texture, url } : texture} {...props} crop={crop} />;
}

function readJson<T>(files: Map<string, Uint8Array>, path: string): T | undefined {
  const bytes = files.get(path);
  return bytes ? JSON.parse(new TextDecoder().decode(bytes)) as T : undefined;
}

// Resolve the intrinsic and stacked dimensions emitted by journalDetails.
// The JSON UI remains the source of every control, binding and position.
function layoutPaperControl(control: UiControl, parent: Rect, scene: Scene): UiControl {
  const size = control.size;
  const measure = (item: UiControl) => {
    const [w, h] = item.size ?? ["100%", "100%"];
    if (item.type === "label" && (w === "default" || h === "default")) {
      const caption = item.localize ? scene.text(item.text ?? "") : item.text ?? "";
      return {         ...item, size: [w === "default" ? textWidth(caption) + 1 : w,
        h === "default" ? 10 * wrapTooltipText(caption, parent.width).split("\n").length : h] as [string | number, string | number]       };
    }
    return item;
  };
  if (size?.[1] === "100%cm") {
    const height = Math.max(0, ...(control.controls ?? []).flatMap(group => Object.values(group).map(child => {
      const expression = child.bindings?.find(b => b.target_property_name === "#visible")?.source_property_name;
      return expression && !previewVisible(expression, scene.slots[Number(child.collection_index) - 1]?.data ?? "") ? 0 : Number(child.size?.[1]) || 0;
    })));
    return { ...control, size: [size[0], height] };
  }
  if (control.type === "stack_panel") {
    const horizontal = control.orientation === "horizontal";
    const axis = horizontal ? 0 : 1;
    const entries = (control.controls ?? []).flatMap(group => Object.entries(group)).flatMap(([key, item]) => {
      const expression = item.bindings?.find(b => b.target_property_name === "#visible")?.source_property_name;
      if (expression && !previewVisible(expression, scene.slots[Number(item.collection_index) - 1]?.data ?? "")) return [];
      return [{ key, item: layoutPaperControl(item, parent, scene) }];
    });
    const remaining = parent.width - entries.reduce((total, { item }) => total + (Number(item.size?.[axis]) || 0), 0);
    let offset = 0;
    const controls = entries.map(({ key, item }) => {
      const extent = item.size?.[axis] === "fill" ? remaining : Number(item.size?.[axis]) || 0;
      const placed: UiControl = {         ...item, anchor_from: "top_left", anchor_to: "top_left",
        size: horizontal ? [extent, item.size?.[1] ?? 10] : [item.size?.[0] ?? "100%", extent],
        offset: horizontal ? [offset, 0] : [0, offset]       };
      offset += extent;
      return { [key]: placed };
    });
    return { ...control, type: "panel", controls, ...(!horizontal && { anchor_from: "top_left", anchor_to: "top_left", size: ["100%", offset] as [string, number] }) };
  }
  if (control.controls?.some(group => group.border?.size?.[0] === "100%sm + 8px")) {
    const caption = control.controls.find(g => g.caption)!.caption;
    const width = textWidth(scene.text(caption.text!)) + 1;
    return {       ...control, controls: control.controls.map((group): Record<string, UiControl> => group.border ?
      { border: { ...group.border, size: [width + 8, 16] } } : { caption: { ...caption, size: [width, 10] } })     };
  }
  return measure(control);
}
