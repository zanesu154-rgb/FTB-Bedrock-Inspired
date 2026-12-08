export const CUSTOMHUD_PREFIX = "CUSTOMHUD:";
export const BTB_TOAST_PREFIX = "CUSTOMHUD:tzgq_toast:";
export const BTB_SHOW_PREFIX = "CUSTOMHUD:tzgq_toast:[s]";
export const BTB_HIDE_PAYLOAD = "CUSTOMHUD:tzgq_toast:[h]";
export const BTB_SLOT_TAG_LEN = 2; // "0:", "1:", "2:"
export const BTB_SLOT_ID_LEN = 4; // "0001".."9999"
export const BTB_SLOT_ICON_LEN = 64; // max icon texture path length (<= 64)
export const BTB_SLOT_LEN = BTB_SLOT_TAG_LEN + BTB_SLOT_ID_LEN + BTB_SLOT_ICON_LEN; // 70
export const BTB_MAX_SLOTS = 3; // 24 + 3 * 70 = 234 chars total (well under 300)

export const TOAST_DEFAULT_ICON = "textures/items/book_enchanted";
export const TOAST_SOUND = "random.toast";
export const TOAST_TITLE_KEY_PREFIX = "tzgq.toast.t";
// Keep debug HUD overlay off in formal exports; flip true only in diagnostic builds.
export const TOAST_DEBUG_OVERLAY = false;

// Shared CUSTOMHUD: title-hiding convention (applied verbatim on all 6 vanilla title/subtitle controls).
export const HIDE_CUSTOMHUD_EXPR = "(not (('%.10s' * #hud_title_text_string) = 'CUSTOMHUD:'))";
export const CUSTOMHUD_TITLE_CONTROLS = [
  "hud_title_text/title_frame",
  "hud_title_text/title_frame/title",
  "hud_title_text/title_frame/title_background",
  "hud_title_text/subtitle_frame",
  "hud_title_text/subtitle_frame/subtitle",
  "hud_title_text/subtitle_frame/subtitle_background",
] as const;

const PREFIX_LEN = BTB_TOAST_PREFIX.length; // 21
const SHOW_PREFIX_LEN = BTB_SHOW_PREFIX.length; // 24
const HEAD_LEN = BTB_SLOT_TAG_LEN + BTB_SLOT_ID_LEN; // 6

function buildStackBindings() {
  const v = (src: string, tgt: string) => ({ binding_type: "view", source_property_name: src, target_property_name: tgt });
  // BA-proven pattern: read the latch by name WITHOUT resolve_sibling_scope; stack is re-instantiated per title.
  const bindings: Record<string, unknown>[] = [
    { binding_type: "view", source_control_name: "tzgq_toast_latch", source_property_name: "#tzgq_toast_title", target_property_name: "#tzgq_latched" },
    v(`(#tzgq_latched - '${BTB_SHOW_PREFIX}')`, "#tzgq_body"),
    v(`((('%.${SHOW_PREFIX_LEN}s' * #tzgq_latched) = '${BTB_SHOW_PREFIX}'))`, "#tzgq_show"),
    v(`('%.${BTB_SLOT_LEN}s' * #tzgq_body)`, "#tzgq_s0_raw"),
    v("(#tzgq_body - #tzgq_s0_raw)", "#tzgq_after0"),
    v(`('%.${BTB_SLOT_LEN}s' * #tzgq_after0)`, "#tzgq_s1_raw"),
    v("(#tzgq_after0 - #tzgq_s1_raw)", "#tzgq_after1"),
    v(`('%.${BTB_SLOT_LEN}s' * #tzgq_after1)`, "#tzgq_s2_raw"),
  ];
  for (let i = 0; i < BTB_MAX_SLOTS; i++) {
    bindings.push(
      v(`('%.${HEAD_LEN}s' * #tzgq_s${i}_raw)`, `#tzgq_s${i}_head`),
      v(`((#tzgq_s${i}_head - '${i}:') - '$')`, `#tzgq_s${i}_id`),
      v(`((#tzgq_s${i}_raw - #tzgq_s${i}_head) - '$')`, `#tzgq_s${i}_icon`),
      v(`('${TOAST_TITLE_KEY_PREFIX}' + #tzgq_s${i}_id)`, `#tzgq_s${i}_key`),
    );
  }
  return bindings;
}

function buildSlotBindings(index: number) {
  return [
    { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: "#tzgq_show", target_property_name: "#tzgq_show", resolve_sibling_scope: true },
    { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: `#tzgq_s${index}_id`, target_property_name: "#tzgq_id", resolve_sibling_scope: true },
    { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: `#tzgq_s${index}_icon`, target_property_name: "#tzgq_icon", resolve_sibling_scope: true },
    { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: `#tzgq_s${index}_key`, target_property_name: "#tzgq_title_key", resolve_sibling_scope: true },
    { binding_type: "view", source_property_name: "(#tzgq_show and (not (#tzgq_id = '')))", target_property_name: "#visible" },
  ];
}

