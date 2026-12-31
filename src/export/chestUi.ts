import { backdropPage } from "./backdropUi";
import type { CanvasBlock } from "../skin/backdrop";
import { glassPage, GLASS_SCREEN_ALPHA, type ShellHole } from "./glass";
import { recipeContentName, recipeDetailContent } from "./recipeUi";
import { relatedControls, relatedStart } from "./relatedUi";
import { RECIPE_WIDTH } from "./recipeText";
import type { Stations } from "../schema/recipe";
import { hasPictures } from "../schema/questStructures";
import { journalDetails } from "./journalDetailUi";
import { boardRowsName, journalUi, journalFlowPages, type JournalLines } from "./journalUi";
import { pageHeadingKey, pageHintKey } from "./pageTitles";
import { subtractAll } from "./uiExpression";
import { compactLayers, pagePanelLayer } from "./uiLayers";
import { uiText } from "../i18n/messages";
import { carouselKey, questCarousel } from "../schema/anyOf";
import { clipLayer, fullFixedLayer } from "./clipLayer";
import { nodeReleaseKey } from "./releaseIcons";
import { BTB_CHECK, BTB_CLOSE, BTB_ERROR, btbTexture } from "../skin/btb";
import { darkSkin, type SkinId } from "../skin/frames";
import { DARK_TITLE, HOVER_EDGE_INCOMING, HOVER_EDGE_OUTGOING, LIGHT_HEADING, type BookColors } from "../skin/colors";
import { paintBook } from "./bookColors";
import { BLUEPRINT_HEAD, BLUEPRINT_SIDE, BLUEPRINT_TOOL, BLUEPRINT_TOOLS, type BlueprintTool } from "../skin/blueprint";
import { blueprintBook, blueprintDialogs, toolHighlight, toolIcon, toolIconY, toolName, toolY } from "./blueprintUi";
import { SIDEBAR_MARKER_WIDTH, SIDEBAR_NAME_SCALE, SIDEBAR_ROW, sidebarKey } from "./sidebarText";
import { modalButtons, selectedSeriesKey, type BookModal } from "./bookModals";
import { PANEL_TEXTURES } from "../skin/frames";
import { BLUEPRINT_WIDTH, BOOK_EXTRA_HEIGHT, BOOK_SIDEBAR_WIDTH, backgroundArea, bookFitSize, bookSize, canvasViewport, pageInset, projectBook } from "../editor/canvasFit";
import { factorChestDetails } from "./chestTemplates";
import type { LangPack } from "../schema/lang";
import { CANVAS_X, CANVAS_Y } from "../editor/geometry";
import { resolveForeground } from "../skin/vanilla-icons";
import { EDITED_CONTENT, editedAboutContent } from "./editedUi";
import { RELATED_CONTENT, DETAIL_DESC_CONTENT, DETAIL_SHARED_OVERLAY, DETAIL_SHARED_UNDERLAY, detailDescContentTemplate, lotterySlideAnimations, fullScreenOverlay, hasTag, overlayShield, questDetailUi, scrollBlocker, sharedDetailLayers } from "./detailUi";
import { flipBookAnimation, resolveIconControl, type IconStripRegistry, type UsedFlipAnimations } from "./iconSequence";
import { codesPage } from "./codesUi";
import type { BuiltPage } from "./layout";
import { PIN_START, FRAME_PREFIX, LOCKED, NO_TEAM_MODAL, OVERLAY_MARKER } from "./contract";
import { NODE_FRAME_TEXTURE, NORMALIZED_HOVER as normalized, STATUS_BADGE_PREFIX, STATUS_BADGE_TEXTURE } from "./statusBadge";
import type { UiBinding, UiControl } from "./jsonUi";
import { bountyBoardUi, bountyMetadataStart } from "./bountyUi";
import { bountySignsUi, signBoard, signsContent } from "./bountySigns";
import { bountyDetailUi } from "./detailUi";
import { boardControl, BOUNTY_PAGE, bountyDetailId, bountyQuest, BOUNTY_CAMPAIGN } from "../schema/bounty";
import type { BountyBoard } from "../schema/quest";
import { DETAIL_SLOTS } from "./detailUi";

const COLLECTION = "container_items";
const details = { binding_type: "collection_details", binding_collection_name: COLLECTION, binding_condition: "once" };
const hover = { binding_type: "collection", binding_collection_name: COLLECTION, binding_name: "#hover_text" };
const bind = (source_property_name: string, target_property_name: string): UiBinding => ({
  binding_type: "view", source_property_name, target_property_name,
});
const box = (offset: NonNullable<UiControl["offset"]>, size: NonNullable<UiControl["size"]>, layer = 0): UiControl => ({
  offset, size, layer, anchor_from: "top_left", anchor_to: "top_left",
});
const image = (texture: string, offset: NonNullable<UiControl["offset"]>, size: NonNullable<UiControl["size"]>, layer = 0): UiControl => ({
  ...box(offset, size, layer), type: "image", texture,
});
const statusBadge = (slot: number, offset: [number, number], size: number, layer: number): UiControl => ({
  ...image(`${STATUS_BADGE_PREFIX}n`, offset, [size, size], layer),
  collection_index: slot,
  // Clicking an action can briefly clear its slot. Only read badges from tagged quest slots.
  bindings: [hover, bind(STATUS_BADGE_TEXTURE, "#texture"), bind(hasTag("|"), "#visible")],
});
const label = (text: string, offset: NonNullable<UiControl["offset"]>, size: NonNullable<UiControl["size"]>, center = false): UiControl => ({
  ...box(offset, size, 4), type: "label", text, localize: true, text_alignment: center ? "center" : "left",
});
const sidebarCaption = (key: string, x: number, width: string) =>
  [{ campaign: { ...label(sidebarKey(key, "campaign", 0), [x, 1], [width, 9]), font_scale_factor: 0.8 } }];
const clickMappings = ["button.menu_select", "button.menu_ok"].map((from_button_id) => ({
  from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
}));

export const CHEST_ROOT_SIZE: NonNullable<UiControl["size"]> = ["100% - 16px", "100% - 16px"];
export const FULL_SCREEN: NonNullable<UiControl["size"]> = ["100%", "100%"];
/**
 * The compact prerequisite / follow-up list sits beside the detail's arrows. The detail body is 350×224 and
 * centred; its arrows are 16 wide at x 8 and 326, y 43. Offsets are from the screen centre.
 */
const NAV_LIST_WIDTH = 160;
const DETAIL_HALF_WIDTH = 175;
const DETAIL_HALF_HEIGHT = 112;
const NAV_LIST_LEFT_X = 8 + 16 + 2 - DETAIL_HALF_WIDTH;
const NAV_LIST_RIGHT_X = 326 - 2 - DETAIL_HALF_WIDTH;
const NAV_LIST_TOP = 43 - 2 - DETAIL_HALF_HEIGHT;
/** Hovered nodes grow their frame by this much on every side (docs/spec/ftb-parity.md §1). */
export const HOVER_GROW = 2;
/** Hover edge copies breathe between full and dim alpha with two animations that chain into each other (§2). */
export const EDGE_PULSE_OUT = "tzgq_edge_pulse_out";
export const EDGE_PULSE_IN = "tzgq_edge_pulse_in";
export function edgePulseAnimations(): Record<string, Record<string, unknown>> {
  const leg = (from: number, to: number, next: string) => ({ anim_type: "alpha", easing: "linear", from, to, duration: 0.6, next: `@chest.${next}` });
  return { [EDGE_PULSE_OUT]: leg(1, 0.35, EDGE_PULSE_IN), [EDGE_PULSE_IN]: leg(0.35, 1, EDGE_PULSE_OUT) };
}
export function btbFullscreen() {
  return { btb_fullscreen: { ...image(btbTexture("fullscreen_bg"), [0, 0], FULL_SCREEN), alpha: 0.8, keep_ratio: false } };
}

const DRAWER_RAIL_WIDTH = 12;
const FOOTER_HEIGHT = 21;
const DETAIL_BODY_HEIGHT = 224;
/** The line above the detail's footer; everything from here down belongs to the footer. */
const DETAIL_FOOTER_LINE = 195;

const DRAWER_OPEN_CONTROL = "btb_drawer_toggle";
const DRAWER_CLOSE_CONTROL = "btb_drawer_toggle_close";

function drawerVisibility(open: boolean): UiBinding {
  return {
    ...bind(open ? "#toggle_state" : "(not #toggle_state)", "#visible"),
    source_control_name: DRAWER_OPEN_CONTROL, resolve_sibling_scope: true,
  };
}

type Book = ReturnType<typeof projectBook>;
type Frame = { width: number; height: number };
const isFull = (book: Book) => book.target.kind === "full";
/** A length that grows with a full-screen frame; the other targets keep the number. */
const grow = (book: Book, frame: number, value: number): number | string =>
  !isFull(book) ? value : value === frame ? "100%" : `100% - ${frame - value}px`;
/** Every skin but Blueprint leaves this much of the screen around a full-screen book. */
const screenMargin = (skin: SkinId) => skin === "blueprint" ? 0 : 8;
/** The size of everything that covers the whole frame. The default skin's data root already leaves the margin of 8. */
const frameSize = (book: Book, frame: Frame, skin: SkinId): NonNullable<UiControl["size"]> =>
  !isFull(book) ? [frame.width, frame.height] : skin === "btb" ? ["100% - 16px", "100% - 16px"] : FULL_SCREEN;

/**
 * A detail is taller than the screen of a phone at 100%. In a full-screen book it shrinks to the screen: the
 * description gives up the space, and the footer stays at the bottom.
 */
function fitDetail(layer: UiControl) {
  const body = layer.controls!.find(group => group.body)!.body;
  const [width, height] = body.size as [number, number];
  body.size = [width, "100% - 4px"];
  body.max_size = [width, height];
  for (const group of body.controls!) for (const control of Object.values(group)) {
    if (!Array.isArray(control.offset) || control.anchor_from !== "top_left") continue;
    const [x, y] = control.offset, [w, h] = control.size ?? [];
    if (typeof y !== "number" || typeof h !== "number") continue;
    if (y >= DETAIL_FOOTER_LINE) control.offset = [x, `100% - ${height - y}px`];
    else if (y + h >= DETAIL_FOOTER_LINE - 4) control.size = [w!, `100% - ${height - h}px`];
  }
}

