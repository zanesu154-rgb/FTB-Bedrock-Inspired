export const TOAST_PREFIX = "tzgq.t.";
export const TOAST_ICON_FIELD_LEN = 150;
export const TOAST_DEFAULT_ICON = "textures/items/book_enchanted";
export const TOAST_SOUND = "random.toast";

const PREFIX_LEN = TOAST_PREFIX.length;
const IS_TOAST = `(('%.${PREFIX_LEN}s' * #text) = '${TOAST_PREFIX}')`;
// Hide both BTB (tzgq.t.) and WUPO (toast.) raw toast messages using WUPO's §␛ prefix check joined with `and` (no `or`).
export const HIDE_TOAST_EXPR =
  `((('§␛' + #text + '§r') - ('§␛' + '${TOAST_PREFIX}') = ('§␛' + #text + '§r')) and ` +
  `(('§␛' + #text + '§r') - ('§␛' + 'toast.') = ('§␛' + #text + '§r')))`;

export function buildHudScreenUi() {
  return {
    namespace: "hud",
    tzgq_toast_in: {
      anim_type: "offset",
      easing: "out_sine",
      from: [180, 4],
      to: [-4, 4],
      duration: 0.6,
      next: "@hud.tzgq_toast_wait",
    },
    tzgq_toast_wait: {
      anim_type: "wait",
      duration: 3.5,
      next: "@hud.tzgq_toast_out",
    },
    tzgq_toast_out: {
      anim_type: "offset",
      easing: "in_sine",
      from: [-4, 4],
      to: [180, 4],
      duration: 0.6,
      // Matches WUPO MS_RP/ui/hud_screen.json:4426 so chat_item_factory removes the slot and later toasts shift up.
      destroy_at_end: "chat_grid_item",
    },
    tzgq_toast_box: {
      type: "image",
      texture: "textures/ui/greyBorder",
      nineslice_size: 4,
      anchor_from: "top_right",
      anchor_to: "top_right",
      size: [160, 32],
      offset: "@hud.tzgq_toast_in",
      layer: 120,
      bindings: [
        { binding_name: "#text" },
        { binding_type: "view", source_property_name: IS_TOAST, target_property_name: "#visible" },
        { binding_type: "view", source_property_name: `(#text - '${TOAST_PREFIX}')`, target_property_name: "#tzgq_rem" },
        { binding_type: "view", source_property_name: `('%.${TOAST_ICON_FIELD_LEN}s' * #tzgq_rem)`, target_property_name: "#tzgq_icon_field" },
        { binding_type: "view", source_property_name: "(#tzgq_icon_field - '$')", target_property_name: "#tzgq_icon" },
        { binding_type: "view", source_property_name: "(#tzgq_rem - #tzgq_icon_field)", target_property_name: "#tzgq_title" },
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
                source_control_name: "tzgq_toast_box",
                source_property_name: "#tzgq_icon",
                target_property_name: "#texture",
                resolve_sibling_scope: true,
              },
              {
                binding_type: "view",
                binding_condition: "once",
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
            localize: false,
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
                source_control_name: "tzgq_toast_box",
                source_property_name: "#tzgq_title",
                target_property_name: "#text",
                resolve_sibling_scope: true,
              },
            ],
          },
        },
      ],
    },
    tzgq_toast_panel: {
      type: "panel",
      anchor_from: "top_right",
      anchor_to: "top_right",
      // Matches WUPO MS_RP/ui/hud_screen.json:4291.
      size: ["100%", "100%cm + 0.5px"],
      controls: [{ "tzgq_toast_box@hud.tzgq_toast_box": {} }],
    },
    tzgq_toast_factory: {
      type: "stack_panel",
      size: ["100%", "100%"],
      factory: {
        name: "chat_item_factory",
        control_ids: {
          chat_item: "tzgq_toast_panel@hud.tzgq_toast_panel",
        },
      },
    },
    root_panel: {
      modifications: [
        {
          array_name: "controls",
          operation: "insert_front",
          value: [{ "tzgq_toast_factory@hud.tzgq_toast_factory": {} }],
        },
      ],
    },
    // Child-control modifications (never overwrite bindings/controls).
    // Vanilla hud_screen.json (Mojang/bedrock-samples:1013-1048): chat_grid_item -> chat_background -> chat_text@chat_label.
    "chat_grid_item/chat_background": {
      modifications: [
        {
          array_name: "bindings",
          operation: "insert_back",
          value: [
            { binding_name: "#text" },
            {
              binding_type: "view",
              source_property_name: HIDE_TOAST_EXPR,
              target_property_name: "#visible",
            },
          ],
        },
      ],
    },
    "chat_grid_item/chat_background/chat_text": {
      modifications: [
        {
          array_name: "bindings",
          operation: "insert_back",
          value: [
            {
              binding_type: "view",
              source_property_name: HIDE_TOAST_EXPR,
              target_property_name: "#visible",
            },
          ],
        },
      ],
    },
    // WUPO hud_screen.json (MS_RP/ui/hud_screen.json:55-102): chat_grid_item -> chat_text_panel -> chat_text@chat_label -> chat_background.
    "chat_grid_item/chat_text_panel/chat_text": {
      modifications: [
        {
          array_name: "bindings",
          operation: "insert_back",
          value: [
            {
              binding_type: "view",
              source_property_name: HIDE_TOAST_EXPR,
              target_property_name: "#visible",
            },
          ],
        },
      ],
    },
    "chat_grid_item/chat_text_panel/chat_text/chat_background": {
      modifications: [
        {
          array_name: "bindings",
          operation: "insert_back",
          value: [
            {
              binding_type: "view",
              source_property_name: HIDE_TOAST_EXPR,
              target_property_name: "#visible",
            },
          ],
        },
      ],
    },
  };
}

export function buildChatScreenUi() {
  return {
    namespace: "chat",
    // Vanilla chat_screen.json (Mojang/bedrock-samples:276-294) & WUPO (MS_RP/ui/chat_screen.json:2-10):
    // append #visible view binding on child label messages_text/text via modifications (never overwrite bindings).
    "messages_text/text": {
      modifications: [
        {
          array_name: "bindings",
          operation: "insert_back",
          value: [
            {
              binding_type: "view",
              source_property_name: HIDE_TOAST_EXPR,
              target_property_name: "#visible",
            },
          ],
        },
      ],
    },
  };
}
