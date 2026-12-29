import { uiColor } from "../skin/colors";
import { TOAST_FRAME, ownToastFrame, type BookToast } from "../skin/toast";
import { subtractAll } from "./uiExpression";
import { clampToastMaxVisible, TOAST_MAX_VISIBLE_DEFAULT } from "./contract";

export const CUSTOMHUD_PREFIX = "CUSTOMHUD:";
export const BTB_TOAST_PREFIX = "CUSTOMHUD:tzgq_toast:";
export const BTB_SHOW_PREFIX = "CUSTOMHUD:tzgq_toast:[s]";
export const BTB_HIDE_PAYLOAD = "CUSTOMHUD:tzgq_toast:[h]";
export const BTB_SLOT_TAG_LEN = 1; // "A".."E" (letter: remainders must never start with a digit)
export const BTB_SLOT_STATE_LEN = 1; // i = slide in, h = hold, o = slide out, u = move up
export const BTB_SLOT_ID_LEN = 5; // "q0001".."q9999" (letter q + 4 digits)
export const BTB_SLOT_ICON_LEN = 64; // max icon texture path length (<= 64)
export const BTB_SLOT_LEN = BTB_SLOT_TAG_LEN + BTB_SLOT_STATE_LEN + BTB_SLOT_ID_LEN + BTB_SLOT_ICON_LEN; // 71
export const BTB_MAX_SLOTS = TOAST_MAX_VISIBLE_DEFAULT; // default 5 (range 1..5; 5 slots = 24 + 5 * 71 = 379 chars)

export const TOAST_DEFAULT_ICON = "textures/items/book_enchanted";
export const TOAST_SOUND = "random.orb";
export const TOAST_TITLE_KEY_PREFIX = "tzgq.toast.";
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

const TAGSTATE_LEN = BTB_SLOT_TAG_LEN + BTB_SLOT_STATE_LEN; // 2
const HEAD_LEN = TAGSTATE_LEN + BTB_SLOT_ID_LEN; // 7
export const TOAST_SLOT_STEP = 34;
export const TOAST_SLOT_X = -4;
export const TOAST_SLOT_OFFSCREEN_X = 160;
export const TOAST_ANIM_SECONDS = 0.5;

const v = (src: string, tgt: string) => ({ binding_type: "view", source_property_name: src, target_property_name: tgt });

// BA-proven step-by-step parsing (no bracket literals inside subtraction).
function buildParseBindings(slotCount: number) {
  const bindings: Record<string, unknown>[] = [
    v(`(#tzgq_title - '${BTB_TOAST_PREFIX}')`, "#tzgq_stateful"),
    v("('%.3s' * #tzgq_stateful)", "#tzgq_state"),
    v("(#tzgq_stateful - #tzgq_state)", "#tzgq_body"),
    v("(#tzgq_state = '[s]')", "#tzgq_show"),
    v(`('%.${BTB_SLOT_LEN}s' * #tzgq_body)`, "#tzgq_s0_raw"),
  ];
  for (let i = 1; i < slotCount; i++) {
    const prevRest = i === 1 ? "#tzgq_body" : `#tzgq_after${i - 2}`;
    bindings.push(
      v(`(${prevRest} - #tzgq_s${i - 1}_raw)`, `#tzgq_after${i - 1}`),
      v(`('%.${BTB_SLOT_LEN}s' * #tzgq_after${i - 1})`, `#tzgq_s${i}_raw`),
    );
  }
  for (let i = 0; i < slotCount; i++) {
    bindings.push(
      v(`('%.${HEAD_LEN}s' * #tzgq_s${i}_raw)`, `#tzgq_s${i}_head`),
      v(`('%.${TAGSTATE_LEN}s' * #tzgq_s${i}_raw)`, `#tzgq_s${i}_tagstate`),
      v(`(#tzgq_s${i}_head - #tzgq_s${i}_tagstate)`, `#tzgq_s${i}_id`),
      v(subtractAll(`#tzgq_s${i}_raw`, `#tzgq_s${i}_head`, "'$'"), `#tzgq_s${i}_icon`),
      v(`('${TOAST_TITLE_KEY_PREFIX}' + #tzgq_s${i}_id)`, `#tzgq_s${i}_key`),
    );
  }
  return bindings;
}