function buildToastSlot(index: number) {
  const slotName = `tzgq_toast_slot_${index}`;
  return {
    type: "image",
    texture: "textures/ui/greyBorder",
    nineslice_size: 4,
    anchor_from: "top_right",
    anchor_to: "top_right",
    size: [160, 32],
    offset: [-4, 4 + index * 34],
    layer: 120,
    bindings: buildSlotBindings(index),
    controls: [
      {
        tzgq_toast_icon: {
          type: "image",
          layer: 2,
          size: [18, 18],
          anchor_from: "left_middle",
          anchor_to: "left_middle",
          offset: [8, 0],
          keep_ratio: true,
          texture: "#texture",
          bindings: [
            {
              binding_type: "view",
              source_control_name: slotName,
              source_property_name: "#tzgq_icon",
              target_property_name: "#texture",
              resolve_sibling_scope: true,
            },
            {
              binding_type: "view",
              source_property_name: "(not (#texture = ''))",
              target_property_name: "#visible",
            },
          ],
        },
      },
      {
        tzgq_toast_header: {
          type: "label",
          layer: 2,
          text: "tzgq.ui.toast_complete",
          localize: true,
          color: [1.0, 0.9, 0.3],
          shadow: true,
          font_scale_factor: 0.85,
          anchor_from: "top_left",
          anchor_to: "top_left",
          offset: [32, 5],
          size: [120, 10],
        },
      },
      {
        tzgq_toast_title: {
          type: "label",
          layer: 2,
          text: "#text",
          localize: true,
          color: [1.0, 1.0, 1.0],
          shadow: true,
          font_scale_factor: 0.9,
          anchor_from: "top_left",
          anchor_to: "top_left",
          offset: [32, 16],
          size: [120, 12],
          max_size: [120, 12],
          bindings: [
            {
              binding_type: "view",
              source_control_name: slotName,
              source_property_name: "#tzgq_title_key",
              target_property_name: "#text",
              resolve_sibling_scope: true,
            },
          ],
        },
      },
    ],
  };
}

function debugLabel(name: string, prop: string, y: number) {
  return {
    [name]: {
      type: "label",
      layer: 2,
      text: "#text",
      localize: false,
      shadow: true,
      color: [1, 1, 1],
      font_scale_factor: 0.7,
      anchor_from: "top_left",
      anchor_to: "top_left",
      offset: [4, y],
      size: [300, 12],
      bindings: [
        {
          binding_type: "view",
          source_control_name: "tzgq_debug_panel",
          source_property_name: prop,
          target_property_name: "#text",
          resolve_sibling_scope: true,
        },
      ],
    },
  };
}

function buildDebugControls() {
  return {
    tzgq_debug_stack_line: {
      type: "label",
      layer: 201,
      text: "#text",
      localize: false,
      shadow: true,
      color: [0.4, 1, 0.4],
      font_scale_factor: 0.7,
      anchor_from: "top_left",
      anchor_to: "top_left",
      offset: [8, 100],
      size: [300, 12],
      bindings: [
        { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: "#tzgq_latched", target_property_name: "#dbg_stack_src", resolve_sibling_scope: true },
        { binding_type: "view", source_property_name: "('STACK: ' + ('%.40s' * #dbg_stack_src))", target_property_name: "#text" },
      ],
    },
    tzgq_debug_slot0_frame: {
      type: "image",
      texture: "textures/ui/White",
      color: [1, 0, 0],
      alpha: 0.35,
      anchor_from: "top_right",
      anchor_to: "top_right",
      offset: [-4, 4],
      size: [160, 32],
      layer: 119,
    },
    tzgq_debug_panel: {
      type: "image",
      texture: "textures/ui/Black",
      alpha: 0.72,
      anchor_from: "top_left",
      anchor_to: "top_left",
      offset: [4, 4],
      size: [310, 92],
      layer: 200,
      bindings: [
        { binding_name: "#hud_title_text_string" },
        { binding_type: "view", source_property_name: "('RAW: ' + ('%.60s' * #hud_title_text_string))", target_property_name: "#dbg_raw" },
        { binding_type: "view", source_control_name: "tzgq_toast_latch", source_property_name: "#tzgq_toast_title", target_property_name: "#dbg_latch_src", resolve_sibling_scope: true },
        { binding_type: "view", source_property_name: "('LATCH: ' + ('%.60s' * #dbg_latch_src))", target_property_name: "#dbg_latch" },
        { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: "#tzgq_body", target_property_name: "#dbg_body_src", resolve_sibling_scope: true },
        { binding_type: "view", source_property_name: "('BODY: ' + ('%.40s' * #dbg_body_src))", target_property_name: "#dbg_body" },
        { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: "#tzgq_s0_icon", target_property_name: "#dbg_icon_src", resolve_sibling_scope: true },
        { binding_type: "view", source_property_name: "('ICON: ' + #dbg_icon_src)", target_property_name: "#dbg_icon" },
        { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: "#tzgq_s0_key", target_property_name: "#dbg_title_src", resolve_sibling_scope: true },
        { binding_type: "view", source_property_name: "('KEY: ' + #dbg_title_src)", target_property_name: "#dbg_title" },
        { binding_type: "view", source_property_name: "('T400:' + ('%.18s' * (#hud_title_text_string - ('%.400s' * #hud_title_text_string))) + ' | T500:' + ('%.18s' * (#hud_title_text_string - ('%.500s' * #hud_title_text_string))))", target_property_name: "#dbg_tail" },
      ],
      controls: [
        debugLabel("dbg_line_raw", "#dbg_raw", 4),
        debugLabel("dbg_line_latch", "#dbg_latch", 18),
        debugLabel("dbg_line_body", "#dbg_body", 32),
        debugLabel("dbg_line_icon", "#dbg_icon", 46),
        debugLabel("dbg_line_title", "#dbg_title", 60),
        debugLabel("dbg_line_tail", "#dbg_tail", 74),
      ],
    },
  };
}

