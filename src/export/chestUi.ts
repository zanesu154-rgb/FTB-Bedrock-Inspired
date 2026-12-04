import { CANVAS_X, CANVAS_Y } from "../editor/geometry";
import { resolveForeground } from "../skin/vanilla-icons";
import { hasTag, questDetailUi } from "./detailUi";
import type { BuiltPage } from "./layout";
import { CLAIMABLE, COMPLETE, FRAME_PREFIX, LOCKED } from "./contract";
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
const clickMappings = ["button.menu_select", "button.menu_ok"].map((from_button_id) => ({
  from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
}));

export const CHEST_TITLE = "§r§0§f§d§r";
const percent = (value: number) => `${Number(value.toFixed(6))}%`;

function viewportSurfaces(): Record<string, UiControl>[] {
  const shade = "textures/tzgq/chest_panel_shade";
  return [
    { sidebar_shade: { ...image(shade, [8, 23], ["25%", "100% - 31px"]), alpha: 0.8, keep_ratio: false } },
    { canvas_shade: { ...image(shade, ["25% + 7px", 23], ["75% - 15px", "100% - 31px"]), alpha: 0.8, keep_ratio: false } },
    { sidebar: image("textures/tzgq/start_sidebar", [0, 0], ["25% + 8px", "100%"], 1) },
    { shell: image("textures/tzgq/start_shell", ["25%", 0], ["75%", "100%"], 1) },
    { chapters: { ...label("tzgq.ui.chapters", [8, 5], ["25% - 8px", 14], true), color: [0.137, 0.137, 0.137] } },
  ];
}

export function buildChestUi(pages: BuiltPage[], uploadedIcons: ReadonlySet<string>) {
  return {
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
        type: "collection_panel", collection_name: COLLECTION, size: ["100% - 16px", "100% - 16px"],
        controls: [
          ...viewportSurfaces(),
          ...pages.map(page => ({ [`tzgq_page_${page.layoutId}`]: pageUi(page, uploadedIcons) })),
          ...pages.flatMap(page => (page.details ?? []).map(({ id, quest }) => ({
            [`tzgq_detail_${id}`]: questDetailUi(quest, id, page.detailStart!),
          }))),
        ],
      } }],
    },
  };
}

function pageUi(page: BuiltPage, uploadedIcons: ReadonlySet<string>): UiControl {
  const footer = page.placed.filter(({ kind }) => !["chapter", "quest", "close"].includes(kind));
  const sidebar = page.placed.filter(({ kind }) => kind === "chapter");
  const close = page.placed.find(({ kind }) => kind === "close")!;
  const buttonWidth = 100 / footer.length;
  return {
    ...box([0, 0], ["100%", "100%"], 2),
    type: "collection_panel", collection_name: COLLECTION,
    collection_index: 0,
    bindings: [details, hover, bind(hasTag(`page:${page.layoutId}`), "#visible"), bind(`(not ${hasTag("|detail:")})`, "#enabled")],
    controls: [
      { title: { ...label(page.chapterTitleKey, ["25% + 7px", 5], ["75% - 29px", 14], true), color: [0.137, 0.137, 0.137] } },
      { sidebar_content: {
        ...box([8, CANVAS_Y], ["25% - 9px", "100% - 31px"]), type: "panel", clips_children: true,
        controls: [
          { campaign: label(page.campaignTitleKey, [3, 4], ["100% - 6px", 18]) },
          ...sidebar.map((action, index) => ({ [`action_${action.index}`]: actionUi(action, page, uploadedIcons,
            [2, 23 + index * 23], ["100% - 4px", 21]) })),
        ],
      } },
      { graph: {
        ...box(["25% + 7px", CANVAS_Y], ["75% - 15px", "100% - 57px"], 2),
        type: "collection_panel", collection_name: COLLECTION, clips_children: true,
        controls: [
          { page_layer: {
            ...box([0, 0], [page.width, page.height]),
            type: "collection_panel", collection_name: COLLECTION, clips_children: true,
            controls: [
              ...page.edges.map((edge, index) => ({ [`edge_${index}`]: {
                ...image(`textures/tzgq/${edge.texture}_${LOCKED}`, [0, 0], [page.width, page.height]),
                keep_ratio: false, collection_index: page.actions.length + index + 1,
                bindings: [hover, bind(normalized, "#texture")],
              } })),
              ...page.placed.filter(({ kind }) => kind === "quest").map(action => ({
                [`action_${action.index}`]: actionUi(action, page, uploadedIcons, [
                  action.offset[0] - CANVAS_X, action.offset[1] - CANVAS_Y,
                ]),
              })),
            ],
          } },
        ],
      } },
      { footer: {
        ...box(["25% + 7px", -8], ["75% - 15px", 21], 3),
        type: "panel", anchor_from: "bottom_left", anchor_to: "bottom_left",
        controls: footer.map((action, index) => ({ [`action_${action.index}`]: actionUi(action, page, uploadedIcons,
          [percent(index * buttonWidth), 0], [`${percent(buttonWidth)} - 2px`, 21]) })),
      } },
      { [`action_${close.index}`]: {
        ...actionUi(close, page, uploadedIcons, [-4, 4]),
        anchor_from: "top_right", anchor_to: "top_right",
      } },
    ],
  };
}

function actionUi(action: BuiltPage["placed"][number], page: BuiltPage, uploadedIcons: ReadonlySet<string>, offset: NonNullable<UiControl["offset"]>, size: NonNullable<UiControl["size"]> = action.size): UiControl {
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
    controls.push({ icon: image(resolveForeground(icon, uploadedIcons.has(icon)).texture, [7, 7], [20, 20], 3) });
    for (const Badge of [CLAIMABLE, COMPLETE]) controls.push({ [Badge]: {
      ...image(`textures/tzgq/start_badge_${Badge}`, [24, 0], [10, 10], 4),
      collection_index: slot, bindings: [hover, bind(`(${normalized} = '${prefix}_${Badge}')`, "#visible")],
    } });
  } else if (kind === "close") {
    controls.push({ close_icon: image("textures/tzgq/start_close", [6, 6], [5, 5], 3) });
  } else if (kind === "chapter") {
    if (action.id === page.chapterId) {
      controls.push({ selected: { ...image("textures/tzgq/start_hover", [0, 0], ["100%", "100%"], 2), alpha: 0.2 } });
    }
    controls.push({ icon: image(resolveForeground(icon, uploadedIcons.has(icon)).texture, [4, 4], [12, 12], 3) });
    controls.push({ caption: label(page.chapterTitles[action.id!] ?? "", [19, 4], ["100% - 22px", 13]) });
  } else {
    controls.push({ background: { ...image("textures/tzgq/start_hover", [0, 0], ["100%", "100%"], 2), alpha: 0.2 } });
    controls.push({ caption: label(kind === "claim_all" ? "tzgq.ui.claim_all_short" : `tzgq.ui.${kind}`, [2, 4], ["100% - 4px", 13], true) });
  }
  controls.push({ press: {
    ...box([0, 0], ["100%", "100%"], 5), type: "button", collection_index: slot, bindings: [details],
    button_mappings: clickMappings, sound_name: "random.click", consume_hover_events: true, hover_control: "highlight",
    controls: [{ highlight: { ...image("textures/tzgq/start_hover", [0, 0], ["100%", "100%"], 5), alpha: 0.2 } }],
  } });
  return { ...box(offset, size, 3), type: "collection_panel", collection_name: COLLECTION, controls };
}