function drawerToggles(book: Book, frame: number, width: number, inset: number, top: number): Record<string, UiControl>[] {
  const middle = top + (book.height - 16) / 2;
  const shift = middle - frame / 2;
  const y = isFull(book) ? `50% ${shift < 0 ? "-" : "+"} ${Math.abs(shift)}px` : middle;
  return [false, true].map<Record<string, UiControl>>(closes => {
    const name = closes ? DRAWER_CLOSE_CONTROL : DRAWER_OPEN_CONTROL;
    const thumb = image(btbTexture(closes ? "drawer_toggle_close" : "drawer_toggle_open"), [0, 0], [8, 16]);
    const toggle: UiControl = {
      ...box([closes ? inset + width : inset + 2, y], [8, 16], 32),
      type: "toggle", toggle_name: "btb_drawer", radio_toggle_group: true,
      toggle_group_default_selected: 0, toggle_group_forced_index: closes ? 0 : 1,
      toggle_default_state: closes, reset_on_focus_lost: false, focus_identifier: name, focus_magnet_enabled: true,
      focus_enabled: true, consume_hover_events: true, bindings: [closes ? drawerVisibility(true) : bind("(not #toggle_state)", "#visible")],
      checked_control: "checked", unchecked_control: "unchecked",
      checked_hover_control: "checked_hover", unchecked_hover_control: "unchecked_hover",
      button_mappings: [
        { from_button_id: "button.menu_select", to_button_id: "button.menu_select", mapping_type: "pressed" },
        { from_button_id: "button.menu_ok", to_button_id: "button.menu_ok", mapping_type: "focused" },
      ],
      controls: [{ checked: thumb }, { unchecked: thumb }, { checked_hover: thumb }, { unchecked_hover: thumb }],
    };
    return { [name]: toggle };
  });
}

const compactBook = (book: Book) => book.target.kind === "phone" || isFull(book);
function btbChromeDimensions(book: ReturnType<typeof projectBook>) {
  return compactBook(book)
    ? { inset: 4, top: 17, bottom: 4, footer: 18 }
    : { inset: 7, top: CANVAS_Y, bottom: BOOK_EXTRA_HEIGHT - CANVAS_Y - FOOTER_HEIGHT, footer: FOOTER_HEIGHT };
}

/** What a phone preview has to show: the compact BTB book is lower than the quest detail that opens over it. */
export function btbPhoneFit(book: ReturnType<typeof projectBook>) {
  const frame = btbFrame(book);
  const margin = isFull(book) ? 16 : 0;
  return { width: frame.width + margin, height: Math.max(frame.height + margin, DETAIL_BODY_HEIGHT + 4) };
}

/** Where the canvas lies in the BTB book, as distances from its edges. */
export function btbCanvasHole(book: ReturnType<typeof projectBook>): ShellHole {
  const { inset, top, bottom, footer } = btbChromeDimensions(book);
  return { left: inset + DRAWER_RAIL_WIDTH, top, right: inset, bottom: footer + bottom };
}

export function btbFrame(book: ReturnType<typeof projectBook>) {
  const chrome = btbChromeDimensions(book);
  return { width: book.width + chrome.inset * 2 + DRAWER_RAIL_WIDTH,
    height: book.height + chrome.top + chrome.footer + chrome.bottom };
}

function blueprintFrame(book: Book): Frame {
  return { width: book.width + BLUEPRINT_WIDTH, height: book.height };
}
const skinFrame = (book: Book, skin: SkinId): Frame =>
  skin === "blueprint" ? blueprintFrame(book) : skin === "btb" ? btbFrame(book) : bookSize(book);
/** What surrounds the canvas; `left` is where it starts. */
function skinChrome(book: Book, skin: SkinId): { inset: number; top: number; footer: number; left: number } {
  if (skin === "blueprint") return { inset: 0, top: 0, footer: 0, left: BLUEPRINT_SIDE };
  if (skin === "btb") {
    const chrome = btbChromeDimensions(book);
    return { ...chrome, left: chrome.inset + DRAWER_RAIL_WIDTH };
  }
  return { inset: 7, top: CANVAS_Y, footer: FOOTER_HEIGHT, left: 7 + BOOK_SIDEBAR_WIDTH };
}

/** What the editor's phone canvas has to show of the book. */
export function phoneFit(book: Book, skin: SkinId): Frame {
  if (skin === "btb") return btbPhoneFit(book);
  if (skin !== "blueprint") return bookFitSize(book);
  const frame = blueprintFrame(book);
  // The line around a book of a fixed size lies outside its frame.
  return isFull(book) ? frame : { width: frame.width + 2, height: Math.max(frame.height + 2, DETAIL_BODY_HEIGHT + 4) };
}

const CHAPTER_ROW = SIDEBAR_ROW;
/** Rows start right below the one-line campaign caption. */
const SIDEBAR_TOP = 12;
/** Where the Blueprint chapter list starts, and what it leaves free with the margin below it. */
const BLUEPRINT_SIDEBAR_TOP = 7;
const sidebarHeight = (frame: Frame, skin: SkinId) => frame.height - (skin === "blueprint" ? BLUEPRINT_SIDEBAR_TOP + 3 : 31);
export const campaignTag = (campaignId: string) => `|camp:${campaignId}|`;
export const sidebarRowTag = (row: number) => `|y:${String(row).padStart(2, "0")}|`;
/** Tags the script adds to sidebar slots; the progress label strips them. */

/**
 * Chapter list beside the graph (docs/spec/chapter-sidebar.md). The script tells every visible entry which
 * row it lands on (`|y:NN|`); each entry has a copy at every row it could land on and only the matching copy
 * shows, so hidden chapters and folded groups leave no gap. JSON UI keeps positions static: a stack panel
 * cannot read the chest collection, so this is the layout that works in game.
 * Entries occupy the same slots on every page of a campaign, so their rows are shared templates.
 */
function sidebarContent(page: BuiltPage, foreground: (id: string, questKey?: string) => string, iconStrips?: IconStripRegistry, usedAnims?: UsedFlipAnimations,
  scroll?: { height: number; contents: Record<string, UiControl> }, addonHints = false, skin: SkinId = "adrift"): UiControl {
  const blueprint = skin === "blueprint";
  // Blueprint's rows start below the line under the campaign's name.
  const first = blueprint ? BLUEPRINT_HEAD + 5 - BLUEPRINT_SIDEBAR_TOP : SIDEBAR_TOP;
  const entries = page.placed.filter(({ kind }) => kind === "chapter" || kind === "group");
  const overflow = scroll && first + entries.length * CHAPTER_ROW > scroll.height;
  const top = overflow ? 0 : first;
  // An entry lands at or below the number of always-shown entries above it, and at or above its own index;
  // copies cover just that range. Group members can fold away and chapters hidden until unlocked can vanish.
  const always = (action: typeof entries[number]) => action.kind === "group"
    ? entries.some(member => member.kind === "chapter" && member.group === action.id && !member.mayHide)
    : !action.group && !action.mayHide;
  let fixed = 0;
  const rows = entries.flatMap((action, index) => {
    const from = fixed;
    if (always(action)) fixed++;
    const row = action.kind === "group" ? groupRow(action, page)
      : actionUi(action, page, foreground, [0, 0], ["100%", CHAPTER_ROW], true, iconStrips, usedAnims, addonHints);
    const slot = row.collection_index;
    const template = `tzgq_tpl_sidebar_${page.campaignId}_${index}`;
    if (scroll) scroll.contents[template] ??= { ...row, collection_index: undefined, bindings: undefined };
    return Array.from({ length: index - from + 1 }, (_, offset) => from + offset).map(at => ({ [scroll ? `entry_${index}_${at}@chest.${template}` : `entry_${index}_${at}`]: {
      ...(scroll ? {} : row), offset: [0, top + at * CHAPTER_ROW], collection_index: slot,
      // hover_text starts with formatting codes (§f…), so look for the tag anywhere.
      bindings: [details, hover, bind(hasTag(sidebarRowTag(at)), "#visible")],
    } as UiControl }));
  });
  const list: UiControl = { ...box([0, 0], FULL_SCREEN, 1), type: "collection_panel", collection_name: COLLECTION, controls: rows };
  return {
    ...(blueprint ? box([4, BLUEPRINT_SIDEBAR_TOP], [BLUEPRINT_SIDE - 7, `100% - ${BLUEPRINT_SIDEBAR_TOP + 3}px`])
      : box([8, CANVAS_Y], [BOOK_SIDEBAR_WIDTH - 9, "100% - 31px"])), type: "panel", clips_children: true,
    controls: [
      ...sidebarCaption(page.campaignTitleKey, 3, "100% - 6px"),
      ...(overflow ? [{ chapter_port: chapterScroll(page, rows, scroll.contents, entries.length, blueprint ? BLUEPRINT_HEAD + 3 - BLUEPRINT_SIDEBAR_TOP : CHAPTER_ROW) }] : [{ chapter_list: list }]),
    ],
  };
}

/** Group header: ▼ / ▶ and the name; pressing it folds or unfolds the group. */
function groupRow(action: BuiltPage["placed"][number], page: BuiltPage): UiControl {
  const slot = action.index + 1;
  const titleKey = page.groupTitles?.[action.id!] ?? action.id!;
  return {
    ...box([0, 0], ["100%", CHAPTER_ROW], 3), type: "panel", collection_index: slot, bindings: [details, hover],
    controls: [{ group_row: { ...box([0, 0], FULL_SCREEN), type: "collection_panel", collection_name: COLLECTION, controls: [
      { arrow_open: { ...image("textures/tzgq/sidebar_group_open", [1, 3], [6, 6], 4), collection_index: slot,
        bindings: [hover, bind(hasTag("|group_open|"), "#visible")] } },
      { arrow_closed: { ...image("textures/tzgq/sidebar_group_closed", [1, 3], [6, 6], 4), collection_index: slot,
        bindings: [hover, bind(hasTag("|group_closed|"), "#visible")] } },
      { caption: { ...label(sidebarKey(titleKey, "group", 0), [9, 2], ["100% - 10px", 9]), font_scale_factor: SIDEBAR_NAME_SCALE } },
      { press: {
        ...box([0, 0], FULL_SCREEN, 5), type: "button", collection_index: slot, bindings: [details, hover],
        button_mappings: clickMappings, sound_name: "random.click", consume_hover_events: true, hover_control: "highlight",
        controls: [{ highlight: { ...image("textures/tzgq/start_hover", [0, 0], FULL_SCREEN, 5), alpha: 0.2 } }],
      } },
    ] } }],
  };
}

function chapterScroll(page: BuiltPage, rows: Record<string, UiControl>[], contents: Record<string, UiControl>, count = rows.length, top: number = CHAPTER_ROW): UiControl {
  const name = `sidebar_scroll_content_${page.layoutId}`;
  const height = count * CHAPTER_ROW;
  contents[name] = {
    ...box([0, 0], ["100%", height]), type: "collection_panel", collection_name: COLLECTION,
    // Rows bind their visibility (hidden chapters) through the collection, so their parent
    // must be a collection panel too.
    controls: [{ chapter_rows: { ...box([0, 0], ["100%", height]), type: "collection_panel", collection_name: COLLECTION, controls: rows } }],
  };
  return {
    ...box([0, top], ["100%", `100% - ${top}px`], 1), type: "panel", clips_children: true,
    controls: [{
      "scroll@common.scrolling_panel": {
        ...box([0, 0], FULL_SCREEN),
        $show_background: false, $scrolling_content: `chest.${name}`,
        $scroll_size: [4, "100%"], $scroll_size_touch: [4, "100%"],
        $scroll_bar_left_padding_size: [0, 0], $scroll_bar_right_padding_size: [0, 0],
        $scroll_bar_left_padding_size_touch: [0, 0], $scroll_bar_right_padding_size_touch: [0, 0],
        $scroll_bar_contained_touch: false, $view_port_size_touch: ["fill", "100%"],
        $scroll_box_visible_touch: true, $scroll_track_image_control: "common.empty_panel",
        $scroll_box_mouse_image_control: "chest.graph_scroll_thumb", $scroll_box_touch_image_control: "chest.graph_scroll_thumb",
        $scrolling_pane_size: FULL_SCREEN, $scrolling_pane_offset: [0, 0],
      },
    }],
  };
}