function buildStackBindings(maxSlots: number) {
  // The factory makes a new stack for every title, so the stack reads its title directly. A separate control that kept
  // the last title used to sit in between; its #visible depended on the very title it stored, and the game reports that as a binding loop.
  return [
    { binding_name: "#hud_title_text_string" },
    v("#hud_title_text_string", "#tzgq_title"),
    ...buildParseBindings(maxSlots),
  ];
}

// Slot reads only the stack's #tzgq_title (proven readable via the STACK debug line, BA toast_header style:
// source_control_name = generated control + resolve_sibling_scope), then re-derives everything on itself.
function buildSlotBindings(index: number, bounty: boolean, ownHeadings: boolean, editing = 0) {
  const parts = "('%.1s' * #tzgq_id)";
  return [
    { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: "#tzgq_title", target_property_name: "#tzgq_title", resolve_sibling_scope: true },
    ...buildParseBindings(index + 1),
    v(`#tzgq_s${index}_id`, "#tzgq_id"),
    v(`#tzgq_s${index}_icon`, "#tzgq_icon"),
    v(`#tzgq_s${index}_key`, "#tzgq_title_key"),
    ...(ownHeadings ? [v(`(#tzgq_s${index}_key + '${TOAST_HEADING_SUFFIX}')`, "#tzgq_heading_key")] : []),
    ...(bounty ? [
      v(parts, "#tzgq_kind"),
      v(`(#tzgq_show and (not (${subtractAll("#tzgq_kind", "'q'", "'b'", "'f'", ...(editing ? ["'e'"] : []))} = #tzgq_kind)))`, "#visible"),
    ] : [v(editing ? `(#tzgq_show and ((${parts} = 'q') or (${parts} = 'e')))` : `(#tzgq_show and (${parts} = 'q'))`, "#visible")]),
    // The name of a quest changed in the game follows the last toast.
    ...(editing ? [v(`(${parts} = 'e')`, "#tzgq_own"),
      v(`(#tzgq_title - ('%.${BTB_SHOW_PREFIX.length + editing * BTB_SLOT_LEN}s' * #tzgq_title))`, "#tzgq_own_rest"),
      v("('\u00a7r' + #tzgq_own_rest)", "#tzgq_own_title")] : []),
  ];
}

// State letter of slot `index` inside $title_text: a fixed position, read as the difference of two '%.Ns' cuts.
function slotStateLetterExpr(index: number) {
  const pos = BTB_SHOW_PREFIX.length + index * BTB_SLOT_LEN + BTB_SLOT_TAG_LEN;
  return `(('%.${pos + 1}s' * $title_text) - ('%.${pos}s' * $title_text))`;
}

function buildSlotVariables(index: number) {
  // Only titles that really are [s] tzgq_toast payloads carry state letters; any other title (foreign pack, /title)
  // falls back to the default hold animation so slots stay put and nothing replays.
  const isBtb = `(('%.${BTB_SHOW_PREFIX.length}s' * $title_text) = '${BTB_SHOW_PREFIX}')`;
  return [
    { requires: `(${isBtb} and (${slotStateLetterExpr(index)} = 'i'))`, "$slot_offset": `@hud.tzgq_anim_in_${index}` },
    { requires: `(${isBtb} and (${slotStateLetterExpr(index)} = 'o'))`, "$slot_offset": `@hud.tzgq_anim_out_${index}` },
    { requires: `(${isBtb} and (${slotStateLetterExpr(index)} = 'u'))`, "$slot_offset": `@hud.tzgq_anim_up_${index}` },
  ];
}

function buildSlotAnims(maxSlots: number) {
  const anims: Record<string, unknown> = {};
  for (let i = 0; i < maxSlots; i++) {
    const y = 4 + i * TOAST_SLOT_STEP;
    const here = [TOAST_SLOT_X, y];
    const off = [TOAST_SLOT_OFFSCREEN_X, y];
    anims[`tzgq_anim_in_${i}`] = { anim_type: "offset", easing: "out_cubic", duration: TOAST_ANIM_SECONDS, from: off, to: here };
    anims[`tzgq_anim_out_${i}`] = { anim_type: "offset", easing: "in_cubic", duration: TOAST_ANIM_SECONDS, from: here, to: off, next: `@hud.tzgq_anim_off_${i}` };
    anims[`tzgq_anim_off_${i}`] = { anim_type: "offset", duration: 60, from: off, to: off };
    anims[`tzgq_anim_up_${i}`] = { anim_type: "offset", easing: "in_out_cubic", duration: TOAST_ANIM_SECONDS, from: [TOAST_SLOT_X, y + TOAST_SLOT_STEP], to: here };
  }
  return anims;
}

