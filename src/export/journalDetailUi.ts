import type { LangPack } from "../schema/lang";
import {
  conditionArt, detailConfirmation, detailMarker, detailRewardDialogs,
  DETAIL_LIMIT, DETAIL_PANEL_MARKER, DETAIL_PIN_SLOT, DETAIL_PROGRESS_START,
  gate, rewardArt, rewardCountText, rewardTooltipExtra, tooltipButton,
} from "./detailUi";
import { resolveIconControl, type IconStripRegistry, type UsedFlipAnimations } from "./iconSequence";
import { JOURNAL_BOOK, JOURNAL_RIGHT_CONTENT, journalScroll, slotCount, stampColors } from "./journal";
import type { UiControl } from "./jsonUi";
import type { BuiltPage } from "./layout";
import { lotteryAnimated } from "./lottery";
type Group = Record<string, UiControl>;
type Length = number | string;
const collection = "container_items";
const panel = { type: "collection_panel", collection_name: collection };
const ink: UiControl["color"] = [0.23, 0.17, 0.13];
const faded: UiControl["color"] = [0.43, 0.37, 0.3];
const full = "100%";
const box = (x: Length, y: Length, width: Length, height: Length): UiControl => ({
  anchor_from: "top_left", anchor_to: "top_left", offset: [x, y], size: [width, height],
});
const image = (name: string, position = box(0, 0, full, full)): UiControl => ({
  ...position, type: "image", texture: "textures/tzgq/journal/journal_" + name, keep_ratio: false,
});
const label = (text: string, position: UiControl, scale = 1): UiControl => ({
  ...position, type: "label", text, localize: true, layer: 3, color: ink, font_scale_factor: scale,
  shadow: false, text_alignment: "left", allow_clipping: true,
});

// Same control type, collection index and bindings as the BTB condition count.
// Only the box, font size and ink change for the paper page.
function slotCountLabel(slot: number, position: UiControl, scale: number, align: "left" | "right" = "left"): UiControl {
  return {
    ...panel, ...position, layer: 5,
    controls: [{ text: {
      ...box(0, 0, full, full), type: "label", text: "#text", localize: false,
      color: ink, shadow: false, text_alignment: align, font_scale_factor: scale, allow_clipping: false,
      collection_index: slot,
      bindings: [{
        binding_name: "#hover_text", binding_type: "collection",
        binding_collection_name: collection, binding_condition: "always",
      }, {
        binding_type: "view", source_property_name: "(((#hover_text - '§f') - '§o') - '§r')", target_property_name: "#text",
      }],
    } }],
  };
}

function progress(slot: number, position: UiControl, scale = 0.8): UiControl {
  return slotCountLabel(slot, position, scale);
}

function action(slot: number, caption: string, position: UiControl, icon?: string, marker = "|enabled|"): UiControl {
  return {
    ...panel, ...position, layer: 5,
    controls: [
      { background: image("button_default") },
      { caption: {
        type: "panel", layer: 8, anchor_from: "center", anchor_to: "center", size: ["100%", "100%"],
        controls: [
          ...(icon ? [{ icon: { ...image("icon_" + icon, box(4, 3, 8, 8)), anchor_from: "left_middle", anchor_to: "left_middle", offset: [4, 0] as [number, number], layer: 3 } }] : []),
          { text: {
            ...label("tzgq.ui." + caption, {}, 0.75), size: ["default", "default"] as [string, string],
            anchor_from: "center", anchor_to: "center", offset: (icon ? [5, 0] : [0, 0]) as [number, number], text_alignment: "center",
          } },
        ],
      } },
      { press: gate(marker, slot, {
        ...box(0, 0, full, full), type: "button", layer: 6,
        consume_hover_events: true, sound_name: "random.click", hover_control: "highlight", pressed_control: "pressed",
        button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
          from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
        })),
        controls: [{ highlight: image("button_hover") }, { pressed: image("button_pressed") }],
      }) },
    ],
  };
}