/** Every page of a campaign has the same sidebar slots, so one sidebar per campaign serves them all. */
function sharedSidebars(pages: BuiltPage[], book: Book, frame: Frame, foreground: (id: string, questKey?: string) => string,
  iconStrips: IconStripRegistry | undefined, usedAnims: UsedFlipAnimations, contents: Record<string, UiControl>, addonHints: boolean, skin: SkinId): Record<string, UiControl>[] {
  return [...new Map(pages.map(page => [page.campaignId, page])).values()].map(page => ({ [`sidebar_campaign_${page.campaignId}`]: {
    ...box([0, 0], frameSize(book, frame, skin), 320), anchor_from: "center", anchor_to: "center",
    type: "collection_panel", collection_name: COLLECTION, collection_index: 0,
    bindings: [details, hover, bind(hasTag(campaignTag(page.campaignId)), "#visible"), bind(`(not ${hasTag(OVERLAY_MARKER)})`, "#enabled")],
    controls: [{ sidebar_content: { ...sidebarContent(page, foreground, iconStrips, usedAnims, { height: sidebarHeight(frame, skin), contents }, addonHints, skin), layer: 3 } }],
  } }));
}

export function btbDrawer(pages: BuiltPage[], book: ReturnType<typeof projectBook>, foreground: (id: string, questKey?: string) => string, iconStrips?: IconStripRegistry, usedAnims?: UsedFlipAnimations, scrollContents?: Record<string, UiControl>, addonHints = false): Record<string, UiControl> {
  const frame = btbFrame(book);
  const { inset, top } = btbChromeDimensions(book);
  const width = Math.min(BOOK_SIDEBAR_WIDTH, book.width);
  return { btb_drawer_chrome: {
    ...box([0, 0], frameSize(book, frame, "btb"), 340),
    anchor_from: "center", anchor_to: "center", type: "collection_panel",
    collection_name: COLLECTION, collection_index: 0,
    bindings: [details, hover],
    controls: [
      { btb_drawer_rail: { ...image(btbTexture("drawer_bg"), [inset, top], [DRAWER_RAIL_WIDTH, grow(book, frame.height, book.height)], 30), keep_ratio: false, bindings: [drawerVisibility(false)] } },
      { btb_drawer: {
        ...box([inset, top], [width, grow(book, frame.height, book.height)], 31), type: "collection_panel",
        collection_name: COLLECTION, clips_children: true, bindings: [drawerVisibility(true)],
        controls: [
          { drawer_opaque: { ...image(btbTexture("drawer_opaque"), [0, 0], FULL_SCREEN), alpha: 1, keep_ratio: false } },
          { drawer_background: { ...image(btbTexture("drawer_bg"), [0, 0], FULL_SCREEN), keep_ratio: false } },
          { drawer_input_blocker: {
            ...box([0, 0], FULL_SCREEN, 1), type: "button", consume_event: true, consume_hover_events: true,
            focus_enabled: true, focus_magnet_enabled: false,
            button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
              from_button_id, to_button_id: "button.tzgq_drawer_block",
              mapping_type: from_button_id === "button.menu_ok" ? "focused" : "pressed",
              consume_event: true,
            })),
          } },
          { drawer_scroll_blocker: scrollBlocker(1) },
          // Every page of a campaign has the same sidebar slots, so one sidebar per campaign serves them all.
          ...[...new Map(pages.map(page => [page.campaignId, page])).values()].map(page => ({ [`drawer_campaign_${page.campaignId}`]: {
            ...sidebarContent(page, foreground, iconStrips, usedAnims, scrollContents && { height: book.height, contents: scrollContents }, addonHints),
            ...box([3, 0], [width - 4, "100%"], 2), // drawer_bg has a 2-unit border; keep one unit clear
            type: "collection_panel", collection_name: COLLECTION, collection_index: 0,
            bindings: [details, hover, bind(hasTag(campaignTag(page.campaignId)), "#visible")],
          } })),
        ],
      } },
      ...drawerToggles(book, frame.height, width, inset, top),
    ],
  } } satisfies Record<string, UiControl>;
}

function btbChrome(root: UiControl) {
  for (const group of root.controls ?? []) for (const [name, control] of Object.entries(group)) {
    // Dark text meant for the light default canvas turns light on BTB's dark panels.
    if (name === "heading" || name === "modal_title" || name === "prompt" || name.startsWith("lottery_text")) control.color = LIGHT_HEADING;
    if (name === "close_icon") {
      Object.assign(control, image(BTB_CLOSE, [0, 0], [15, 15], 3), { anchor_from: "center", anchor_to: "center" });
    }
    if (name === "frame" && control.texture === "textures/tzgq/start_canvas") control.texture = btbTexture("panel_bg");
    if (name === "badge_complete" || (control.texture === "textures/tzgq/start_badge_complete" && !/^condition_active_\d+_done$/.test(name))) control.texture = BTB_CHECK;
    if (name === "unavailable") {
      (control.controls ??= []).push({ error_icon: image(BTB_ERROR, [2, 4], [9, 9], 5) });
    }
    if ((name === "face" || name === "background") && control.texture === "textures/tzgq/start_hover") {
      control.texture = btbTexture("btn_default");
      delete control.alpha;
    }
    if (control.type === "button" && group.press && control.controls?.[0]?.highlight?.texture === "textures/tzgq/start_hover" &&
        root.controls?.some(item => item.face || item.background || item.close_icon)) {
      control.layer = 2;
      control.hover_control = "highlight";
      control.pressed_control = "pressed";
      control.controls = [
        { highlight: image(btbTexture("btn_hover"), [0, 0], FULL_SCREEN) },
        { pressed: image(btbTexture("btn_pressed"), [0, 0], FULL_SCREEN) },
      ];
    }
    btbChrome(control);
  }
}

export const CHEST_TITLE = "§r§0§f§d§r";
const percent = (value: number) => `${Number(value.toFixed(6))}%`;

function viewportSurfaces(height: number | string): Record<string, UiControl>[] {
  const shade = "textures/tzgq/chest_panel_shade";
  const sidebar = BOOK_SIDEBAR_WIDTH;
  return [
    { sidebar_shade: { ...image(shade, [8, 23], [sidebar, "100% - 31px"]), alpha: 0.8, keep_ratio: false } },
    { sidebar: image("textures/tzgq/start_sidebar", [0, 0], [sidebar + 8, "100%"], 1) },
    { shell: image("textures/tzgq/start_shell", [sidebar, 0], [`100% - ${sidebar}px`, height], 1) },
    { chapters: { ...label("tzgq.ui.chapters", [8, 5], [sidebar - 8, 14], true), color: [0.137, 0.137, 0.137] } },
  ];
}

