import { CANVAS_X, CANVAS_Y } from "../editor/geometry";
import { resolveForeground } from "../skin/vanilla-icons";
import { CLAIMABLE, COMPLETE, DETAIL_TOKEN, FRAME_PREFIX, LOCKED } from "./contract";
import type { BuiltPage } from "./layout";

export type UiControl = {
  type?: string;
  size?: [number | string, number | string];
  offset?: [number | string, number | string] | string;
  anchor_from?: string;
  anchor_to?: string;
  texture?: string;
  text?: string;
  localize?: boolean;
  tiled?: boolean;
  alpha?: number;
  color?: [number, number, number];
  layer?: number;
  controls?: Record<string, UiControl>[];
  bindings?: UiBinding[];
  factory?: { name: string; control_ids: { button: string } };
  [key: string]: unknown;
};

export type UiBinding = {
  binding_type?: string;
  binding_name?: string;
  binding_name_override?: string;
  binding_collection_name?: string;
  source_control_name?: string;
  source_property_name?: string;
  target_property_name?: string;
  resolve_sibling_scope?: boolean;
};

const collection = (binding_name: string, binding_name_override = binding_name): UiBinding => ({
  binding_type: "collection", binding_collection_name: "form_buttons", binding_name, binding_name_override,
});
const textureBinding = [
  collection("#form_button_texture", "#texture"),
  collection("#form_button_texture_file_system", "#texture_file_system"),
];
const slotPrefix = "('%.7s' * #form_button_text)";
export function slotTag(index: number) { return `~${String(index).padStart(5, "0")}~`; }
export function slotVisibility(index: number) { return `(${slotPrefix} = '${slotTag(index)}')`; }

export function buildJsonUi(pages: BuiltPage[], uploadedIcons: ReadonlySet<string> = new Set()) {
  const layouts: Record<string, UiControl | string> = { namespace: "tzgq_ui" };
  for (const page of pages) {
    const items = `tzgq_items_${page.layoutId}`;
    layouts[`tzgq_layout_${page.layoutId}`] = pagePanel(page, items);
    layouts[items] = pageItems(page, uploadedIcons);
  }
  layouts.tzgq_starter_detail = {
    type: "panel",
    size: [246, 194],
    controls: [
      { tzgq_detail_background: image("textures/tzgq/start_canvas", [0, 0], [246, 194], 0) },
      { "tzgq_detail_content@server_form.long_form_panel": {
        anchor_from: "top_left", anchor_to: "top_left", offset: [9, 25], size: [228, 159], layer: 1,
      } },
    ],
  };
  const tokens = [...pages.map((page) => page.token), DETAIL_TOKEN];
  return { layouts, serverForm: serverForm(pages, tokens), uiDefs: { ui_defs: ["ui/tzgq/layouts.json"] } };
}

function pagePanel(page: BuiltPage, items: string): UiControl {
  const size: [number, number] = [page.screen.width, page.screen.height];
  const sidebarWidth = 81;
  return {
    type: "panel", size,
    controls: [
      { tzgq_background: image("textures/tzgq/start_shell", [0, 0], size, 0) },
      { tzgq_title: { ...box([CANVAS_X, 4], [page.width, 18], 1), type: "label", text: "#form_text", color: [0.137, 0.137, 0.137], text_alignment: "center",
        bindings: [{ binding_name: "#form_text" }] } },
      { tzgq_sidebar: { ...box([0, 0], [sidebarWidth + 3, CANVAS_Y + page.screen.sidebarH + 8], 0), type: "panel", clips_children: true, controls: [
        { tzgq_sidebar_surface: { ...image("textures/tzgq/start_sidebar", [0, 0], ["100%", "100%"], 0) } },
        { tzgq_campaign: { ...box([10, CANVAS_Y + 4], ["100% - 14px", 19], 1), type: "label", localize: true, text: page.campaignTitleKey } },
      ] } },
      { tzgq_sidebar_title: { ...box([3, 4], [sidebarWidth, 18], 1), type: "label",
        localize: true, text: "tzgq.ui.chapters", color: [0.137, 0.137, 0.137], text_alignment: "center" } },
      { tzgq_canvas: { ...box([CANVAS_X, CANVAS_Y], [page.width, page.height], 0), type: "panel", clips_children: true } },
      { tzgq_slots: {
        ...box([0, 0], size, 2), type: "collection_panel",
        collection_name: "form_buttons",
        factory: { name: "buttons", control_ids: { button: `tzgq_ui.${items}` } },
        bindings: [{ binding_name: "#form_button_contents", binding_name_override: "#collection_length" }],
      } },
    ],
  };
}

function pageItems(page: BuiltPage, uploadedIcons: ReadonlySet<string>): UiControl {
  return {
    ...box([0, 0], ["100%", "100%"], 0),
    type: "panel",
    controls: [
      ...page.edges.map((edge, index) => ({
        [`tzgq_edge_${index}`]: {
          ...image(`textures/tzgq/${edge.texture}_${LOCKED}`, [CANVAS_X, CANVAS_Y], [page.width, page.height], 1),
          bindings: [...textureBinding, ...slotBindings(page.actions.length + index)],
        },
      })),
      ...page.placed.map((action) => {
        const button = actionControl(action, uploadedIcons, page.chapterId);
        const control = action.kind === "quest" ? {
          ...box([CANVAS_X, CANVAS_Y], [page.width, page.height], 2), type: "panel", clips_children: true,
          bindings: button.bindings,
          controls: [{ tzgq_node_content: { ...button, bindings: undefined,
            offset: [action.offset[0] - CANVAS_X, action.offset[1] - CANVAS_Y] } satisfies UiControl }],
        } : button;
        return { [`tzgq_action_${action.index}`]: control };
      }),
    ],
  };
}