// The right page is 60% - 20px of the book and inset by 12px. Center shared
// dialogs over the whole book, with the same input shield as graph details.
const nearWhite = (color: UiControl["color"]) => !color || color.every(channel => channel >= 0.9);

// Graph dialogs use the vanilla canvas and white labels. Journal dialogs use the
// paper sheet, journal buttons, and ink so the text stays readable.
function paperDialog(control: UiControl): UiControl {
  const walk = (item: UiControl) => {
    if (item.texture === "textures/tzgq/start_canvas") item.texture = "textures/tzgq/journal/journal_sheet";
    const face = item.controls?.find(group => group.face)?.face;
    if (face?.texture === "textures/tzgq/start_hover") {
      face.texture = "textures/tzgq/journal/journal_button_default";
      const press = item.controls?.find(group => group.press)?.press;
      const highlight = press?.controls?.find(group => group.highlight)?.highlight;
      if (highlight) highlight.texture = "textures/tzgq/journal/journal_button_hover";
      if (press && !press.controls?.some(group => group.pressed)) {
        press.pressed_control = "pressed";
        press.controls = [...(press.controls ?? []), { pressed: {
          ...highlight, texture: "textures/tzgq/journal/journal_button_pressed",
        } }];
      }
    }
    if (item.type === "label" && nearWhite(item.color)) {
      item.color = ink;
      item.shadow = false;
    }
    for (const group of item.controls ?? []) Object.values(group).forEach(walk);
  };
  walk(control);
  return control;
}

const JOURNAL_DIALOG_WIDTH = Math.round(JOURNAL_BOOK[0] * 0.6);

function placeButton(button: UiControl, x: number | string, y: number | string, width: number) {
  button.offset = [x, y];
  button.size = [width, 16];
  button.anchor_from = "top_left";
  button.anchor_to = "top_left";
  const press = button.controls?.find(group => group.press)?.press;
  if (press) press.size = [width, 16];
  const caption = button.controls?.find(group => group.caption)?.caption;
  if (caption) caption.size = [width - 2, 12];
}

// Width is 60% of the book. Height follows 8 + text + 8 + 16 + 8.
function compactDialog(control: UiControl): UiControl {
  const dialog = control.controls?.find(group => group.dialog)?.dialog;
  if (!dialog) return control;
  const width = JOURNAL_DIALOG_WIDTH;
  const inner = width - 16;
  const buttonWidth = Math.floor((inner - 6) / 2);
  dialog.size = [width, "100%c"];
  const frame = dialog.controls?.find(group => group.frame)?.frame;
  if (frame) frame.size = [width, "100%c"];
  dialog.anchor_from = "center";
  dialog.anchor_to = "center";
  dialog.offset = [0, 0];
  const prompts = (dialog.controls ?? []).filter(group => {
    const item = Object.values(group)[0];
    return item?.type === "label";
  });
  for (const group of prompts) {
    const item = Object.values(group)[0];
    item.offset = [8, 8];
    item.size = [inner, "default"];
    item.anchor_from = "top_left";
    item.anchor_to = "top_left";
  }
  const buttons = (dialog.controls ?? []).flatMap(group => Object.entries(group))
    .filter(([, item]) => item.controls?.some(child => child.press));
  buttons.forEach(([, item], index) => {
    const x = buttons.length === 1 ? Math.round((width - buttonWidth) / 2) : 8 + index * (buttonWidth + 6);
    placeButton(item, x, 0, buttons.length === 1 ? inner : buttonWidth);
  });
  const extras = (dialog.controls ?? []).filter(group => !group.frame && !prompts.includes(group)
    && !buttons.some(([name]) => group[name]));
  // Content height: top pad, prompt, gap, button, bottom pad. The prompt uses default height,
  // so the dialog grows with the wrapped text instead of a fixed frame.
  const bodyControls: Group[] = [
    { pad_top: { type: "panel", size: [width, 8] } },
    ...prompts.map(group => {
      const [name, item] = Object.entries(group)[0];
      return { [name]: { ...item, offset: [8, 0] as [number, number], size: [inner, "default"] as [number, string] } };
    }),
    ...extras,
    { pad_mid: { type: "panel", size: [width, 8] } },
    { journal_dialog_actions: {
      type: "panel", size: [width, 16],
      controls: buttons.map(([name, item]) => ({ [name]: item })),
    } },
    { pad_bottom: { type: "panel", size: [width, 8] } },
  ];
  dialog.controls = [
    ...(dialog.controls ?? []).filter(group => group.frame),
    { journal_dialog_body: {
      type: "stack_panel", orientation: "vertical", size: [width, "100%c"],
      controls: bodyControls,
    } },
  ];
  return control;
}