export function buildChestUi(pages: BuiltPage[], uploadedIcons: ReadonlySet<string>, language: LangPack | undefined, book: ReturnType<typeof projectBook>, modals: BookModal[], modalStart: number, releaseTextures: ReadonlyMap<string, string> = new Map(), directUploads = uploadedIcons, skin: SkinId = "prototype", iconStrips?: IconStripRegistry, factor = true, boards: readonly BountyBoard[] = [], timeIcons?: { day: boolean; night: boolean }, journalLines?: JournalLines, stations?: Stations, transparency = 0, colors?: BookColors, block?: CanvasBlock, editing = false) {
  // A quest whose icon is one member of an any-of condition rotates through the same
  // carousel as that condition's detail target.
  const nodeCarousels = new Map<string, string>();
  for (const page of pages) for (const { quest } of page.details ?? []) {
    const members = questCarousel(quest);
    const strip = members && (members.kind === "icon" || !directUploads.has(quest.icon)) &&
      releaseTextures.get(carouselKey(members.kind, members.ids));
    if (strip) nodeCarousels.set(`${page.campaignId}/${quest.id}`, strip);
  }
  const foreground = (id: string, questKey?: string) => {
    const carousel = questKey ? nodeCarousels.get(questKey) : undefined;
    if (carousel) return carousel;
    if (directUploads.has(id)) return resolveForeground(id, true).texture;
    const releaseId = nodeReleaseKey(id);
    return releaseTextures.get(id) || (releaseId && releaseTextures.get(releaseId)) || resolveForeground(id, uploadedIcons.has(id)).texture;
  };
  const detailSlots = pages[0]?.detailSlots ?? DETAIL_SLOTS;
  const usedAnims: UsedFlipAnimations = new Map();
  const frame = skinFrame(book, skin);
  const outerWidth = Math.max(623, frame.width);
  const outerHeight = Math.max(332, frame.height);
  const detailViewport = {
    minX: -(outerWidth - 350) / 2 + 4,
    maxX: 350 + (outerWidth - 350) / 2 - 4,
    minY: -(outerHeight - 224) / 2 + 4,
    maxY: 224 + (outerHeight - 224) / 2 - 4,
  };
  const journal = skin === "journal";
  const paper = journal ? journalDetails(pages, language, releaseTextures, iconStrips, usedAnims, timeIcons, foreground, undefined, stations, editing) : undefined;
  const layout = paper && journalUi(pages, modalStart - detailSlots, paper.controls, undefined, 0, 0, journalLines);
  const details = journal ? [] : pages.flatMap(page => (page.details ?? []).map(({ id, quest, rivals, closable, related }) => ({
    [`tzgq_detail_${id}`]: questDetailUi(quest, id, page.detailStart!, language, releaseTextures, skin, detailViewport, iconStrips, usedAnims, false, timeIcons, { rivals, closable, related: !!related, editing }),
  })));
  const firstDetailPage = pages.find(page => page.details?.length);
  const beside = journal ? [] : pages.flatMap(page => page.details ?? []).flatMap(({ quest, related }) => related && !hasPictures(quest) ? [related] : []);
  const blocksAt = modalStart - detailSlots + (pages[0]?.blockSlot ?? 0);
  const relatedSlot = relatedStart(modalStart - detailSlots, detailSlots);
  const sharedDetail = !journal && firstDetailPage && sharedDetailLayers(firstDetailPage.detailStart!, skin, detailViewport, beside.length ? relatedSlot : undefined, editing, timeIcons);
  const detailControls = sharedDetail ? [
    { [DETAIL_SHARED_UNDERLAY]: sharedDetail.underlay },
    ...details,
    { [DETAIL_SHARED_OVERLAY]: sharedDetail.overlay },
  ] : [];
  const d = modalStart - detailSlots;
  const paperBoards = journal ? boards.map((board, index) => {
    const paper = journalDetails(board.pools.flatMap(pool => pool.bounties).map(offer => ({
      ...pages[0], detailStart: d, campaignId: BOUNTY_CAMPAIGN, related: undefined, flow: undefined,
      chapterTitleKey: "tzgq.ui.bounty_rarity_" + (offer.rarity ?? "common"),
      details: [{ id: bountyDetailId(offer.id), quest: bountyQuest(offer) }],
    })), language, releaseTextures, iconStrips, usedAnims, timeIcons, foreground, board, stations);
    return { definitions: paper.definitions, ...journalUi(pages, d, paper.controls, board, bountyMetadataStart(d, detailSlots), index) };
  }) : [];
  const bountyDetails = journal ? [] : boards.flatMap(board => board.pools.flatMap(pool => pool.bounties.map(offer => ({
    [`tzgq_bounty_detail_${bountyDetailId(offer.id)}`]:
      bountyDetailUi(offer, modalStart - detailSlots, language, releaseTextures, skin, detailViewport, iconStrips, usedAnims),
  }))));
  if (isFull(book)) for (const group of [...detailControls, ...bountyDetails]) for (const detail of Object.values(group)) fitDetail(detail);
  if (skin === "blueprint") for (const group of [...detailControls, ...bountyDetails]) for (const detail of Object.values(group)) blueprintDialogs(detail);
  if (darkSkin(skin)) for (const group of [...detailControls, ...bountyDetails]) for (const detail of Object.values(group)) btbChrome(detail);
  paintBook(detailControls, colors);
  paintBook(bountyDetails, colors);
  // Factoring shrinks the shipped file; the preview expands it again, so it skips this step.
  const templates = factor ? factorChestDetails([...details, ...bountyDetails,
    ...paperBoards.flatMap(board => board.rows.controls ?? []), ...paperBoards.map(board => board.definitions), ...(paper?.controls ?? []), ...(layout?.rows.controls ?? []), ...(paper ? [paper.definitions] : []),
  ]) : {};
  const scrollContents: Record<string, UiControl> = {};
  if (!journal) {
    const offers = boards.flatMap(board => board.pools.flatMap(pool => pool.bounties)).map(offer => ({ id: bountyDetailId(offer.id), quest: bountyQuest(offer), related: undefined }));
    for (const { id, quest, related } of [...pages.flatMap(page => page.details ?? []), ...offers]) if (hasPictures(quest)) {
      scrollContents[recipeContentName(id)] = recipeDetailContent(quest, id, { blocksAt, stations, textures: releaseTextures, strips: iconStrips, animations: usedAnims },
        related && relatedControls(relatedSlot, related, RECIPE_WIDTH, "dark"), editing ? modalStart - detailSlots : undefined);
    }
    if (editing) scrollContents[EDITED_CONTENT] = editedAboutContent(modalStart - detailSlots);
    if (beside.length) scrollContents[RELATED_CONTENT] = { ...box([0, 0], ["100%", "100%cm"]), type: "panel", controls: [{ related: {
      ...box([0, 0], [RECIPE_WIDTH, "100%c"]), type: "stack_panel", orientation: "vertical",
      controls: relatedControls(relatedSlot, { rows: Math.max(...beside.map(entry => entry.rows)), second: beside.some(entry => entry.second) }, RECIPE_WIDTH, "dark"),
    } }] };
  }
  const scrollChrome: Record<string, UiControl>[] = [];
  const addonHints = Boolean(language?.en_US["tzgq.ui.missing_addons"]);
  const pageControls = layout ? [{ tzgq_journal: layout.book }, ...journalFlowPages(pages, scrollContents, foreground, iconStrips, usedAnims)] : pages.map(page => ({ [`tzgq_page_${page.layoutId}`]: glassPage(backdropPage(pageUi(page, uploadedIcons, book, foreground, skin, scrollContents, scrollChrome, iconStrips, usedAnims, page.background, addonHints), block), transparency, skin === "btb") }));
  const sidebars = skin === "btb" || journal ? [] : sharedSidebars(pages, book, frame, foreground, iconStrips, usedAnims, scrollContents, addonHints, skin);
  const drawer = skin === "btb" ? btbDrawer(pages, book, foreground, iconStrips, usedAnims, scrollContents, addonHints) : undefined;
  if (boards.length && drawer) drawer.btb_drawer_chrome.bindings!.push(bind(`(not ${hasTag(BOUNTY_PAGE)})`, "#visible"));
  // Its own dark sheet over the screen would hide the game behind a transparent canvas.
  const drawerControl = drawer ? [...(transparency ? [] : [btbFullscreen()]), drawer] : [];
  const chrome = skinChrome(book, skin);
  const fullFrame = isFull(book) ? frameSize(book, frame, skin) : undefined;
  const bountyControls = journal ? paperBoards.map((board, index) => ({ [boardControl("tzgq_journal_board", index)]: board.book }))
    : signBoard(skin) ? boards.map((board, index) => {
      const signs = bountySignsUi(board, bountyMetadataStart(modalStart - detailSlots, detailSlots),
        { ...frame, full: fullFrame, innerX: chrome.left, innerWidth: book.width, top: chrome.top }, releaseTextures, language, index);
      scrollContents[signsContent(index)] = signs.content;
      return { [boardControl("tzgq_bounty_board", index)]: signs.root };
    })
    : boards.map((board, index) => ({ [boardControl("tzgq_bounty_board", index)]: glassPage(backdropPage(bountyBoardUi(board, skin, bountyMetadataStart(modalStart - detailSlots, detailSlots), {
    ...frame, ...chrome, full: fullFrame, innerX: chrome.left,
    innerWidth: book.width, footerY: chrome.top + book.height,
  }, language, index, releaseTextures, scrollContents), skin === "blueprint" ? block : undefined), skin === "blueprint" ? transparency : 0, false) }));
  const modalControls = modals.map((modal, index) => ({ [`tzgq_modal_${index}`]: modalUi(modal, modalStart, foreground, skin, iconStrips, usedAnims, isFull(book), editing) }));
  for (const [index, modal] of modals.entries()) {
    if (!modal.tag.startsWith("|modal:list:")) continue;
    const pinned = { ...modal, tag: modal.tag.replace("|modal:list:", "|modal:pinlist:") };
    modalControls.push({ [`tzgq_modal_pinned_${index}`]: modalUi(pinned, modalStart, foreground, skin, iconStrips, usedAnims, isFull(book), editing) });
  }
  if (!journal) for (const campaign of new Set(pages.map(page => page.campaignId))) {
    modalControls.push({ [`tzgq_pins_${campaign}`]: pinHeader(campaign, pages, modalStart, foreground, skin, iconStrips, usedAnims, isFull(book), editing) });
  }
  paintBook([...pageControls, ...sidebars, ...(drawer ? [drawer] : []), scrollContents], colors);
  const scrollThumb: UiControl = darkSkin(skin)
    ? image(btbTexture("btn_default"), [0, 0], [8, "100%"])
    : { ...image("textures/tzgq/start_hover", [0, 0], [8, "100%"]), alpha: 0.45 };
  let screen: Record<string, UiControl>[] = [
    ...drawerControl,
    ...pageControls,
    ...scrollChrome,
    ...sidebars,
    ...detailControls,
    ...bountyControls,
    ...bountyDetails,
    ...modalControls,
    ...(editing ? [{ tzgq_codes: codesPage(skin) }] : []),
  ];
  // The game shows no blocks on high layers. Books without block pictures keep the layers they had.
  if (factor && !journal && pages[0]?.blockSlot !== undefined) {
    const compact = compactLayers(screen, scrollContents);
    screen = compact.controls;
    Object.assign(scrollContents, compact.contents);
  }
  const flipAnimations = Object.fromEntries(
    [...usedAnims.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, { frameCount, frameSize }]) => [name, flipBookAnimation(frameCount, frameSize)]),
  );
  return { ...templates, ...scrollContents, ...flipAnimations,
    ...(Object.assign({}, ...paperBoards.map((board, index) => ({ [boardRowsName(index)]: board.rows, ...board.definitions }))) as Record<string, UiControl>),
    ...(layout ? { journal_rows: layout.rows, journal_scroll_thumb: layout.thumb, ...paper!.definitions } : {}),
    ...(details.length || bountyDetails.length || paper?.controls.length ? lotterySlideAnimations() : {}),
    ...(pages.some(page => page.edges.some(edge => edge.rect)) ? edgePulseAnimations() : {}),
    ...(details.length || bountyDetails.length ? { [DETAIL_DESC_CONTENT]: paintBook(detailDescContentTemplate(), colors) } : {}),
    ...(!journal && Object.keys(scrollContents).length || details.length || bountyDetails.length ? { graph_scroll_thumb: scrollThumb } : {}),
    namespace: "chest",
    small_chest_screen: {
      "$new_container_title|default": "$container_title",
      modifications: [{
        array_name: "variables", operation: "insert_back", value: [{
          requires: `($new_container_title = '${CHEST_TITLE}')`,
          $screen_content: "chest.tzgq_quest_book", $screen_bg_content: "common.screen_background",
          ...(transparency && !journal ? { $screen_background_alpha: GLASS_SCREEN_ALPHA } : {}),
        }],
      }],
    },
    tzgq_quest_book: {
      type: "screen", gamepad_cursor: true,
      ...(darkSkin(skin) || journal ? { size: FULL_SCREEN } : {}),
      button_mappings: [
        { from_button_id: "button.menu_cancel", to_button_id: "button.menu_exit", mapping_type: "global" },
        { from_button_id: "button.menu_inventory_cancel", to_button_id: "button.menu_exit", mapping_type: "global" },
      ],
      controls: [{ tzgq_data: {
        type: "collection_panel", collection_name: COLLECTION, size: darkSkin(skin) || journal ? FULL_SCREEN : CHEST_ROOT_SIZE,
        controls: screen,
      } }],
    },
  };
}

export function questButtonOutsideCanvas(action: BuiltPage["placed"][number], page: BuiltPage,
  book: ReturnType<typeof projectBook>) {
  // A full-screen canvas is as large as the screen, which the pack does not know.
  if (action.kind !== "quest" || isFull(book) || page.height > book.height) return false;
  const { x, y } = pageInset(book, page);
  return !frameFitsCanvas(action.offset[0] - CANVAS_X + x, action.offset[1] - CANVAS_Y + y, action.size, book);
}

export function frameFitsCanvas(x: number, y: number, [width, height]: readonly [number, number],
  canvas: { width: number; height: number }) {
  return x >= 0 && y >= 0 && x + width <= canvas.width && y + height <= canvas.height;
}

