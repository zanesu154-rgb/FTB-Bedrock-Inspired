import { CANVAS_X, CANVAS_Y } from "../editor/geometry";
import { foregroundTexture } from "../skin/vanilla-icons";
import { ACTIVE, CLAIMABLE, COMPLETE, DETAIL_TOKEN, FRAME_PREFIX, LOCKED } from "./contract";
import type { BuiltPage } from "./layout";

const textureBinding = [
  {
    binding_type: "collection",
    binding_name: "#form_button_texture",
    binding_name_override: "#texture",
    binding_collection_name: "form_buttons",
  },
  {
    binding_type: "collection",
    binding_name: "#form_button_texture_file_system",
    binding_name_override: "#texture_file_system",
    binding_collection_name: "form_buttons",
  },
];

export function buildJsonUi(pages: BuiltPage[], uploadedIcons: ReadonlySet<string> = new Set()): { layouts: unknown; serverForm: unknown; uiDefs: unknown } {
  const layouts: Record<string, unknown> = { namespace: "tzgq_ui" };
  for (const page of pages) layouts[`tzgq_layout_${page.layoutId}`] = pagePanel(page, uploadedIcons);
  layouts.tzgq_starter_detail = {
    type: "panel",
    size: [246, 194],
    controls: [
      {
        tzgq_detail_background: image("textures/tzgq/start_canvas", [0, 0], [246, 194], 0),
      },
      {
        "tzgq_detail_content@server_form.long_form_panel": {
          anchor_from: "top_left",
          anchor_to: "top_left",
          offset: [9, 25],
          size: [228, 159],
          layer: 1,
        },
      },
    ],
  };
  const tokens = [...pages.map((page) => page.token), DETAIL_TOKEN];
  return { layouts, serverForm: serverForm(pages, tokens), uiDefs: { ui_defs: ["ui/tzgq/layouts.json"] } };
}

function pagePanel(page: BuiltPage, uploadedIcons: ReadonlySet<string>): unknown {
  const controls: Record<string, unknown>[] = [
    { tzgq_background: image("textures/tzgq/start_shell", [0, 0], [page.screen.width, page.screen.height], 0) },
    {
      tzgq_title: {
        type: "label",
        anchor_from: "top_left",
        anchor_to: "top_left",
        offset: [8, 4],
        size: [page.screen.width - 32, 18],
        layer: 1,
        text: "#form_text",
        bindings: [{ binding_name: "#form_text" }],
      },
    },
    { tzgq_sidebar: image("textures/tzgq/start_sidebar", [3, CANVAS_Y], [81, page.height], 0) },
    { tzgq_canvas: image("textures/tzgq/start_canvas", [CANVAS_X, CANVAS_Y], [page.width, page.height], 0) },
  ];
  page.edges.forEach((edge, index) => {
    controls.push({
      [`tzgq_edge_${index}`]: {
        ...image(`textures/tzgq/${edge.texture}_${LOCKED}`, [CANVAS_X, CANVAS_Y], [page.width, page.height], 1),
        collection_index: page.actions.length + index,
        bindings: textureBinding,
      },
    });
  });
  for (const action of page.placed) controls.push({ [`tzgq_action_${action.index}`]: actionControl(action, uploadedIcons) });
  return {
    type: "panel",
    size: [page.screen.width, page.screen.height],
    collection_name: "form_buttons",
    controls,
  };
}

function actionControl(action: BuiltPage["placed"][number], uploadedIcons: ReadonlySet<string>): unknown {
  const base = {
    type: "panel",
    anchor_from: "top_left",
    anchor_to: "top_left",
    offset: action.offset,
    size: action.size,
    collection_index: action.index,
    controls: [] as Record<string, unknown>[],
  };
  base.controls.push({
    "tzgq_press@common_buttons.light_text_button": {
      anchor_from: "top_left",
      anchor_to: "top_left",
      layer: action.kind === "quest" ? 4 : 1,
      size: ["100%", "100%"],
      collection_index: action.index,
      $pressed_button_name: "button.form_button_click",
      $button_text: "#form_button_text",
      $button_text_binding_type: "collection",
      $button_text_grid_collection_name: "form_buttons",
      bindings: [{ binding_type: "collection_details", binding_collection_name: "form_buttons" }],
      ...(action.kind === "quest"
        ? { $button_type_panel: "common.empty_panel", $default_button_alpha: 0, $hover_button_texture: "textures/tzgq/start_hover" }
        : { $hover_button_texture: "textures/tzgq/start_hover", $default_button_texture: "textures/tzgq/start_hover" }),
    },
  });
  if (action.kind === "quest" && action.shape) {
    const frame = `textures/tzgq/${FRAME_PREFIX}${action.shape}`;
    base.controls.push({
      tzgq_frame: {
        ...image(`${frame}_${LOCKED}`, [0, 0], action.size, 2),
        collection_index: action.index,
        bindings: textureBinding,
      },
    });
    const icon = action.icon ?? "book";
    const foreground = uploadedIcons.has(icon) ? `textures/tzgq/${icon}_${ACTIVE}` : foregroundTexture(icon);
    base.controls.push({
      tzgq_icon: image(foreground, [7, 7], [20, 20], 3),
    });
    base.controls.push({
      tzgq_claimable: {
        ...image("textures/tzgq/start_badge_claimable", [24, 0], [10, 10], 3),
        bindings: [visibleWhen(`(#texture = '${frame}_${CLAIMABLE}')`)],
      },
    });
    base.controls.push({
      tzgq_complete: {
        ...image("textures/tzgq/start_badge_complete", [24, 0], [10, 10], 3),
        bindings: [visibleWhen(`(#texture = '${frame}_${COMPLETE}')`)],
      },
    });
  } else if (action.kind === "close") {
    base.controls.push({ tzgq_close_glyph: image("textures/tzgq/start_close", [0, 0], [16, 16], 2) });
  }
  return base;
}

function image(texture: string, offset: [number, number], size: [number, number] | number[], layer: number): Record<string, unknown> {
  return {
    type: "image",
    anchor_from: "top_left",
    anchor_to: "top_left",
    texture,
    offset,
    size,
    layer,
  };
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

function serverForm(pages: BuiltPage[], tokens: string[]): unknown {
  const controls: Record<string, unknown>[] = [
    {
      "long_form@common_dialogs.main_panel_no_buttons": {
        $title_panel: "common_dialogs.standard_title_label",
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
  return { namespace: "server_form", long_form: { type: "panel", controls } };
}

function orEquals(tokens: string[]): string {
  let expr = `(#title_text = '${tokens[0]}')`;
  for (const token of tokens.slice(1)) expr = `(${expr} or (#title_text = '${token}'))`;
  return expr;
}