function modal(control: UiControl): UiControl {
  return {
    ...compactDialog(paperDialog(control)), layer: 120, anchor_from: "top_left", anchor_to: "top_left",
    size: [...JOURNAL_BOOK], offset: [-JOURNAL_RIGHT_CONTENT.x, -JOURNAL_RIGHT_CONTENT.y],
  };
}

function sharedControls(d: number): UiControl {
  const stamps = (Object.keys(stampColors) as (keyof typeof stampColors)[]).map(state => {
    const hex = stampColors[state];
    const channel = (i: number) => parseInt(hex.slice(i, i + 2), 16) / 255;
    const color: UiControl["color"] = [channel(1), channel(3), channel(5)];
    return { state, color, key: state === "complete" ? "done" : state };
  });
  const stampPosition = box("100% - 55px", 1, 54, 14);
  const pinPosition = box(0, 0, "50% - 2px", full);
  const claimPosition = box("50% + 2px", 0, "50% - 2px", full);
  return gate(DETAIL_PANEL_MARKER, 0, {
    ...panel, size: [full, full], layer: 3,
    controls: [
      ...stamps.map(({state, key, color}) => ({ ["stamp_" + state]: gate("|" + state + "|", d + 4, {
        ...panel, ...box("100% - 55px", 0, 50, 12),
        controls: [
          { caption: { ...label("tzgq.ui.journal_" + key, {}, 0.8), color, text_alignment: "center",
            anchor_from: "right_middle", anchor_to: "right_middle" } },
          { border: { ...image("stamp"), anchor_from: "right_middle", anchor_to: "right_middle",
            offset: [3, -1], size: ["100%sm + 8px", "100%sm + 6px"], layer: 1, color } },
        ],
      }) })),
      { cooldown: gate("|cooldown|", d + 4, {
        ...panel, ...stampPosition, controls: [{ time: progress(d + 2, box(0, 0, full, full)) }],
      }) },
      { footer: {
        ...panel, ...box(0, "100% - 14px", "100% - 16px", 14),
        controls: [
          ...["pin", "unpin", "pin_limit"].map(tag => {
            const key = tag === "unpin" ? "unpin" : "pin";
            return { [tag]: gate("|" + tag + "|", d + DETAIL_PIN_SLOT, action(d + DETAIL_PIN_SLOT, key, pinPosition, key, "|" + tag + "|")) };
          }),
          ...["claim", "claim_all_quest", "inspect"].map(tag => ({
            [tag]: gate("|" + tag + "|", d + 1, action(d + 1, tag, claimPosition)),
          })),
        ],
      } },
      { confirmation: modal(detailConfirmation(d, "journal")) },
    ],
  });
}

function quantity(x: number, y: number, text: string): UiControl {
  return { ...box(x, y, 18, 18), type: "panel", layer: 8, controls: [{ quantity: {
    type: "label", text, localize: false, color: [1, 1, 1], shadow: true, text_alignment: "right",
    font_scale_factor: 0.5, layer: 9, size: [16, 7],
    anchor_from: "bottom_right", anchor_to: "bottom_right", offset: [-1, -1],
  } }] };
}