export function pageUi(page: BuiltPage, uploadedIcons: ReadonlySet<string>, book: ReturnType<typeof projectBook>,
  foreground = (id: string) => resolveForeground(id, uploadedIcons.has(id)).texture, skin: SkinId = "prototype", scrollContents?: Record<string, UiControl>, scrollChrome?: Record<string, UiControl>[], iconStrips?: IconStripRegistry, usedAnims?: UsedFlipAnimations, background = page.background, addonHints = false): UiControl {
  const footer = page.placed.filter(({ kind }) => !["chapter", "group", "quest", "close"].includes(kind));
  const close = page.placed.find(({ kind }) => kind === "close")!;
  const buttonWidth = 100 / footer.length;
  const minimal = skin === "btb", blueprint = skin === "blueprint";
  const frame = skinFrame(book, skin);
  const canvas = canvasViewport(book, skin);
  const inset = pageInset(canvas, page);
  const full = isFull(book);
  const compact = minimal && compactBook(book);
  const wide = (value: number) => grow(book, frame.width, value), tall = (value: number) => grow(book, frame.height, value);
  const chrome = skinChrome(book, skin);
  const canvasX = chrome.left;
  const footerControl: UiControl = blueprint ? toolRail(page, close, footer, foreground) : {
    ...box([minimal ? chrome.inset : canvasX, tall(chrome.top + book.height)], [wide(book.width + (minimal ? DRAWER_RAIL_WIDTH : 0)), chrome.footer], 3), type: "panel",
    controls: [
      ...(skin === "adrift" ? [{ footer_contrast: {
        ...image("textures/tzgq/chest_panel_shade", [0, 0], ["100%", "100%"]), alpha: 0.85,
      } }] : []),
      ...footer.map((action, index) => ({ [`action_${action.index}`]: actionUi(action, page, foreground,
        [percent(index * buttonWidth), 0], [minimal ? percent(buttonWidth) : `${percent(buttonWidth)} - 2px`, chrome.footer], true, iconStrips, usedAnims) })),
    ],
  };
  const closeControl = compact ? actionUi(close, page, foreground, [-3, 1], [15, 15], true, iconStrips, usedAnims) : actionUi(close, page, foreground, [-4, 4], close.size, true, iconStrips, usedAnims);
  if (minimal) {
    btbChrome(footerControl);
    btbChrome(closeControl);
    closeControl.layer = 33;
  }
  const chromeControls: Record<string, UiControl>[] = [
    { footer: footerControl },
    ...(blueprint ? [] : [{ [`action_${close.index}`]: { ...closeControl, anchor_from: "top_right", anchor_to: "top_right" } as UiControl }]),
  ];
  // The screen is unknown, so any page of a full-screen book may have to scroll. One that fits stays centred.
  const scrolling = full || page.height > canvas.height;
  if (scrolling && scrollChrome) {
    const viewport = { x: canvasX + canvas.border, y: chrome.top + canvas.border, width: canvas.width, height: canvas.height };
    if (full && !scrollChrome.some(group => group[FULL_SHIELD])) scrollChrome.push({ [FULL_SHIELD]: fullShield(frame, viewport, skin) });
    scrollChrome.push(...scrollInputChrome(page.layoutId, book, frame, viewport, chromeControls, skin));
  }
  const base = pagePanelLayer(scrolling, !!scrollContents);
  const layers = (page.backgroundLayers ?? (background ? [background] : [])).flatMap(bg => {
    const area = backgroundArea(book.target, skin, canvas, page, bg.scroll);
    const parts = full && bg.scroll === "fixed" ? fullFixedLayer(bg, area) : clipLayer(bg, bg.scroll === "fixed" ? canvas : page, area);
    return parts.length ? [{ bg, parts }] : [];
  });
  const under = layers.filter(({ bg }) => !bg.aboveGraph);
  // Keep every edge/action above fixed backgrounds even if the client
  // contributes no implicit layers inside its scroll view.
  const lift = Math.max(0, under.length - 1) + (under.some(({ bg }) => bg.scroll === "fixed") ? base : 0);
  const pictures = (fixed: boolean, above: boolean) => layers.filter(({ bg }) => !!bg.aboveGraph === above)
    .flatMap(({ bg, parts }, i) => {
      if ((bg.scroll === "fixed") !== fixed) return [];
      const name = bg.id && bg.id !== "legacy" ? `custom_bg_${bg.id}` : "custom_bg";
      const layer = i + (above ? lift + 16 : 0) + (fixed ? base : 0);
      return parts.map((part, index) => {
        const image: UiControl = {
          type: "image", texture: bg.texture, layer, anchor_from: "top_left", anchor_to: "top_left",
          alpha: bg.opacity, keep_ratio: false, ...part,
        };
        return { [index ? `custom_bg_part_${index}__${name}` : name]: image };
      });
    });
  const pageLayer: UiControl = {
    ...box([inset.x, inset.y], [page.width, page.height], 1),
    ...(full ? { offset: [0, 0], anchor_from: "center", anchor_to: "center" } : {}),
    type: "collection_panel", collection_name: COLLECTION, clips_children: true,
    controls: [
      ...pictures(false, false),
      ...page.edges.map((edge, index) => {
        if (!edge.rect) throw Error(uiText("error.chestUi.75", { p0: edge.texture }));
        const { x, y, width, height } = edge.rect;
        return { [`edge_${index}`]: {
          ...image(`textures/tzgq/${edge.texture}_${LOCKED}`, [x, y], [width, height], 1),
          keep_ratio: false, collection_index: page.actions.length + index + 1,
          bindings: [hover, bind(normalized, "#texture")],
        } };
      }),
      // Where lines share a stretch, the furthest progress shows: complete over active over locked.
      ...(["active", "complete"] as const).flatMap((state, order) => page.edges.flatMap((edge, index) => {
        if (!edge.rect || !edge.raised?.includes(state)) return [];
        const { x, y, width, height } = edge.rect;
        return [{ [`edge_${state}_${index}`]: {
          ...image(`textures/tzgq/${edge.texture}_${state}`, [x, y], [width, height], 2 + order),
          keep_ratio: false, collection_index: page.actions.length + index + 1,
          bindings: [hover, bind(hasTag(`${edge.texture}_${state}`), "#visible")],
        } }];
      })),
      ...page.placed.filter(({ kind }) => kind === "quest").map(action => ({
        [`action_${action.index}`]: actionUi(action, page, foreground, [
          action.offset[0] - CANVAS_X, action.offset[1] - CANVAS_Y,
        ], action.size, !questButtonOutsideCanvas(action, page, canvas), iconStrips, usedAnims),
      })),
      ...pictures(false, true),
    ],
  };
  if (lift) for (const group of pageLayer.controls!) for (const [name, child] of Object.entries(group)) {
    if (!name.startsWith("custom_bg")) child.layer = (child.layer ?? 0) + lift;
  }
  return {
    ...box([0, 0], frameSize(book, frame, skin), 2),
    anchor_from: "center", anchor_to: "center",
    type: "collection_panel", collection_name: COLLECTION,
    collection_index: 0,
    bindings: [details, hover, bind(hasTag(`page:${page.layoutId}`), "#visible"), bind(`(not ${hasTag(OVERLAY_MARKER)})`, "#enabled")],
    controls: [
      ...(blueprint ? blueprintBook(full) : minimal ? [{ shell: { ...image(btbTexture("panel_bg"), [0, 0], FULL_SCREEN, 1), keep_ratio: false } }] : viewportSurfaces(grow(book, frame.height, book.height + BOOK_EXTRA_HEIGHT))),
      ...(blueprint ? [] : [{ title: { ...label(page.pageTitleKey ? pageHeadingKey(page.layoutId) : page.chapterTitleKey, [canvasX, compact ? 2 : 5], [wide(book.width - 14), 14], true),
        ...(compact ? {
          "$btb_title_scale|default": 1,
          variables: [{ requires: "$pocket_edition", $btb_title_scale: 0.8 }],
          font_scale_factor: "$btb_title_scale",
        } : {}),
        color: minimal ? LIGHT_HEADING : DARK_TITLE } as UiControl }]),
      // The exported book shares one sidebar per campaign (sharedSidebars); only the live editing shell draws its own.
      ...(minimal || scrollChrome ? [] : [{ sidebar_content: { ...sidebarContent(page, foreground, iconStrips, usedAnims, scrollContents && { height: sidebarHeight(frame, skin), contents: scrollContents }, addonHints, skin),
        // Above the see-through column, as in the exported book.
        ...(blueprint ? { layer: 3 } : {}) } }]),
      ...(blueprint ? [] : [{ canvas_shade: {
        ...image(minimal ? btbTexture("panel_bg") : "textures/tzgq/chest_panel_shade", [canvasX, chrome.top], [wide(book.width), tall(book.height)], 1),
        ...(minimal ? {} : { alpha: 0.8 }), keep_ratio: false,
      } as UiControl }]),
      { graph: {
        ...box([canvasX + canvas.border, chrome.top + canvas.border], [wide(canvas.width), tall(canvas.height)], 2),
        type: "collection_panel", collection_name: COLLECTION, clips_children: true,
        controls: [
          ...pictures(true, false),
          scrolling ? { graph_port: canvasScroll(page, canvas, pageLayer, scrollContents) } : { page_layer: pageLayer },
          ...pictures(true, true),
        ],
      } },
      ...(scrolling && scrollChrome ? [] : chromeControls),
    ],
  };
}

/** Blueprint's strip of tools: closing, the footer's actions, and page turning at the bottom. */
function toolRail(page: BuiltPage, close: BuiltPage["placed"][number], footer: BuiltPage["placed"], foreground: (id: string) => string): UiControl {
  const captions: Partial<Record<string, string>> = { back: "switch_campaign", claim_all: "claim_all_short" };
  const tool = (action: BuiltPage["placed"][number], y: number, bottom = false): Record<string, UiControl> => {
    const control = actionUi(action, page, foreground, [0, y], [BLUEPRINT_TOOLS, action.kind === "close" ? BLUEPRINT_HEAD : BLUEPRINT_TOOL]);
    const press = control.controls!.find(group => group.press)!.press;
    const hints = press.controls![0].highlight.controls?.filter(group => Object.keys(group).some(name => name.startsWith("page_hint_"))) ?? [];
    for (const group of hints) for (const hint of Object.values(group)) {
      Object.assign(hint, { anchor_from: "top_left", anchor_to: "top_right", offset: [0, 1] });
    }
    const kind = action.kind as BlueprintTool;
    const highlight = toolHighlight(hints.length ? hints : toolName(`tzgq.ui.${captions[kind] ?? kind}`),
      // The tools at the bottom keep their names on the screen.
      bottom ? 4 : 0, toolIconY(kind));
    return { [`action_${action.index}`]: {
      ...control, ...(bottom ? { anchor_from: "bottom_left", anchor_to: "bottom_left" } : {}),
      controls: [
        ...control.controls!.filter(group => group.disabled_shade), { tool: toolIcon(kind) },
        { press: { ...press, controls: [{ highlight }] } },
      ],
    } as UiControl };
  };
  const turns = footer.filter(({ kind }) => kind === "prev" || kind === "next").reverse();
  return {
    ...box([0, 0], [BLUEPRINT_TOOLS, "100%"], 33), type: "panel", anchor_from: "top_right", anchor_to: "top_right",
    controls: [
      ...[close, ...footer.filter(action => !turns.includes(action))].map((action, index) => tool(action, toolY(index))),
      ...turns.map((action, index) => tool(action, -BLUEPRINT_TOOL * index, true)),
    ],
  };
}