function slotBindings(index: number): UiBinding[] {
  return [collection("#form_button_text"), { binding_type: "view", source_property_name: slotVisibility(index), target_property_name: "#visible" }];
}

function box(offset: [number, number], size: NonNullable<UiControl["size"]>, layer: number): UiControl {
  return { anchor_from: "top_left", anchor_to: "top_left", offset, size, layer };
}

function actionControl(action: BuiltPage["placed"][number], uploadedIcons: ReadonlySet<string>, chapterId: string): UiControl {
  const quest = action.kind === "quest" && action.shape;
  const chapter = action.kind === "chapter";
  const close = action.kind === "close";
  const controls: Record<string, UiControl>[] = [];
  if (quest) {
    const frame = `textures/tzgq/${FRAME_PREFIX}${action.shape}`;
    controls.push({ tzgq_frame: { ...image(`${frame}_${LOCKED}`, [0, 0], action.size, 2), bindings: textureBinding } });
    const icon = action.icon ?? "book";
    controls.push({ tzgq_icon: image(resolveForeground(icon, uploadedIcons.has(icon)).texture, [7, 7], [20, 20], 3) });
    for (const phase of [CLAIMABLE, COMPLETE]) {
      controls.push({ [`tzgq_${phase}`]: {
        ...image(`textures/tzgq/start_badge_${phase}`, [24, 0], [10, 10], 3),
        bindings: [visibleWhen(`(#texture = '${frame}_${phase}')`)],
      } });
    }
  } else if (close) {
    controls.push({ tzgq_close_glyph: image("textures/tzgq/start_close", [6, 6], [5, 5], 2) });
  } else {
    if (chapter) {
      const icon = action.icon ?? "book";
      const texture = resolveForeground(icon, uploadedIcons.has(icon)).texture;
      if (action.id === chapterId) controls.push({ tzgq_chapter_selected: {
        ...image("textures/tzgq/start_hover", [0, 0], ["100%", "100%"], 2), alpha: 0.2,
      } });
      controls.push({ tzgq_chapter_icon: image(texture, [5, 4], [12, 12], 3) });
    }
    controls.push({ tzgq_caption: {
      ...box(chapter ? [20, 4] : [3, 4], [action.size[0] - (chapter ? 25 : 6), 13], 3), type: "label",
      text: "#caption", text_alignment: chapter ? "left" : "center", bindings: [collection("#form_button_text"), {
        binding_type: "view", source_property_name: `(#form_button_text - ${slotPrefix})`, target_property_name: "#caption",
      }],
    } });
  }
  controls.push({ "tzgq_press@common_buttons.light_text_button": {
    ...box([0, 0], ["100%", "100%"], 4),
    $pressed_button_name: "button.form_button_click",
    $button_type_panel: "common.empty_panel",
    $button_text: "",
    $default_button_alpha: quest || close || chapter ? 0 : 0.35,
    $default_button_texture: "textures/tzgq/start_hover",
    $hover_button_texture: "textures/tzgq/start_hover",
    $hover_button_alpha: chapter ? 0.2 : 0.7,
    bindings: [{ binding_type: "collection_details", binding_collection_name: "form_buttons" }],
  } });
  return { ...box(action.offset, action.size, quest ? 2 : 3), type: "panel", bindings: slotBindings(action.index), controls };
}

function image(texture: string, offset: [number, number], size: NonNullable<UiControl["size"]>, layer: number): UiControl {
  return { ...box(offset, size, layer), type: "image", texture };
}

function visibleWhen(source: string): Record<string, unknown> {
  return {
    binding_type: "view",
    source_control_name: "tzgq_frame",
    resolve_sibling_scope: true,
    source_property_name: source,
    target_property_name: "#visible",
  };
}

function serverForm(pages: BuiltPage[], tokens: string[]) {
  const controls: Record<string, UiControl>[] = [
    {
      "long_form@common_dialogs.main_panel_no_buttons": {
        $title_panel: "common_dialogs.standard_title_label",
        $title_size: ["100% - 14px", 10],
        size: [225, 200],
        $text_name: "#title_text",
        $title_text_binding_type: "none",
        $child_control: "server_form.long_form_panel",
        layer: 2,
        bindings: [
          { binding_name: "#title_text" },
          { binding_type: "view", source_property_name: `(not ${orEquals(tokens)})`, target_property_name: "#visible" },
        ],
      },
    },
  ];
  for (const page of pages) {
    controls.push({
      [`tzgq_layout_${page.layoutId}@tzgq_ui.tzgq_layout_${page.layoutId}`]: {
        bindings: [
          { binding_name: "#title_text" },
          { binding_type: "view", source_property_name: `(#title_text = '${page.token}')`, target_property_name: "#visible" },
        ],
      },
    });
  }
  controls.push({
    "tzgq_starter_detail@tzgq_ui.tzgq_starter_detail": {
      bindings: [
        { binding_name: "#title_text" },
        { binding_type: "view", source_property_name: `(#title_text = '${DETAIL_TOKEN}')`, target_property_name: "#visible" },
      ],
    },
  });
  return { namespace: "server_form", long_form: { type: "panel", size: ["100%", "100%"], controls } satisfies UiControl };
}

function orEquals(tokens: string[]): string {
  let expr = `(#title_text = '${tokens[0]}')`;
  for (const token of tokens.slice(1)) expr = `(${expr} or (#title_text = '${token}'))`;
  return expr;
}