/** Where the texts stand in a toast of 160 × 32 units: glyphs begin one unit below y, so three units stay free above and below. The editor draws its picture from the same numbers. */
export const TOAST_SIZE = [160, 32] as const;
export const TOAST_ICON = { x: 8, size: 18 } as const;
export const TOAST_LINES = {
  heading: { x: 32, y: 5, width: 120, height: 10, scale: 1 },
  name: { x: 32, y: 17, width: 120, height: 10, scale: 1 },
} as const;
const linePlace = (line: keyof typeof TOAST_LINES) => {
  const { x, y, width, height, scale } = TOAST_LINES[line];
  return { font_scale_factor: scale, anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [width, height] };
};
/** After the toast's own language key: the first line, once a quest of the book has one of its own. */
export const TOAST_HEADING_SUFFIX = ".h";
/** `editing`: how many toasts a message holds, in books whose quests can be changed in the game. */
export type ToastLook = { toast?: BookToast; ownHeadings?: boolean; editing?: number };

function buildToastSlot(index: number, bounty: boolean, { toast, ownHeadings = false, editing = 0 }: ToastLook) {
  const slotName = `tzgq_toast_slot_${index}`;
  const heading = (text: string, kind: string) => ({
    type: "label", layer: 2, text, localize: true, color: toast?.colors?.heading ? uiColor(toast.colors.heading) : [1, 0.9, 0.3], shadow: true,
    ...linePlace("heading"),
    // With texts of their own, one label serves all kinds of toasts: the key it reads belongs to the toast.
    ...(bounty || ownHeadings ? { bindings: [
      ...(ownHeadings ? [{ binding_type: "view", source_control_name: slotName, source_property_name: "#tzgq_heading_key",
        target_property_name: "#text", resolve_sibling_scope: true }] : []),
      ...(bounty && !ownHeadings ? [{ binding_type: "view", source_control_name: slotName, source_property_name: "#tzgq_kind",
        target_property_name: "#tzgq_kind", resolve_sibling_scope: true },
      v(editing && kind === "q" ? "((#tzgq_kind = 'q') or (#tzgq_kind = 'e'))" : `(#tzgq_kind = '${kind}')`, "#visible")] : []),
    ] } : {}),
  });
  const title = (from: string, visible?: string) => ({
    type: "label", layer: 2, text: "#text", localize: true,
    color: toast?.colors?.name ? uiColor(toast.colors.name) : [1.0, 1.0, 1.0],
    shadow: true,
    ...linePlace("name"),
    max_size: [TOAST_LINES.name.width, TOAST_LINES.name.height],
    bindings: [
      { binding_type: "view", source_control_name: slotName, source_property_name: from, target_property_name: "#text", resolve_sibling_scope: true },
      ...(visible ? [
        { binding_type: "view", source_control_name: slotName, source_property_name: "#tzgq_own", target_property_name: "#tzgq_own", resolve_sibling_scope: true },
        v(visible, "#visible"),
      ] : []),
    ],
  });
  return {
    "$slot_offset|default": [TOAST_SLOT_X, 4 + index * TOAST_SLOT_STEP],
    variables: buildSlotVariables(index),
    type: "image",
    texture: ownToastFrame(toast) ? TOAST_FRAME : "textures/ui/greyBorder",
    nineslice_size: 4,
    anchor_from: "top_right",
    anchor_to: "top_right",
    size: [160, 32],
    offset: "$slot_offset",
    layer: 120,
    bindings: buildSlotBindings(index, bounty, ownHeadings, editing),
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
      { tzgq_toast_header: heading(ownHeadings ? "#text" : "tzgq.ui.toast_complete", "q") },
      ...(bounty && !ownHeadings ? [
        { tzgq_bounty_complete_header: heading("tzgq.ui.bounty_complete", "b") },
        { tzgq_bounty_failed_header: heading("tzgq.ui.bounty_failed", "f") },
      ] : []),
      { tzgq_toast_title: title("#tzgq_title_key", editing ? "(not #tzgq_own)" : undefined) },
      ...(editing ? [{ tzgq_toast_own_title: { ...title("#tzgq_own_title", "#tzgq_own"), localize: false } }] : []),
    ],
  };
}