/** The strips around the viewport lie in the same place on every page of a full-screen book, so all pages share them. */
const FULL_SHIELD = "scroll_shield_all";
function fullShield(frame: Frame, viewport: { x: number; y: number; width: number; height: number }, skin: SkinId): UiControl {
  // The strips cover the whole screen; the frame starts inside its margin.
  const margin = screenMargin(skin);
  const left = viewport.x + margin, top = viewport.y + margin;
  const right = frame.width - viewport.x - viewport.width + margin, bottom = frame.height - viewport.y - viewport.height + margin;
  const middle = `100% - ${top + bottom}px`;
  return {
    ...fullScreenOverlay(skin), layer: 300, type: "collection_panel", collection_name: COLLECTION, collection_index: 0,
    bindings: [details, hover, bind(hasTag("page:"), "#visible")],
    controls: [
      ...(top ? [{ scroll_shield_top: shieldStrip([0, 0], ["100%", top]) }] : []),
      ...(bottom ? [{ scroll_shield_bottom: shieldStrip([0, `100% - ${bottom}px`], ["100%", bottom]) }] : []),
      { scroll_shield_left: shieldStrip([0, top], [left, middle]) },
      { scroll_shield_right: shieldStrip([`100% - ${right}px`, top], [right, middle]) },
    ],
  };
}

const shieldStrip = (offset: NonNullable<UiControl["offset"]>, size: NonNullable<UiControl["size"]>): UiControl => ({
  ...box(offset, size), type: "input_panel", consume_hover_events: true,
  controls: [{ shield_scroll: scrollBlocker(0) }],
});

function scrollInputChrome(id: string, book: Book, frame: Frame,
  viewport: { x: number; y: number; width: number; height: number }, chrome: Record<string, UiControl>[], skin: SkinId): Record<string, UiControl>[] {
  const left = viewport.x - frame.width / 2;
  const top = viewport.y - frame.height / 2;
  const right = left + viewport.width;
  const bottom = top + viewport.height;
  const mid = (offset: number) => `50% ${offset < 0 ? "-" : "+"} ${Math.abs(offset)}px`;
  const bindings = [details, hover, bind(hasTag(`page:${id}`), "#visible")];
  return [
    ...(isFull(book) ? [] : [{ [`scroll_shield_${id}`]: {
      ...fullScreenOverlay(skin), layer: 300, type: "collection_panel", collection_name: COLLECTION, collection_index: 0, bindings,
      controls: [
        { scroll_shield_top: shieldStrip([0, 0], ["100%", mid(top)]) },
        { scroll_shield_bottom: shieldStrip([0, mid(bottom)], ["100%", mid(-bottom)]) },
        { scroll_shield_left: shieldStrip([0, mid(top)], [mid(left), viewport.height]) },
        { scroll_shield_right: shieldStrip([mid(right), mid(top)], [mid(-right), viewport.height]) },
      ],
    } }]),
    { [`scroll_chrome_${id}`]: {
      ...box([0, 0], frameSize(book, frame, skin), 320), anchor_from: "center", anchor_to: "center",
      type: "collection_panel", collection_name: COLLECTION, collection_index: 0, bindings, controls: chrome.map(group => Object.fromEntries(
        Object.entries(group).map(([name, control]) => [name, { ...control, layer: 3 }]))),
    } },
  ];
}

function canvasScroll(page: BuiltPage, book: ReturnType<typeof projectBook>, pageLayer: UiControl,
  content?: Record<string, UiControl>): UiControl {
  const full = isFull(book);
  const viewport = {
    ...box([0, 0], full ? FULL_SCREEN : [book.width, book.height], 1), type: "panel", clips_children: true,
  };
  if (!content) return { ...viewport, controls: [{ page_layer: pageLayer }] };

  const name = `graph_scroll_content_${page.layoutId}`;
  content[name] = {
    ...box([0, 0], [full ? "100%" : book.width, "100%c"]), ...(full ? { min_size: FULL_SCREEN } : {}), type: "collection_panel", collection_name: COLLECTION,
    controls: [{ page_layer: pageLayer }],
  };
  return { ...viewport, controls: [{
    "scroll@common.scrolling_panel": {
      ...box([0, 0], FULL_SCREEN),
      $show_background: false, $scrolling_content: `chest.${name}`,
      $scroll_size: [8, "100%"], $scroll_size_touch: [8, "100%"],
      $scroll_bar_left_padding_size: [0, 0], $scroll_bar_right_padding_size: [0, 0],
      $scroll_bar_left_padding_size_touch: [0, 0], $scroll_bar_right_padding_size_touch: [0, 0],
      $scroll_bar_contained_touch: false, $view_port_size_touch: ["fill", "100%"],
      $scroll_box_visible_touch: true, $scroll_track_image_control: "common.empty_panel",
      $scroll_box_mouse_image_control: "chest.graph_scroll_thumb", $scroll_box_touch_image_control: "chest.graph_scroll_thumb",
      $scrolling_pane_size: FULL_SCREEN, $scrolling_pane_offset: [0, 0],
    },
  }] };
}

function actionUi(action: BuiltPage["placed"][number], page: BuiltPage, foreground: (id: string, questKey?: string) => string, offset: NonNullable<UiControl["offset"]>, size: NonNullable<UiControl["size"]> = action.size, interactive = true, iconStrips?: IconStripRegistry, usedAnims?: UsedFlipAnimations, addonHints = false): UiControl {
  // Reuse the existing disabled shade and press binding without adding slots.
  const canDisable = action.kind === "claim_all" || (page.skippableChapter && (action.kind === "prev" || action.kind === "next"));
  const { kind, index } = action;
  const slot = index + 1;
  const controls: Record<string, UiControl>[] = [];
  const icon = action.icon ?? "book";
  const questFrame = (offset: [number, number], size: NonNullable<UiControl["size"]>, layer: number): UiControl => ({
    ...image(`textures/tzgq/${FRAME_PREFIX}${action.shape}_${LOCKED}`, offset, size, layer),
    collection_index: slot, bindings: [hover, bind(NODE_FRAME_TEXTURE, "#texture")],
  });
  if (kind === "quest") {
    // The ordinary frame stays outside the button. A button default_control disappears
    // when the client fails to return to the default state after a press and a disable.
    controls.push({ frame: questFrame([0, 0], size, 3) });
    const ratio = Number(size[0]) / 34;
    controls.push({ icon: {
      ...resolveIconControl(foreground(icon, `${page.campaignId}/${action.id}`), box([7 * ratio, 7 * ratio], [20 * ratio, 20 * ratio], 5), iconStrips, usedAnims),
      collection_index: slot, bindings: [hover, bind(`(not ${hasTag("_concealed")})`, "#visible")],
    } });
    controls.push({ secret_mark: {
      ...image("textures/tzgq/secret_mark", [0, 0], [10 * ratio, 14 * ratio], 5),
      anchor_from: "center", anchor_to: "center",
      collection_index: slot, bindings: [hover, bind(hasTag("_concealed_secret"), "#visible")],
    } });
    controls.push({ hourglass_hint: {
      ...label("tzgq.ui.hourglass", [0, Number(size[1])], [Number(size[0]), 8]),
      font_scale_factor: 0.5, color: [0.85, 0.72, 0.35],
      collection_index: slot, bindings: [hover, bind(hasTag("|hourglass|"), "#visible")],
    } });
    controls.push({ locked_shade: {
      ...image(`textures/tzgq/start_hover_${action.shape}`, [0, 0], size, 6),
      color: [0, 0, 0], alpha: 0.4, collection_index: slot, bindings: [hover, bind(hasTag("_locked"), "#visible")],
    } }, { node_status: statusBadge(slot, [21 * ratio, 3 * ratio], 10 * ratio, 7) });
  } else if (kind === "close") {
    controls.push({ close_icon: image("textures/tzgq/start_close", [6, 6], [5, 5], 3) });
  } else if (kind === "chapter") {
    // One line: icon and name; the current chapter's marker sits at the right (chapter-sidebar.md §5).
    const indent = action.group ? 5 : 0;
    controls.push({ icon: resolveIconControl(foreground(icon), box([1 + indent, 1], [10, 10], 3), iconStrips, usedAnims) });
    controls.push({ caption: { ...label(sidebarKey(page.chapterTitles[action.id!] ?? "", action.group ? "member" : "chapter", 0),
      [12 + indent, 2], [`100% - ${12 + indent + SIDEBAR_MARKER_WIDTH}px`, 9]), font_scale_factor: SIDEBAR_NAME_SCALE } });
    controls.push({ current: {
      ...image("textures/tzgq/sidebar_current", [-1, 3], [6, 6], 4), anchor_from: "top_right", anchor_to: "top_right",
      collection_index: slot, bindings: [hover, bind(hasTag("|cur|"), "#visible")],
    } }, { chapter_locked_shade: {
      ...image("textures/ui/Black", [0, 0], FULL_SCREEN, 5), alpha: 0.5, collection_index: slot,
      bindings: [hover, bind(hasTag("|chapter_locked|"), "#visible")],
    } }, { chapter_lock: {
      ...image("textures/tzgq/icon_lock", [-2, 2], [9, 8], 6), anchor_from: "top_right",
      anchor_to: "top_right", collection_index: slot, bindings: [hover, bind(hasTag("|chapter_locked|"), "#visible")],
    } }, { claim_badge: {
      ...image(`textures/tzgq/${PANEL_TEXTURES.claimable}`, [7 + indent, 5], [6, 6], 4), collection_index: slot,
      bindings: [hover, bind(hasTag("|chapter_claimable|"), "#visible")],
    } }, { done_badge: {
      ...image(`textures/tzgq/${PANEL_TEXTURES.complete}`, [7 + indent, 5], [6, 6], 4), collection_index: slot,
      bindings: [hover, bind(`((not ${hasTag("|chapter_claimable|")}) and ${hasTag("|chapter_done|")})`, "#visible")],
    } }, { new_sparkle: {
      ...image("textures/tzgq/sidebar_new", [6 + indent, -1], [7, 7], 4), collection_index: slot,
      bindings: [hover, bind(`((not ${hasTag("|chapter_claimable|")}) and ${hasTag("|new|")})`, "#visible")],
    } });
  } else {
    controls.push({ background: { ...image("textures/tzgq/start_hover", [0, 0], ["100%", "100%"], 2), alpha: 0.2 } });
    if (canDisable) controls.push({ disabled_shade: {
      ...image("textures/ui/Black", [0, 0], FULL_SCREEN, 6), alpha: 0.5, collection_index: slot,
      bindings: [hover, bind(hasTag("|batch_disabled|"), "#visible")],
    } });
    const labelKind = kind === "back" ? "switch_campaign" : kind === "claim_all" ? "claim_all_short" : kind;
    controls.push({ caption: label(`tzgq.ui.${labelKind}`, [2, 4], ["100% - 4px", 13], true) });
  }
  if (interactive) {
    const questVisibilityById = new Map([...(page.details ?? []).map(({ quest }) => [quest.id, quest.visibility] as const),
      // A line to a link that is still hidden would give it away.
      ...(page.links ?? []).map(({ id, visibility, link }) => [id, link!.hideUntilOriginal ? "hidden" as const : visibility] as const)]);
    const hoverEdges: Record<string, UiControl>[] = kind === "quest" && action.id && page.visibilityMode !== "lookahead"
      ? page.edges.flatMap((edge, edgeIndex) => {
        const rect = edge.rect;
        if (!rect || (edge.to !== action.id && edge.from !== action.id)) return [];
        if (questVisibilityById.get(edge.from) === "hidden" || questVisibilityById.get(edge.to) === "hidden") return [];
        const color: [number, number, number] = edge.to === action.id ? HOVER_EDGE_INCOMING : HOVER_EDGE_OUTGOING;
        return [{ [`hover_edge_${edgeIndex}`]: {
          ...image(`textures/tzgq/${edge.texture}_hover`, [rect.x - Number(offset[0]), rect.y - Number(offset[1])],
            [rect.width, rect.height], 0),
          keep_ratio: false, color, alpha: `@chest.${EDGE_PULSE_OUT}`,
        } }];
      }) : [];
    // Hover and pressed only overlay the grown frame and glow. The ordinary frame (layer 3) stays put.
    const grown = [-HOVER_GROW, -HOVER_GROW] as [number, number];
    const grownSize: [string, string] = [`100% + ${2 * HOVER_GROW}px`, `100% + ${2 * HOVER_GROW}px`];
    const hints = (kind === "prev" || kind === "next") && page.pageHints?.[kind];
    const highlight: UiControl = hints && hints.length ? {
      ...box([0, 0], FULL_SCREEN, 5), type: "collection_panel", collection_name: COLLECTION,
      controls: [
        { glow: { ...image("textures/tzgq/start_hover", [0, 0], FULL_SCREEN), alpha: 0.2 } },
        ...hints.map(({ index, key }) => {
          const hint: UiControl = {
            ...box([0, -17], [124, 16], 6), type: "panel", anchor_from: "top_middle", anchor_to: "top_middle",
            ...(page.skippableChapter ? { collection_index: slot, bindings: [hover, bind(hasTag(`|page:${index}|`), "#visible")] } : {}),
            controls: [
              { backdrop: { ...image("textures/ui/Black", [0, 0], FULL_SCREEN), alpha: 0.9 } },
              { page_name: { ...label(pageHintKey(key), [2, 3], [120, 12], true), font_scale_factor: 0.8 } },
            ],
          };
          return { [`page_hint_${index}`]: hint };
        }),
      ],
    } : kind === "quest" ? {
      ...box([0, 0], FULL_SCREEN, 0), type: "panel",
      controls: [
        { grown_frame: {
          ...box([0, 0], FULL_SCREEN, 2), type: "collection_panel", collection_name: COLLECTION,
          controls: [{ frame: questFrame(grown, grownSize, 0) }],
        } },
        { glow: { ...image(`textures/tzgq/start_hover_${action.shape}`, grown, grownSize, 8), alpha: 0.2 } },
        ...hoverEdges,
      ],
    } : { ...image("textures/tzgq/start_hover", [0, 0], FULL_SCREEN, 5), alpha: 0.2 };
    controls.push({ press: {
      ...box([0, 0], ["100%", "100%"], kind === "quest" ? 2 : 5), type: "button", collection_index: slot, bindings: kind === "chapter"
        ? [details, hover, bind("(not " + hasTag("|chapter_locked|") + ")", "#visible")]
        : canDisable ? [details, hover, bind("(not " + hasTag("|batch_disabled|") + ")", "#visible")]
        : kind === "quest" ? [details, hover, bind(`(not ${hasTag("_concealed")})`, "#visible")] : [details],
      button_mappings: clickMappings, sound_name: "random.click", consume_hover_events: true, hover_control: "highlight",
      ...(kind === "quest" ? { pressed_control: "highlight" } : {}),
      controls: [{ highlight }],
    } });
  }
  if (kind === "chapter" && addonHints) {
    // A missing chapter has no actionable slot. A hover-only button replaces the
    // disabled press target, keeping its explanation inside the clipped drawer.
    const names = subtractAll(normalized, `('%.7s' * ${normalized})`, "'|chapter_locked|'", "'|missing|'");
    controls.push({ addon_hint: {
      ...box([0, 0], FULL_SCREEN, 8), type: "button", collection_index: slot,
      bindings: [details, hover, bind(hasTag("|missing|"), "#visible")],
      hover_control: "notice", consume_hover_events: true, button_mappings: [],
      controls: [{ notice: {
        ...box([0, 0], FULL_SCREEN), type: "panel",
        controls: [
          { backdrop: image("textures/ui/Black", [0, 0], FULL_SCREEN, 1) },
          { reason: { ...label("tzgq.ui.missing_addons", [1, 0], ["100% - 2px", 6]), font_scale_factor: 0.6 } },
          { missing_packs: { ...label("#text", [1, 6], ["100% - 2px", 6]), font_scale_factor: 0.6,
            localize: false, collection_index: slot, bindings: [hover, bind(names, "#text")] } },
        ],
      } }],
    } });
  }
  const row: UiControl = { ...box(offset, size, 3), type: "collection_panel", collection_name: COLLECTION, controls };
  if (kind !== "chapter") return row;
  return { ...box(offset, size, 3), type: "panel", collection_index: slot,
    bindings: [details, hover, bind("(not " + hasTag("|chapter_hidden|") + ")", "#visible")],
    controls: [{ chapter_row: { ...row, offset: [0, 0], size: FULL_SCREEN, layer: 0 } }],
  };
}

