export const CUSTOMHUD_PREFIX = "CUSTOMHUD:";
export const BTB_TOAST_PREFIX = "CUSTOMHUD:tzgq_toast:";
export const BTB_SHOW_PREFIX = "CUSTOMHUD:tzgq_toast:[s]";
export const BTB_HIDE_PAYLOAD = "CUSTOMHUD:tzgq_toast:[h]";
export const BTB_SLOT_TAG_LEN = 2; // "0:", "1:", "2:"
export const BTB_SLOT_ICON_LEN = 118; // 2 + 118 = 120
export const BTB_SLOT_TITLE_LEN = 80; // 120 + 80 = 200
export const BTB_SLOT_LEN = BTB_SLOT_TAG_LEN + BTB_SLOT_ICON_LEN + BTB_SLOT_TITLE_LEN;
export const BTB_MAX_SLOTS = 3;

export const TOAST_DEFAULT_ICON = "textures/items/book_enchanted";
export const TOAST_SOUND = "random.toast";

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
const ICON_SECTION_LEN = BTB_SLOT_TAG_LEN + BTB_SLOT_ICON_LEN; // 120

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
    bindings.push({
      binding_type: "view",
      source_property_name: "(#tzgq_after0 - #tzgq_s1_raw)",
      target_property_name: "#tzgq_s2_raw",
    });
    slotRawProp = "#tzgq_s2_raw";
  }
  bindings.push(
    {
      binding_type: "view",
      source_property_name: `('%.${ICON_SECTION_LEN}s' * ${slotRawProp})`,
      target_property_name: "#tzgq_icon_raw",
    },
    {
      binding_type: "view",
      source_property_name: `((#tzgq_icon_raw - '${index}:') - '$')`,
      target_property_name: "#tzgq_icon",
    },
    {
      binding_type: "view",
      source_property_name: `(${slotRawProp} - #tzgq_icon_raw)`,
      target_property_name: "#tzgq_title_raw",
    },
    {
      binding_type: "view",
      source_property_name: "(#tzgq_title_raw - '$')",
      target_property_name: "#tzgq_title",
    },
    {
      binding_type: "view",
      // Must start with CUSTOMHUD:tzgq_toast:[s] AND have a non-empty title (undefined/empty stays hidden).
      source_property_name: `((('%.${SHOW_PREFIX_LEN}s' * #tzgq_latched) = '${BTB_SHOW_PREFIX}') and (not (#tzgq_title = '')))`,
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

  return {
    namespace: "hud",
    tzgq_toast_latch: {
      type: "panel",
      size: [0, 0],
      property_bag: {
        "#tzgq_toast_title": "",
      },
      bindings: [
        { binding_name: "#hud_title_text_string", binding_type: "global" },
        {
          binding_type: "view",
          binding_condition: "visibility_changed",
          source_property_name: "#hud_title_text_string",
          target_property_name: "#tzgq_toast_title",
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
    ...titleHides,
  };
}