function heading(section: string, amount: UiControl): UiControl {
  return { ...panel, ...box(0, 0, full, 14), controls: [{ line: {
    type: "stack_panel", orientation: "horizontal", size: [full, 9],
    anchor_from: "bottom_left", anchor_to: "bottom_left",
    controls: [
      { caption: { ...label("tzgq.ui.journal_" + section, {}, 0.85), size: ["default", 9] } },
      { gap_left: { type: "panel", size: [3, 9] } },
      { dots: { type: "panel", size: ["fill", 9], controls: [{ line: {
        ...image("dots"), tiled: true, size: ["100%", 1],
        anchor_from: "bottom_left", anchor_to: "bottom_left", offset: [0, -1],
      } }] } },
      { gap_right: { type: "panel", size: [3, 9] } },
      { amount: { ...amount, size: ["default", 9], text_alignment: "right" } },
    ],
  } }] };
}

// The slot carries the filled width in UI units alongside the ordinary condition-state tag. Each
// condition index shares one definition across all quests in the book.
function progressBar(slot: number): UiControl {
  return {
    ...panel, ...box(0, 0, full, full), controls: [
      { track: image("bar_bg") },
      ...Array.from({ length: 59 }, (_, i) => ({
        ["fill_" + (i + 2)]: gate("|bar:" + (i + 2) + "|", slot,
          { ...image("bar_fill", box(0, 0, i + 2, 3)), layer: 1 }),
      })),
    ],
  };
}