/** Text after a fixed number of signs in a slot tagged |t|. The reset keeps a name that begins with a digit. */
const ownTitle = (from: number) => [hover, bind(`('\u00a7r' + (${normalized} - ('%.${from}s' * ${normalized})))`, "#text"), bind(hasTag("|t|"), "#visible")];

// One header per series, shared by every page of its chapter lists. Only the
// matching id in each of the three slots exposes its localized title and icon.
function pinHeader(campaign: string, pages: BuiltPage[], start: number, foreground: (id: string, key?: string) => string,
  skin: SkinId, strips?: IconStripRegistry, animations?: UsedFlipAnimations, tight = false, editing = false): UiControl {
  const quests = pages.filter(page => page.campaignId === campaign).flatMap(page => page.details ?? []);
  const header: UiControl = {
    type: "collection_panel", collection_name: COLLECTION, collection_index: 0, layer: 420,
    size: [250, 64], anchor_from: "center", anchor_to: "center", offset: [0, tight ? -75 : -82],
    bindings: [details, hover, bind(hasTag(`|pinned:${campaign}|`), "#visible")],
    controls: [
      { modal_title: { ...label("tzgq.ui.pinned", [10, 4], [230, 12]), color: [0.137, 0.137, 0.137] } },
      ...Array.from({ length: 3 }, (_, row) => {
        const slot = start + PIN_START + row;
        const size: [number, number] = [236, 15];
        const panel: UiControl = {
          ...box([7, 17 + 16 * row], size), type: "collection_panel", collection_name: COLLECTION,
          collection_index: slot, bindings: [details, hover, bind(`(not ${hasTag("|hidden|")})`, "#visible")],
          controls: [
            { background: { ...image("textures/tzgq/start_hover", [0, 0], size), alpha: 0.25 } },
            ...quests.map(({ quest }, index) => {
              const tag = `|pin:${quest.id}|`;
              const content: UiControl = {
                ...box([0, 0], size, 1), type: "collection_panel", collection_name: COLLECTION, collection_index: slot,
                bindings: [hover, bind(hasTag(tag), "#visible")],
                controls: [
                  { icon: resolveIconControl(foreground(quest.icon, campaign + "/" + quest.id), box([3, 1], [13, 13], 3), strips, animations) },
                  { caption: { ...label(quest.titleKey, [21, 2], [146, 12]), ...(editing ? { collection_index: slot, bindings: [hover, bind(`(not ${hasTag("|t|")})`, "#visible")] } : {}) } },
                  { progress: { ...label("#text", [168, 2], [65, 12], true), localize: false, collection_index: slot,
                    bindings: [hover, bind(subtractAll("#hover_text", `'${tag}'`), "#text"), ...(editing ? [bind(`(not ${hasTag("|t|")})`, "#visible")] : [])] } },
                ],
              };
              return { [`pin_target_${index}`]: content };
            }),
            ...(editing ? [{ own_caption: { ...label("#text", [21, 2], [212, 12]), collection_index: slot, bindings: ownTitle(48) } }] : []),
            { press: { ...box([0, 0], size, 8), type: "button", collection_index: slot, bindings: [details],
              button_mappings: clickMappings, sound_name: "random.click", consume_hover_events: true, hover_control: "highlight",
              controls: [{ highlight: { ...image("textures/tzgq/start_hover", [0, 0], size), alpha: 0.2 } }] } },
          ],
        };
        return { [`pin_row_${row}`]: panel };
      }),
    ],
  };
  if (darkSkin(skin)) btbChrome(header);
  return header;
}

