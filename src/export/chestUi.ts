import { sidebarKey } from "./sidebarText";
import { modalButtons, type BookModal } from "./bookModals";
import { PANEL_TEXTURES } from "../skin/frames";
import { BOOK_EXTRA_HEIGHT, BOOK_SIDEBAR_WIDTH, bookSize, pageInset, projectBook } from "../editor/canvasFit";
import { factorChestDetails } from "./chestTemplates";
import type { LangPack } from "../schema/lang";
import { CANVAS_X, CANVAS_Y } from "../editor/geometry";
import { releaseIdFor, resolveForeground } from "../skin/vanilla-icons";
import { hasTag, questDetailUi } from "./detailUi";
import type { BuiltPage } from "./layout";
import { CLAIMABLE, COMPLETE, FRAME_PREFIX, LOCKED, OVERLAY_MARKER, QUEST_STATES } from "./contract";
import type { UiBinding, UiControl } from "./jsonUi";

const COLLECTION = "container_items";
const normalized = "(#hover_text - '§f' - '§o' - '§r')";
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
const label = (text: string, offset: NonNullable<UiControl["offset"]>, size: NonNullable<UiControl["size"]>, center = false): UiControl => ({
  ...box(offset, size, 4), type: "label", text, localize: true, text_alignment: center ? "center" : "left",
});
const sidebarCaption = (key: string, kind: "chapter" | "campaign", x: number, width: string) =>
  [0, 1].map(index => ({ [index ? "caption_second" : kind === "campaign" ? "campaign" : "caption"]:
    { ...label(sidebarKey(key, kind, index), [x, 1 + index * 9], [width, 9]), font_scale_factor: 0.8 } }));
const clickMappings = ["button.menu_select", "button.menu_ok"].map((from_button_id) => ({
  from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
}));

export const CHEST_ROOT_SIZE: NonNullable<UiControl["size"]> = ["100% - 16px", "100% - 16px"];
export const CHEST_TITLE = "§r§0§f§d§r";
const percent = (value: number) => `${Number(value.toFixed(6))}%`;

function viewportSurfaces(pageHeight: number): Record<string, UiControl>[] {
  const shade = "textures/tzgq/chest_panel_shade";
  const sidebar = BOOK_SIDEBAR_WIDTH;
  return [
    { sidebar_shade: { ...image(shade, [8, 23], [sidebar, "100% - 31px"]), alpha: 0.8, keep_ratio: false } },
    { sidebar: image("textures/tzgq/start_sidebar", [0, 0], [sidebar + 8, "100%"], 1) },
    { shell: image("textures/tzgq/start_shell", [sidebar, 0], [`100% - ${sidebar}px`, pageHeight + BOOK_EXTRA_HEIGHT], 1) },
    { chapters: { ...label("tzgq.ui.chapters", [8, 5], [sidebar - 8, 14], true), color: [0.137, 0.137, 0.137] } },
  ];
}

export function buildChestUi(pages: BuiltPage[], uploadedIcons: ReadonlySet<string>, language: LangPack | undefined, book: ReturnType<typeof projectBook>, modals: BookModal[], modalStart: number, releaseTextures: ReadonlyMap<string, string> = new Map(), directUploads = uploadedIcons) {
  const foreground = (id: string) => {
    if (directUploads.has(id)) return resolveForeground(id, true).texture;
    const releaseId = releaseIdFor(id);
    return (releaseId && releaseTextures.get(releaseId)) || resolveForeground(id, uploadedIcons.has(id)).texture;
  };
  const details = pages.flatMap(page => (page.details ?? []).map(({ id, quest }) => ({
    [`tzgq_detail_${id}`]: questDetailUi(quest, id, page.detailStart!, language, releaseTextures),
  })));
  const templates = factorChestDetails(details);
  return { ...templates,
    namespace: "chest",
    small_chest_screen: {
      "$new_container_title|default": "$container_title",
      modifications: [{
        array_name: "variables", operation: "insert_back", value: [{
          requires: `($new_container_title = '${CHEST_TITLE}')`,
          $screen_content: "chest.tzgq_quest_book", $screen_bg_content: "common.screen_background",
        }],
      }],
    },
    tzgq_quest_book: {
      type: "screen", gamepad_cursor: true,
      button_mappings: [
        { from_button_id: "button.menu_cancel", to_button_id: "button.menu_exit", mapping_type: "global" },
        { from_button_id: "button.menu_inventory_cancel", to_button_id: "button.menu_exit", mapping_type: "global" },
      ],
      controls: [{ tzgq_data: {
        type: "collection_panel", collection_name: COLLECTION, size: CHEST_ROOT_SIZE,
        controls: [
          ...pages.map(page => ({ [`tzgq_page_${page.layoutId}`]: pageUi(page, uploadedIcons, book, foreground) })),
          ...details,
          ...modals.map((modal, index) => ({ [`tzgq_modal_${index}`]: modalUi(modal, modalStart, foreground) })),
        ],
      } }],
    },
  };
}