export function journalDetails(
  pages: BuiltPage[], language: LangPack | undefined, textures: ReadonlyMap<string, string>,
  strips?: IconStripRegistry, animations?: UsedFlipAnimations, _timeIcons?: { day: boolean; night: boolean },
  foreground?: (id: string, questKey?: string) => string,
) {
  const definitions: Group = {};
  const controls: Group[] = [];
  const d = pages.find(page => page.details?.length)?.detailStart;
  if (d === undefined) return { controls, definitions };
  const icon = (texture: string, position: UiControl) => resolveIconControl(texture, position, strips, animations, { layer: 2 });
  const viewport = { minX: -120, maxX: 184, minY: -56, maxY: 40 };
  for (const page of pages) for (const { quest, id } of page.details ?? []) {
    const prefix = "tzgq.detail." + id;
    const body = "journal_body_" + id.replaceAll("-", "_");
    const amount = box("100% - 24px", 0, 24, full);
    const rewards: Group[] = [];
    quest.rewards.slice(0, DETAIL_LIMIT).forEach((reward, i) => {
      const x = i * 22;
      const key = prefix + ".reward." + i;
      const count = slotCount(rewardCountText(reward));
      const hint = reward.type === "choice" ? "choose" : lotteryAnimated(reward) ? "lottery" : "claim";
      rewards.push(
        { ["reward_slot_" + i]: image("slot", box(x, 0, 18, 18)) },
        { ["reward_icon_" + i]: icon(rewardArt(reward, textures), box(x + 2, 2, 14, 14)) },
        { ["reward_claimable_" + i]: gate("|show_claimable|", d + 11 + i, {
          ...image("badge_claimable", box(x + 12, 12, 7, 7)), layer: 12,
        }) },
        { ["reward_done_" + i]: gate("|show_claimed|", d + 11 + i, {
          ...image("badge_done", box(x + 12, 12, 7, 7)), layer: 12,
        }) },
        { ["reward_target_" + i]: tooltipButton(d + 23 + i, x, 0, key, "tzgq.ui.detail_click_" + hint,
          language, undefined, viewport, rewardTooltipExtra(reward, key), "|show_hint|") },
      );
      // Claimable and claimed slots use a status badge; the count stays in the hover text.
      if (count !== undefined) rewards.push({ ["reward_count_" + i]: gate("|show_qty|", d + 11 + i, quantity(x, 0, count)) });
    });

    // Auto-height text plus fixed-size entry rows scroll together. The title
    // and the action strip stay accessible even on short screens.
    definitions[body] = {
      ...box(0, 0, full, "100%c"), type: "stack_panel", orientation: "vertical",
      controls: [
        { description: { ...label(quest.descriptionKey, box(0, 0, full, "default"), 0.9), color: faded } },
        ...(page.related?.[quest.id] ? [{ related: gate("|related|", d + 3,
          action(d + 3, "journal_related", box(0, 0, "50%", 14))) }] : []),
        { tasks_gap: { type: "panel", size: ["100%", 4] } },
        { tasks: heading("tasks", slotCountLabel(d + 37, {}, 0.8, "right").controls![0].text) },
        ...quest.conditions.slice(0, DETAIL_LIMIT).map((entry, i): Group => {
          const status = d + 5 + i;
          const bar = "journal_progress_" + i;
          definitions[bar] ??= progressBar(status);
          const caption = entry.type === "checkmark" ? "verify" : entry.type === "collect" && entry.consume ? "submit" : "auto";
          return { ["condition_" + i]: {
            ...panel, ...box(0, 0, full, 23),
            controls: [
              { slot: image("slot", box(0, 2, 18, 18)) },
              { done: gate("|done|", status, { ...image("slot_done", box(0, 2, 18, 18)), layer: 1 }) },
              ...("count" in entry && slotCount(entry.count) ? [{ quantity: gate("|show_qty|", status, quantity(0, 2, String(entry.count))) }] : []),
              { target: icon(conditionArt(entry, textures), box(2, 4, 14, 14)) },
              { name: { ...label(prefix + ".condition." + i, box(22, 0, "100% - 64px", 11), 0.8),
                anchor_from: "top_left", anchor_to: "top_left" } },
              { badge: gate("|done|", status, { ...image("badge_done", box(12, 14, 7, 7)), layer: 12 }) },
              { count: gate("|show_count|", status, slotCountLabel(d + DETAIL_PROGRESS_START + i, box(22, 12, 22, 9), 0.65)) },
              { completed: gate("|show_done|", status, {
                ...label("tzgq.ui.journal_done", box(22, 12, 40, 10), 0.75),
                color: [91 / 255, 140 / 255, 58 / 255],
              }) },
              // Count ends at x 44; the bar starts 3px later. y 15 centres the 3px bar on the label.
              { ["bar@chest." + bar]: gate("|show_bar|", status, box(47, 15, 60, 3)) },
              { action: gate("|show_action|", status, action(d + 17 + i, "journal_" + caption, {
                ...box(-1, 0, 38, 14), anchor_from: "right_middle", anchor_to: "right_middle",
              })) },
            ],
          } };
        }),
        { rewards: heading("rewards", { ...label(String(quest.rewards.length), amount, 0.8), localize: false, text_alignment: "right" }) },
        { items: { ...panel, ...box(0, 0, full, 23), controls: rewards } },
      ],
    };

    const dialogs = detailRewardDialogs(quest, prefix, d, language, textures, "prototype", viewport, strips, animations);
    for (const group of dialogs) for (const key of Object.keys(group)) group[key] = modal(group[key]);
    const texture = foreground?.(quest.icon, page.campaignId + "/" + quest.id) ?? quest.icon;
    controls.push({ ["tzgq_detail_" + id]: gate(detailMarker(id), 0, {
      ...panel, size: [full, full], controls: [
        { frame: image("icon_frame", box(0, 0, 24, 24)) },
        { icon: icon(texture, box(4, 4, 16, 16)) },
        { title: label(quest.titleKey, box(28, 0, "100% - 85px", 12), 0.9) },
        { divider: image("title_divider", box(28, 14, 35, 3)) },
        { subtitle: { ...label(page.chapterTitleKey, box(28, 19, "100% - 30px", 10), 0.8), color: faded } },
        { body: {
          ...box(0, 32, full, "100% - 50px"), type: "panel", clips_children: true,
          controls: [{ "body_scroll@common.scrolling_panel": journalScroll(body) }],
        } },
        ...dialogs,
      ],
    }) });
  }
  controls.push({ journal_shared: sharedControls(d) });
  return { controls, definitions };
}