export function buildHudScreenUi(debugOverlay = TOAST_DEBUG_OVERLAY) {
  const titleHideModification = {
    modifications: [
      {
        array_name: "bindings",
        operation: "insert_back",
        value: [
          { binding_name: "#hud_title_text_string", binding_type: "global" },
          {
            binding_type: "view",
            source_property_name: HIDE_CUSTOMHUD_EXPR,
            target_property_name: "#visible",
          },
        ],
      },
    ],
  };

  const titleHides: Record<string, unknown> = {};
  for (const controlPath of CUSTOMHUD_TITLE_CONTROLS) {
    titleHides[controlPath] = titleHideModification;
  }

  const rootControls: Record<string, unknown>[] = [
    { "tzgq_toast_latch@hud.tzgq_toast_latch": {} },
    { "tzgq_toast_factory@hud.tzgq_toast_factory": {} },
  ];
  if (debugOverlay) {
    rootControls.push(
      { "tzgq_debug_slot0_frame@hud.tzgq_debug_slot0_frame": {} },
      { "tzgq_debug_panel@hud.tzgq_debug_panel": {} },
    );
  }

  return {
    namespace: "hud",
    tzgq_toast_latch: {
      type: "panel",
      size: [0, 0],
      property_bag: {
        "#tzgq_toast_title": "",
      },
      bindings: [
        { binding_name: "#hud_title_text_string" },
        {
          binding_name: "#hud_title_text_string",
          binding_name_override: "#tzgq_toast_title",
          binding_condition: "visibility_changed",
        },
        {
          binding_type: "view",
          // Briefly visible only when a new CUSTOMHUD:tzgq_toast: title arrives that differs from the latched value.
          source_property_name: `((('%.${PREFIX_LEN}s' * #hud_title_text_string) = '${BTB_TOAST_PREFIX}') and (not (#hud_title_text_string = #tzgq_toast_title)))`,
          target_property_name: "#visible",
        },
      ],
    },
    tzgq_toast_slot_0: buildToastSlot(0),
    tzgq_toast_slot_1: buildToastSlot(1),
    tzgq_toast_slot_2: buildToastSlot(2),
    tzgq_toast_stack: {
      type: "panel",
      size: ["100%", "100%"],
      bindings: buildStackBindings(),
      controls: [
        { "tzgq_toast_slot_0@hud.tzgq_toast_slot_0": {} },
        { "tzgq_toast_slot_1@hud.tzgq_toast_slot_1": {} },
        { "tzgq_toast_slot_2@hud.tzgq_toast_slot_2": {} },
        ...(debugOverlay ? [{ "tzgq_debug_stack_line@hud.tzgq_debug_stack_line": {} }] : []),
      ],
    },
    tzgq_toast_factory: {
      type: "panel",
      size: ["100%", "100%"],
      factory: {
        name: "hud_title_text_factory",
        control_ids: { hud_title_text: "tzgq_toast_stack@hud.tzgq_toast_stack" },
      },
    },
    ...(debugOverlay ? buildDebugControls() : {}),
    tzgq_toast_root: {
      type: "panel",
      size: ["100%", "100%"],
      controls: rootControls,
    },
    root_panel: {
      modifications: [
        {
          array_name: "controls",
          operation: "insert_front",
          value: [{ "tzgq_toast_root@hud.tzgq_toast_root": {} }],
        },
      ],
    },
    ...titleHides,
  };
}
