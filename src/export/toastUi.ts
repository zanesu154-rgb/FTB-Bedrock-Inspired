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

function buildSlotBindings(index: number) {
  const bindings: Record<string, unknown>[] = [
    {
      binding_type: "view",
      source_control_name: "tzgq_toast_latch",
      source_property_name: "#tzgq_toast_title",
      target_property_name: "#tzgq_latched",
      resolve_sibling_scope: true,
    },
    {
      binding_type: "view",
      source_property_name: `(#tzgq_latched - '${BTB_SHOW_PREFIX}')`,
      target_property_name: "#tzgq_body",
    },
    {
      binding_type: "view",
      source_property_name: `('%.${BTB_SLOT_LEN}s' * #tzgq_body)`,
      target_property_name: "#tzgq_s0_raw",
    },
  ];
  let slotRawProp = "#tzgq_s0_raw";
  if (index >= 1) {
    bindings.push(
      {
        binding_type: "view",
        source_property_name: "(#tzgq_body - #tzgq_s0_raw)",
        target_property_name: "#tzgq_after0",
      },
      {
        binding_type: "view",
        source_property_name: `('%.${BTB_SLOT_LEN}s' * #tzgq_after0)`,
        target_property_name: "#tzgq_s1_raw",
      },
    );
    slotRawProp = "#tzgq_s1_raw";
  }
  if (index >= 2) {
    bindings.push(
      {
        binding_type: "view",
        source_property_name: "(#tzgq_after0 - #tzgq_s1_raw)",
        target_property_name: "#tzgq_after1",
      },
      {
        binding_type: "view",
        source_property_name: `('%.${BTB_SLOT_LEN}s' * #tzgq_after1)`,
        target_property_name: "#tzgq_s2_raw",
      },
    );
    slotRawProp = "#tzgq_s2_raw";
  }
  bindings.push(
    {
      binding_type: "view",
      source_property_name: `('%.${HEAD_LEN}s' * ${slotRawProp})`,
      target_property_name: "#tzgq_head_raw",
    },
    {
      binding_type: "view",
      source_property_name: `((#tzgq_head_raw - '${index}:') - '$')`,
      target_property_name: "#tzgq_id",
    },
    {
      binding_type: "view",
      source_property_name: `(${slotRawProp} - #tzgq_head_raw)`,
      target_property_name: "#tzgq_icon_raw",
    },
    {
      binding_type: "view",
      source_property_name: "(#tzgq_icon_raw - '$')",
      target_property_name: "#tzgq_icon",
    },
    {
      binding_type: "view",
      source_property_name: `('${TOAST_TITLE_KEY_PREFIX}' + #tzgq_id)`,
      target_property_name: "#tzgq_title_key",
    },
    {
      binding_type: "view",
      // Must start with CUSTOMHUD:tzgq_toast:[s] AND have a non-empty 4-digit quest id.
      source_property_name: `((('%.${SHOW_PREFIX_LEN}s' * #tzgq_latched) = '${BTB_SHOW_PREFIX}') and (not (#tzgq_id = '')))`,
      target_property_name: "#visible",
    },
  );
  return bindings;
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
        { binding_type: "view", source_control_name: "tzgq_toast_slot_0", source_property_name: "#tzgq_body", target_property_name: "#dbg_body_src", resolve_sibling_scope: true },
        { binding_type: "view", source_property_name: "('BODY: ' + ('%.40s' * #dbg_body_src))", target_property_name: "#dbg_body" },
        { binding_type: "view", source_control_name: "tzgq_toast_slot_0", source_property_name: "#tzgq_icon", target_property_name: "#dbg_icon_src", resolve_sibling_scope: true },
        { binding_type: "view", source_property_name: "('ICON: ' + #dbg_icon_src)", target_property_name: "#dbg_icon" },
        { binding_type: "view", source_control_name: "tzgq_toast_slot_0", source_property_name: "#tzgq_title_key", target_property_name: "#dbg_title_src", resolve_sibling_scope: true },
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
    { "tzgq_toast_slot_0@hud.tzgq_toast_slot_0": {} },
    { "tzgq_toast_slot_1@hud.tzgq_toast_slot_1": {} },
    { "tzgq_toast_slot_2@hud.tzgq_toast_slot_2": {} },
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