export function pageUi(page: BuiltPage, uploadedIcons: ReadonlySet<string>, book: ReturnType<typeof projectBook>,
  foreground = (id: string) => resolveForeground(id, uploadedIcons.has(id)).texture): UiControl {
  const footer = page.placed.filter(({ kind }) => !["chapter", "quest", "close"].includes(kind));
  const sidebar = page.placed.filter(({ kind }) => kind === "chapter");
  const close = page.placed.find(({ kind }) => kind === "close")!;
  const buttonWidth = 100 / footer.length;
  const frame = bookSize(book, book.chapterCount);
  const inset = pageInset(book, page);
  const sidebarWidth = BOOK_SIDEBAR_WIDTH;
  const canvasX = sidebarWidth + 7;
  return {
    ...box([0, 0], [frame.width, frame.height], 2),
    anchor_from: "center", anchor_to: "center",
    type: "collection_panel", collection_name: COLLECTION,
    collection_index: 0,
    bindings: [details, hover, bind(hasTag(`page:${page.layoutId}`), "#visible"), bind(`(not ${hasTag(OVERLAY_MARKER)})`, "#enabled")],
    controls: [
      ...viewportSurfaces(book.height),
      { title: { ...label(page.chapterTitleKey, [canvasX, 5], [book.width - 14, 14], true), color: [0.137, 0.137, 0.137] } },
      { sidebar_content: {
        ...box([8, CANVAS_Y], [sidebarWidth - 9, "100% - 31px"]), type: "panel", clips_children: true,
        controls: [
          ...sidebarCaption(page.campaignTitleKey, "campaign", 3, "100% - 6px"),
          ...sidebar.map((action, index) => ({ [`action_${action.index}`]: actionUi(action, page, foreground,
            [2, 23 + index * 23], ["100% - 4px", 21]) })),
        ],
      } },
      { graph: {
        ...box([canvasX, CANVAS_Y], [book.width, book.height], 2),
        type: "collection_panel", collection_name: COLLECTION, clips_children: true,
        controls: [
          { canvas_shade: { ...image("textures/tzgq/chest_panel_shade", [0, 0], ["100%", "100%"]), alpha: 0.8, keep_ratio: false } },
          { page_layer: {
            ...box([inset.x, inset.y], [page.width, page.height], 1),
            type: "collection_panel", collection_name: COLLECTION, clips_children: true,
            controls: [
              ...page.edges.map((edge, index) => {
                if (!edge.rect) throw Error(`缺少连线贴图尺寸 ${edge.texture}`);
                const { x, y, width, height } = edge.rect;
                return { [`edge_${index}`]: {
                  ...image(`textures/tzgq/${edge.texture}_${LOCKED}`, [x, y], [width, height], 1),
                  keep_ratio: false, collection_index: page.actions.length + index + 1,
                  bindings: [hover, bind(normalized, "#texture")],
                } };
              }),
              ...page.placed.filter(({ kind }) => kind === "quest").map(action => ({
                [`action_${action.index}`]: actionUi(action, page, foreground, [
                  action.offset[0] - CANVAS_X, action.offset[1] - CANVAS_Y,
                ]),
              })),
            ],
          } },
        ],
      } },
      { footer: {
        ...box([canvasX, CANVAS_Y + book.height], [book.width, 21], 3),
        type: "panel",
        controls: footer.map((action, index) => ({ [`action_${action.index}`]: actionUi(action, page, foreground,
          [percent(index * buttonWidth), 0], [`${percent(buttonWidth)} - 2px`, 21]) })),
      } },
      { [`action_${close.index}`]: {
        ...actionUi(close, page, foreground, [-4, 4]),
        anchor_from: "top_right", anchor_to: "top_right",
      } },
    ],
  };
}