// Debug lines live INSIDE tzgq_toast_stack (driven by the stack's own properties; same read pattern as the working STACK line).
const STACK_DEBUG_LINES: [string, string, string, number][] = [
  ["tzgq_debug_stack_line", "STACK", "#tzgq_title", 40],
  ["tzgq_debug_stateful_line", "STATEFUL", "#tzgq_stateful", 40],
  ["tzgq_debug_state_line", "STATE", "#tzgq_state", 8],
  ["tzgq_debug_body_line", "BODY", "#tzgq_body", 40],
  ["tzgq_debug_id_line", "ID0", "#tzgq_s0_id", 8],
  ["tzgq_debug_tagstate_line", "TAGST0", "#tzgq_s0_tagstate", 4],
  ["tzgq_debug_icon_line", "ICON0", "#tzgq_s0_icon", 70],
  ["tzgq_debug_key_line", "KEY0", "#tzgq_s0_key", 40],
];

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
    ...Object.fromEntries(
      STACK_DEBUG_LINES.map(([name, label, prop, len], i) => [
        name,
        {
          type: "label",
          layer: 201,
          text: "#text",
          localize: false,
          shadow: true,
          color: [0.4, 1, 0.4],
          font_scale_factor: 0.7,
          anchor_from: "top_left",
          anchor_to: "top_left",
          offset: [8, 54 + i * 11],
          size: [300, 12],
          bindings: [
            { binding_type: "view", source_control_name: "tzgq_toast_stack", source_property_name: prop, target_property_name: "#dbg_src", resolve_sibling_scope: true },
            { binding_type: "view", source_property_name: `('${label}: ' + ('%.${len}s' * #dbg_src))`, target_property_name: "#text" },
          ],
        },
      ]),
    ),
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
      size: [310, 46],
      layer: 200,
      bindings: [
        { binding_name: "#hud_title_text_string" },
        { binding_type: "view", source_property_name: "('RAW: ' + ('%.60s' * #hud_title_text_string))", target_property_name: "#dbg_raw" },
        { binding_type: "view", source_property_name: "('T400:' + ('%.18s' * (#hud_title_text_string - ('%.400s' * #hud_title_text_string))) + ' | T500:' + ('%.18s' * (#hud_title_text_string - ('%.500s' * #hud_title_text_string))))", target_property_name: "#dbg_tail" },
      ],
      controls: [
        debugLabel("dbg_line_raw", "#dbg_raw", 4),
        debugLabel("dbg_line_tail", "#dbg_tail", 32),
      ],
    },
  };
}

export function buildHudScreenUi(debugOverlay = TOAST_DEBUG_OVERLAY, maxSlots = TOAST_MAX_VISIBLE_DEFAULT, bounty = false, look: ToastLook = {}) {
  const slotCount = clampToastMaxVisible(maxSlots);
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

  const slotDefs: Record<string, unknown> = {};
  const stackControls: Record<string, unknown>[] = [];
  for (let i = 0; i < slotCount; i++) {
    slotDefs[`tzgq_toast_slot_${i}`] = buildToastSlot(i, bounty, look.editing ? { ...look, editing: slotCount } : look);
    stackControls.push({ [`tzgq_toast_slot_${i}@hud.tzgq_toast_slot_${i}`]: {} });
  }
  if (debugOverlay) {
    for (const [name] of STACK_DEBUG_LINES) {
      stackControls.push({ [`${name}@hud.${name}`]: {} });
    }
  }

  const rootControls: Record<string, unknown>[] = [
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
    ...buildSlotAnims(slotCount),
    ...slotDefs,
    tzgq_toast_stack: {
      type: "panel",
      size: ["100%", "100%"],
      clips_children: true,
      bindings: buildStackBindings(slotCount),
      controls: stackControls,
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
