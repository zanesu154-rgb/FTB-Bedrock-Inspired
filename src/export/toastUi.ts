export const CUSTOMHUD_PREFIX = "CUSTOMHUD:";
export const BTB_TOAST_PREFIX = "CUSTOMHUD:tzgq_toast:";
export const BTB_SLOT_TAG_LEN = 2; // "0:", "1:", "2:"
export const BTB_SLOT_ICON_LEN = 118; // 2 + 118 = 120
export const BTB_SLOT_TITLE_LEN = 80; // 120 + 80 = 200
export const BTB_SLOT_LEN = BTB_SLOT_TAG_LEN + BTB_SLOT_ICON_LEN + BTB_SLOT_TITLE_LEN;
export const BTB_MAX_SLOTS = 3;

export const TOAST_DEFAULT_ICON = "textures/items/book_enchanted";
export const TOAST_SOUND = "random.toast";

// Shared CUSTOMHUD: title-hiding convention (matches BedrockAdvancements & community CUSTOMHUD packs verbatim).
export const HIDE_CUSTOMHUD_EXPR = `((#hud_title_text_string - '${CUSTOMHUD_PREFIX}') = #hud_title_text_string)`;

const PREFIX_LEN = BTB_TOAST_PREFIX.length;
const IS_BTB_TOAST = `(('%.${PREFIX_LEN}s' * #hud_title_text_string) = '${BTB_TOAST_PREFIX}')`;
const ICON_SECTION_LEN = BTB_SLOT_TAG_LEN + BTB_SLOT_ICON_LEN;

function buildLatchBindings() {
  const bindings: Record<string, unknown>[] = [
    { binding_name: "#hud_title_text_string", binding_type: "global" },
    {
      binding_type: "view",
      source_property_name: IS_BTB_TOAST,
      target_property_name: "#visible",
    },
    {
      binding_type: "view",
      binding_condition: "always_when_visible",
      source_property_name: `(#hud_title_text_string - '${BTB_TOAST_PREFIX}')`,
      target_property_name: "#tzgq_body",
    },
    {
      binding_type: "view",
      binding_condition: "always_when_visible",
      source_property_name: `('%.${BTB_SLOT_LEN}s' * #tzgq_body)`,
      target_property_name: "#tzgq_slot0_raw",
    },
    {
      binding_type: "view",
      binding_condition: "always_when_visible",
      source_property_name: "(#tzgq_body - #tzgq_slot0_raw)",
      target_property_name: "#tzgq_after0",
    },
    {
      binding_type: "view",
      binding_condition: "always_when_visible",
      source_property_name: `('%.${BTB_SLOT_LEN}s' * #tzgq_after0)`,
      target_property_name: "#tzgq_slot1_raw",
    },
    {
      binding_type: "view",
      binding_condition: "always_when_visible",
      source_property_name: "(#tzgq_after0 - #tzgq_slot1_raw)",
      target_property_name: "#tzgq_slot2_raw",
    },
  ];
  for (let i = 0; i < BTB_MAX_SLOTS; i++) {
    bindings.push(
      {
        binding_type: "view",
        binding_condition: "always_when_visible",
        source_property_name: `('%.${ICON_SECTION_LEN}s' * #tzgq_slot${i}_raw)`,
        target_property_name: `#tzgq_s${i}_icon_raw`,
      },
      {
        binding_type: "view",
        binding_condition: "always_when_visible",
        source_property_name: `((#tzgq_s${i}_icon_raw - '${i}:') - '$')`,
        target_property_name: `#tzgq_s${i}_icon`,
      },
      {
        binding_type: "view",
        binding_condition: "always_when_visible",
        source_property_name: `(#tzgq_slot${i}_raw - #tzgq_s${i}_icon_raw)`,
        target_property_name: `#tzgq_s${i}_title_raw`,
      },
      {
        binding_type: "view",
        binding_condition: "always_when_visible",
        source_property_name: `(#tzgq_s${i}_title_raw - '$')`,
        target_property_name: `#tzgq_s${i}_title`,
      },
    );
  }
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
    bindings: [
      {
        binding_type: "view",
        source_control_name: "tzgq_toast_latch",
        source_property_name: `#tzgq_s${index}_icon`,
        target_property_name: "#tzgq_icon",
        resolve_sibling_scope: true,
      },
      {
        binding_type: "view",
        source_control_name: "tzgq_toast_latch",
        source_property_name: `#tzgq_s${index}_title`,
        target_property_name: "#tzgq_title",
        resolve_sibling_scope: true,
      },
      {
        binding_type: "view",
        source_property_name: "(not (#tzgq_title = ''))",
        target_property_name: "#visible",
      },
    ],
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
              source_property_name: "#tzgq_title",
              target_property_name: "#text",
              resolve_sibling_scope: true,
            },
          ],
        },
      },
    ],
  };
}

export function buildHudScreenUi() {
  return {
    namespace: "hud",
    tzgq_toast_latch: {
      type: "panel",
      size: [0, 0],
      bindings: buildLatchBindings(),
    },
    tzgq_toast_slot_0: buildToastSlot(0),
    tzgq_toast_slot_1: buildToastSlot(1),
    tzgq_toast_slot_2: buildToastSlot(2),
    tzgq_toast_root: {
      type: "panel",
      size: ["100%", "100%"],
      controls: [
        { "tzgq_toast_latch@hud.tzgq_toast_latch": {} },
        { "tzgq_toast_slot_0@hud.tzgq_toast_slot_0": {} },
        { "tzgq_toast_slot_1@hud.tzgq_toast_slot_1": {} },
        { "tzgq_toast_slot_2@hud.tzgq_toast_slot_2": {} },
      ],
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
    // Shared CUSTOMHUD: title-hiding convention using modifications insert_back only (never overwrites vanilla controls).
    hud_title_text: {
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
    },
  };
}