function actionUi(action: BuiltPage["placed"][number], page: BuiltPage, foreground: (id: string) => string, offset: NonNullable<UiControl["offset"]>, size: NonNullable<UiControl["size"]> = action.size): UiControl {
  const { kind, index } = action;
  const slot = index + 1;
  const controls: Record<string, UiControl>[] = [];
  const icon = action.icon ?? "book";
  if (kind === "quest") {
    const prefix = `textures/tzgq/${FRAME_PREFIX}${action.shape}`;
    controls.push({ frame: {
      ...image(`${prefix}_${LOCKED}`, [0, 0], size, 2), collection_index: slot,
      bindings: [hover, bind(normalized, "#texture")],
    } });
    const ratio = Number(size[0]) / 34;
    controls.push({ icon: image(foreground(icon), [7 * ratio, 7 * ratio], [20 * ratio, 20 * ratio], 3) });
    for (const Badge of [CLAIMABLE, COMPLETE]) controls.push({ [Badge]: {
      ...image(`textures/tzgq/start_badge_${Badge}`, [24 * ratio, 0], [10 * ratio, 10 * ratio], 4),
      collection_index: slot, bindings: [hover, bind(`(${normalized} = '${prefix}_${Badge}')`, "#visible")],
    } });
  } else if (kind === "close") {
    controls.push({ close_icon: image("textures/tzgq/start_close", [6, 6], [5, 5], 3) });
  } else if (kind === "chapter") {
    if (action.id === page.chapterId) {
      controls.push({ selected: { ...image("textures/tzgq/start_hover", [0, 0], ["100%", "100%"], 2), alpha: 0.2 } });
    }
    controls.push({ icon: image(foreground(icon), [4, 4], [12, 12], 3) });
    controls.push(...sidebarCaption(page.chapterTitles[action.id!] ?? "", "chapter", 19, "100% - 35px"));
    controls.push({ claim_badge: {
      ...image(`textures/tzgq/${PANEL_TEXTURES.claimable}`, [-3, 5], [10, 10], 4),
      anchor_from: "top_right", anchor_to: "top_right", collection_index: slot,
      bindings: [hover, bind(hasTag("|chapter_claimable|"), "#visible")],
    } });
  } else {
    controls.push({ background: { ...image("textures/tzgq/start_hover", [0, 0], ["100%", "100%"], 2), alpha: 0.2 } });
    const labelKind = kind === "back" ? "switch_campaign" : kind === "claim_all" ? "claim_all_short" : kind;
    controls.push({ caption: label(`tzgq.ui.${labelKind}`, [2, 4], ["100% - 4px", 13], true) });
  }
  controls.push({ press: {
    ...box([0, 0], ["100%", "100%"], 5), type: "button", collection_index: slot, bindings: [details],
    button_mappings: clickMappings, sound_name: "random.click", consume_hover_events: true, hover_control: "highlight",
    controls: [{ highlight: { ...image(kind === "quest" ? `textures/tzgq/start_hover_${action.shape}` : "textures/tzgq/start_hover", [0, 0], ["100%", "100%"], 5), alpha: 0.2 } }],
  } });
  return { ...box(offset, size, 3), type: "collection_panel", collection_name: COLLECTION, controls };
}