function modalUi(modal: BookModal, start: number, foreground: (id: string, questKey?: string) => string, skin: SkinId, iconStrips?: IconStripRegistry, usedAnims?: UsedFlipAnimations, tight = false, editing = false): UiControl {
  // A prerequisite / follow-up list opens compact beside the detail's arrow, over the detail, without
  // dimming it; a click anywhere outside closes it (docs/spec/ftb-parity.md §3).
  const compact = modal.anchor !== undefined;
  const width = compact ? NAV_LIST_WIDTH : 250;
  const buttons = modalButtons(modal);
  const back = compact ? buttons.find(entry => entry.action.kind === "modal_close") : undefined;
  const shown = buttons.filter(entry => entry !== back);
  const footerCount = shown.length - modal.rows.length;
  // 64 units for the pinned group, eight 15-unit rows and a footer fit at 240 high. A full-screen book also
  // opens on screens of 216, where the rows move closer (tight).
  const pinned = modal.tag.startsWith("|modal:pinlist:");
  const rowStep = pinned ? tight ? 14 : 15 : compact ? 18 : 20;
  const rowTop = pinned ? tight ? 78 : 81 : compact ? 21 : 23;
  const footerY = pinned ? tight ? 191 : 203 : compact ? rowTop + modal.rows.length * rowStep + 1 : Math.max(59, 25 + modal.rows.length * 20);
  const height = pinned ? tight ? 214 : 228 : compact ? footerY + (footerCount ? 19 : 0) + 4 : footerY + 23;
  const footerWidth = Math.floor((width - 14) / Math.max(1, footerCount));
  const halfHeight = tight ? DETAIL_HALF_HEIGHT - 6 : DETAIL_HALF_HEIGHT;
  const navPlacement: UiControl = compact ? {
    anchor_from: "center", anchor_to: modal.anchor === "left" ? "top_left" : "top_right",
    offset: [modal.anchor === "left" ? NAV_LIST_LEFT_X : NAV_LIST_RIGHT_X,
      Math.max(-halfHeight, Math.min(NAV_LIST_TOP, halfHeight - height))],
  } : { anchor_from: "center", anchor_to: "center" };
  const control: UiControl = {
    ...fullScreenOverlay(skin), layer: compact ? 600 : 400, type: "collection_panel", collection_name: COLLECTION, collection_index: 0,
    bindings: [details, hover, bind(hasTag(modal.tag), "#visible")],
    controls: [
      { modal_shield: compact ? { ...overlayShield(skin), controls: overlayShield(skin).controls!.filter(group => !("dim" in group)) } : overlayShield(skin) },
      ...(back ? [{ close_outside: {
        ...box([0, 0], FULL_SCREEN, 1), type: "button", collection_index: start + back.offset, bindings: [details],
        button_mappings: clickMappings, consume_hover_events: true,
      } }] : []),
      { modal_body: {
        ...box([0, 0], [width, height], 2), type: "collection_panel", collection_name: COLLECTION,
        ...navPlacement,
        controls: [
          { frame: { ...image("textures/tzgq/start_canvas", [0, 0], ["100%", "100%"]), keep_ratio: false } },
          ...(modal.tag === NO_TEAM_MODAL ? [{ team_icon: image("textures/ui/creator_icon", [10, 6], [14, 12], 3) }] : []),
          { modal_title: { ...label(modal.title, [modal.tag === NO_TEAM_MODAL ? 28 : compact ? 7 : 10, pinned ? tight ? 64 : 66 : compact ? 5 : 6], [width - (modal.tag === NO_TEAM_MODAL ? 38 : compact ? 14 : 20), compact ? 12 : 14]), color: [0.137, 0.137, 0.137] } },
          ...(modal.body ? [{ modal_message: label(modal.body, [10, 31], [width - 20, 24]) }] : []),
          ...shown.map(({ label: caption, icon, offset, action }, index) => {
            const row = index < modal.rows.length;
            const x = row ? (compact ? 4 : 7) : 7 + (index - modal.rows.length) * footerWidth;
            const y = row ? rowTop + index * rowStep : footerY;
            const size: [number, number] = [row ? width - (compact ? 8 : 14) : footerWidth - 2, pinned && row ? rowStep : compact ? 17 : 18];
            const slot = start + offset;
            const isQuestRow = action.kind === "modal_quest";
            const isSeriesRow = action.kind === "modal_campaign" || action.kind === "modal_bounty";
            const notSecret = [hover, bind(`(not ${hasTag("|secret|")})`, "#visible")];
            const selected = hasTag("|selected|");
            const left = icon ? 21 : isQuestRow ? 8 : 2;
            const title = { ...label(caption, [left, pinned && row ? 2 : compact ? 3 : 4], [size[0] - (isQuestRow ? 38 : icon ? 28 : 4), 13], !row),
              ...(skin === "journal" ? { color: [0.23, 0.17, 0.13] as [number, number, number] } : {}) };
            const controls: Record<string, UiControl>[] = [
                { background: { ...image("textures/tzgq/start_hover", [0, 0], size), alpha: 0.25 } },
                ...(icon ? [{ icon: {
                  ...resolveIconControl(icon.startsWith("textures/") ? icon : foreground(icon), box([3, pinned ? 0 : 2], [14, 14], 3), iconStrips, usedAnims),
                  ...(isQuestRow ? { collection_index: slot, bindings: notSecret } : {}),
                } }] : []),
                { caption: {
                  ...title,
                  ...(isQuestRow ? { collection_index: slot, bindings: editing ? [hover, bind(`((not ${hasTag("|secret|")}) and (not ${hasTag("|t|")}))`, "#visible")] : notSecret } : isSeriesRow ?
                    { collection_index: slot, bindings: [hover, bind(skin === "journal"
                      ? `(not ${selected}) * (not ${hasTag("|unavailable|")})`
                      : `(not ${selected})`, "#visible")] } : {}),
                } },
                ...(isSeriesRow ? [{ selected_caption: {
                  ...title, text: selectedSeriesKey(caption),
                  ...(skin === "journal" ? { color: [91 / 255, 140 / 255, 58 / 255] as [number, number, number] } : {}),
                  collection_index: slot, bindings: [hover, bind(selected, "#visible")],
                } }] : []),
                // A name written in the game follows the state in the slot (edit/display.js).
                ...(isQuestRow && editing ? [{ own_caption: { ...title, text: "#text", collection_index: slot, bindings: ownTitle(32) } }] : []),
                ...(isQuestRow ? [
                  ...(icon ? [{ secret_icon: {
                    ...image("textures/tzgq/question_icon", [3, pinned ? 0 : 2], [14, 14], 3),
                    collection_index: slot, bindings: [hover, bind(hasTag("|secret|"), "#visible")],
                  } }] : []),
                  { secret_caption: {
                    ...label("tzgq.ui.secret_quest", [left, pinned && row ? 2 : compact ? 3 : 4], [size[0] - (compact ? 38 : 88), 13], false),
                    collection_index: slot, bindings: [hover, bind(hasTag("|secret|"), "#visible")],
                  } },
                ] : []),
                { press: {
                  ...box([0, 0], size, 5), type: "button", collection_index: slot,
                  // A locked bounty board has nothing to press. An unavailable campaign still explains why.
                  bindings: isQuestRow || action.kind === "modal_bounty"
                    ? [details, hover, bind(`(not ${hasTag(isQuestRow ? "|secret|" : "|unavailable|")})`, "#visible")] : [details],
                  button_mappings: clickMappings, sound_name: "random.click", consume_hover_events: true, hover_control: "highlight",
                  controls: [{ highlight: { ...image("textures/tzgq/start_hover", [0, 0], size), alpha: 0.2 } }],
                } },
            ];
            if (isSeriesRow) {
              controls.push({ unavailable: skin === "journal" ? {
                ...image("textures/tzgq/journal/journal_sheet", [0, 0], size, 4), keep_ratio: false,
                collection_index: slot, bindings: [hover, bind(hasTag("|unavailable|"), "#visible")],
              } : {
                ...image("textures/tzgq/chest_panel_shade", [0, 0], size, 4), alpha: 0.55, keep_ratio: false,
                collection_index: slot, bindings: [hover, bind(hasTag("|unavailable|"), "#visible")],
              } });
              if (skin === "journal") controls.push({ unavailable_caption: {
                ...title, color: [0.43, 0.37, 0.3],
                collection_index: slot, bindings: [hover, bind(hasTag("|unavailable|"), "#visible")],
              } });
            }
            if (isQuestRow) {
              const badgeSize = 10;
              const inset = Math.round((size[1] - badgeSize) / 2);
              controls.push({ row_status: statusBadge(slot, [size[0] - badgeSize - inset, inset], badgeSize, 4) });
            }
            const panel: UiControl = { ...box([x, y], size, 4), type: "collection_panel", collection_name: COLLECTION, controls };
            if (!isQuestRow) return { [`modal_button_${offset}`]: panel };
            const wrapped: UiControl = {
              ...box([x, y], size, 4), type: "panel", collection_index: slot,
              bindings: [details, hover, bind(`(not ${hasTag("|hidden|")})`, "#visible")],
              controls: [{ modal_row: { ...panel, offset: [0, 0], size: FULL_SCREEN, layer: 0 } }],
            };
            return { [`modal_button_${offset}`]: wrapped };
          }),
        ],
      } },
    ],
  };
  if (skin === "blueprint") blueprintDialogs(control);
  if (darkSkin(skin)) btbChrome(control);
  if (skin === "journal") {
    control.size = FULL_SCREEN;
    const ink: [number, number, number] = [0.23, 0.17, 0.13];
    const paper = (item: UiControl) => {
      if (item.texture === "textures/tzgq/start_canvas") item.texture = "textures/tzgq/journal/journal_sheet";
      if (item.texture === "textures/tzgq/start_hover") item.texture = "textures/tzgq/journal/journal_highlight";
      if (item.type === "label" && (!item.color || item.color.every(channel => channel >= 0.9))) item.color = ink;
      // Journal hover art is opaque paper, so text must sit above the buttons (layer 5).
      if (item.type === "label") item.layer = Math.max(item.layer ?? 0, 7);
      if (item.type === "label" && item.text === "#hover_text") {
        item.text = "#text";
        item.bindings = [...(item.bindings ?? []), bind(normalized, "#text")];
      }
      for (const group of item.controls ?? []) Object.values(group).forEach(paper);
    };
    paper(control);
    // Journal hover art is opaque, so everything in a modal row except its
    // background must sit above the press (layer 5); the locked sheet stays on top.
    const raiseRows = (item: UiControl) => {
      if (item.controls?.some(group => group.press)) for (const group of item.controls) for (const [key, child] of Object.entries(group)) {
        if (key === "background" || key === "press") continue;
        child.layer = key === "unavailable" ? 8 : key === "unavailable_caption" ? 9 : Math.max(child.layer ?? 0, 7);
      }
      for (const group of item.controls ?? []) Object.values(group).forEach(raiseRows);
    };
    raiseRows(control);
    const button = (item: UiControl) => {
      const background = item.controls?.find(group => group.background)?.background;
      if (background?.texture === "textures/tzgq/journal/journal_highlight" && item.controls?.some(group => group.press)) {
        background.texture = "textures/tzgq/journal/journal_button_default";
        background.alpha = 1;
        const press = item.controls.find(group => group.press)!.press;
        const highlight = press.controls?.find(group => group.highlight)?.highlight;
        if (highlight) {
          highlight.texture = "textures/tzgq/journal/journal_button_hover";
          highlight.alpha = 1;
        }
      }
      for (const group of item.controls ?? []) Object.values(group).forEach(button);
    };
    const body = control.controls!.find(group => group.modal_body)!.modal_body;
    button(body);
    const width = 192;
    const rows = (body.controls ?? []).filter(group => Object.keys(group)[0]?.startsWith("modal_button_"));
    const footer = rows.filter(group => {
      const item = Object.values(group)[0];
      return Number(item.offset?.[1] ?? 0) >= 40;
    });
    const list = rows.filter(group => !footer.includes(group));
    // Only the two-button confirmation is compacted. Pickers (campaign,
    // navigation lists) and single-button notices keep their own layout.
    if (list.length || footer.length !== 2) return control;
    body.anchor_from = "center";
    body.anchor_to = "center";
    body.offset = [0, 0];
    const title = body.controls?.find(group => group.modal_title)?.modal_title;
    const message = body.controls?.find(group => group.modal_message)?.modal_message;
    const text = message ?? title;
    if (title && message) title.size = [0, 0];
    if (text) {
      text.offset = [8, 8];
      text.size = [width - 16, "default"];
    }
    const listTop = 8 + 12 + 8;
    list.forEach((group, index) => {
      const item = Object.values(group)[0];
      item.offset = [8, listTop + index * 18];
      item.size = [width - 16, 16];
    });
    const height = listTop + list.length * 18 + 8 + 16 + 8;
    body.size = [width, height];
    const buttonWidth = Math.floor((width - 16 - 6 * Math.max(0, footer.length - 1)) / Math.max(1, footer.length));
    footer.forEach((group, index) => {
      const item = Object.values(group)[0];
      item.offset = [8 + index * (buttonWidth + 6), height - 24];
      item.size = [footer.length === 1 ? width - 16 : buttonWidth, 16];
    });
  }
  return control;
}