function modalUi(modal: BookModal, start: number, foreground: (id: string) => string): UiControl {
  const width = 250;
  const footerY = Math.max(59, 25 + modal.rows.length * 20);
  const height = footerY + 23;
  const footerWidth = Math.floor((width - 14) / modal.footer.length);
  return {
    ...box([0, 0], ["100%", "100%"], 90), type: "collection_panel", collection_name: COLLECTION, collection_index: 0,
    bindings: [details, hover, bind(hasTag(modal.tag), "#visible")],
    controls: [
      { modal_shade: { ...image("textures/tzgq/chest_panel_shade", [0, 0], ["100%", "100%"]), alpha: 0.7, keep_ratio: false } },
      { modal_body: {
        ...box([0, 0], [width, height], 2), type: "collection_panel", collection_name: COLLECTION,
        anchor_from: "center", anchor_to: "center",
        controls: [
          { frame: { ...image("textures/tzgq/start_canvas", [0, 0], ["100%", "100%"]), keep_ratio: false } },
          { modal_title: { ...label(modal.title, [10, 6], [width - 20, 14]), color: [0.137, 0.137, 0.137] } },
          ...(modal.body ? [{ modal_message: label(modal.body, [10, 31], [width - 20, 24]) }] : []),
          ...modalButtons(modal).map(({ label: caption, icon, offset, action }, index) => {
            const row = index < modal.rows.length;
            const x = row ? 7 : 7 + (index - modal.rows.length) * footerWidth;
            const y = row ? 23 + index * 20 : footerY;
            const size: [number, number] = [row ? width - 14 : footerWidth - 2, 18];
            const slot = start + offset;
            const controls: Record<string, UiControl>[] = [
                { background: { ...image("textures/tzgq/start_hover", [0, 0], size), alpha: 0.25 } },
                ...(icon ? [{ icon: image(foreground(icon), [3, 2], [14, 14], 3) }] : []),
                { caption: label(caption, [icon ? 21 : 2, 4], [size[0] - (action.kind === "modal_quest" ? 88 : icon ? 28 : 4), 13], !row) },
                { press: {
                  ...box([0, 0], size, 5), type: "button", collection_index: slot, bindings: [details],
                  button_mappings: clickMappings, sound_name: "random.click", consume_hover_events: true, hover_control: "highlight",
                  controls: [{ highlight: { ...image("textures/tzgq/start_hover", [0, 0], size), alpha: 0.2 } }],
                } },
            ];
            if (action.kind === "modal_campaign") {
              controls.splice(1, 0, { current_campaign: {
                ...image("textures/tzgq/start_hover", [0, 0], size, 1), alpha: 0.65,
                collection_index: slot, bindings: [hover, bind(hasTag("|selected|"), "#visible")],
              } });
              controls.push({ unavailable: {
                ...image("textures/tzgq/chest_panel_shade", [0, 0], size, 4), alpha: 0.55, keep_ratio: false,
                collection_index: slot, bindings: [hover, bind(hasTag("|unavailable|"), "#visible")],
              } });
            }
            if (action.kind === "modal_quest") {
              for (const state of QUEST_STATES) {
                const visibility = [hover, bind(hasTag(`|${state}|`), "#visible")];
                controls.push({ [`status_${state}`]: {
                  ...label(`tzgq.ui.${state}`, [size[0] - 62, 4], [51, 13], true),
                  collection_index: slot, bindings: visibility,
                  color: state === CLAIMABLE ? [1, 0.5, 0.5] : state === COMPLETE ? [0.53, 0.88, 0.55] : [0.85, 0.85, 0.85],
                } });
                if (state === CLAIMABLE || state === COMPLETE) controls.push({ [`badge_${state}`]: {
                  ...image(`textures/tzgq/${state === CLAIMABLE ? PANEL_TEXTURES.claimable : PANEL_TEXTURES.complete}`, [size[0] - 13, 3], [10, 10], 4),
                  collection_index: slot, bindings: visibility,
                } });
              }
            }
            return { [`modal_button_${offset}`]: { ...box([x, y], size, 4), type: "collection_panel", collection_name: COLLECTION, controls } };
          }),
        ],
      } },
    ],
  };
}
