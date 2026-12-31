import type { BountyBoard } from "../schema/quest";
import { rarityInk } from "../schema/bounty";
import { bountyMetadataStart } from "./bountyUi";
import type { LangPack } from "../schema/lang";
import {
  conditionArt, detailConfirmation, detailMarker, detailRewardDialogs,
  DETAIL_EDIT_SLOT, DETAIL_LIMIT, DETAIL_PANEL_MARKER, DETAIL_PIN_SLOT, DETAIL_ROW, DETAIL_SLOTS, entrySlot,
  gate, rewardArt, rewardCountText, rewardTooltipExtra, tooltipButton,
  EDITED_SLOT, type TooltipViewport, unless, VANILLA_TOOLTIP,
} from "./detailUi";
import { editedAbout, editedCount, editedIcon, editedTarget, slotText } from "./editedUi";
import { JOURNAL_BAR, JOURNAL_BAR_TEXTURE } from "./journalBar";
import { relatedControls, relatedStart } from "./relatedUi";
import { resolveIconControl, type IconStripRegistry, type UsedFlipAnimations } from "./iconSequence";
import { inkColor, JOURNAL_BOOK, JOURNAL_RIGHT_CONTENT, journalScroll, slotCount, stampColors } from "./journal";
import type { UiControl } from "./jsonUi";
import type { BuiltPage } from "./layout";
import { lotteryAnimated } from "./lottery";
import type { Stations } from "../schema/recipe";
import { recipeRows } from "./recipeUi";
import { textWidth } from "./tooltipText";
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
      ...box(0, 0, full, full), type: "label", text: "#hover_text", localize: false,
      color: ink, shadow: false, text_alignment: align, font_scale_factor: scale, allow_clipping: false,
      collection_index: slot,
      // Same binding as the BTB count, which is verified in game. The script
      // prefixes the text with §r so the item-name §f/§o codes reset to ink.
      bindings: [{
        binding_name: "#hover_text", binding_type: "collection",
        binding_collection_name: collection, binding_condition: "always",
      }],
    } }],
  };
}

function progress(slot: number, position: UiControl, scale = 0.8): UiControl {
  return slotCountLabel(slot, position, scale);
}

/** The buttons at the foot of the page are half as wide as the default book's, so long captions have a short form. */
const SHORT_CAPTIONS: Record<string, string> = { limit: "journal_limit", cancel_failed: "journal_cancel", inspect: "journal_inspect", claim_all_quest: "journal_claim_all" };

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
            ...label("tzgq.ui." + caption, {}, 1), size: ["default", "default"] as [string, string],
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
  const walk = (item: UiControl, name: string) => {
    // Tooltips keep their dark frame, so their text stays light.
    if (item.controls?.some(group => group.background?.texture === VANILLA_TOOLTIP)) return;
    if (item.texture === "textures/tzgq/start_canvas") item.texture = "textures/tzgq/journal/journal_sheet";
    const face = item.controls?.find(group => group.face)?.face;
    if (face?.texture === "textures/tzgq/start_hover") {
      face.texture = "textures/tzgq/journal/journal_button_default";
      face.alpha = 1;
      const press = item.controls?.find(group => group.press)?.press;
      const highlight = press?.controls?.find(group => group.highlight)?.highlight;
      if (highlight) {
        highlight.texture = "textures/tzgq/journal/journal_button_hover";
        highlight.alpha = 1;
      }
      // The journal hover art is opaque: keep captions and icons above the press layer.
      const top = (press?.layer ?? 0) + 2;
      for (const group of item.controls ?? []) for (const [key, child] of Object.entries(group)) {
        if (key !== "face" && key !== "press") child.layer = Math.max(child.layer ?? 0, top);
      }
      if (press && !press.controls?.some(group => group.pressed)) {
        press.pressed_control = "pressed";
        press.controls = [...(press.controls ?? []), { pressed: {
          ...highlight, texture: "textures/tzgq/journal/journal_button_pressed", alpha: 1,
        } }];
      }
    }
    if (/^lottery_text_(title|[0-9]+)$/.test(name) && item.text) {
      // Inline formatting overrides label.color. Keep a separate paper copy
      // so dark tooltips still use the original formatted reward name.
      item.text += ".paper";
      item.color = name === "lottery_text_title" ? [168 / 255, 106 / 255, 0] : ink;
      item.shadow = false;
    } else if (item.type === "label" && nearWhite(item.color)) {
      item.color = ink;
      item.shadow = false;
    }
    for (const group of item.controls ?? []) for (const [key, child] of Object.entries(group)) walk(child, key);
  };
  walk(control, "");
  return control;
}

const JOURNAL_DIALOG_WIDTH = Math.round(JOURNAL_BOOK[0] * 0.6);

// Keep the original dialog tree, including each prompt gate and the paper frame.
// Only the outer size, offsets and padding change.
function fitDialog(control: UiControl): UiControl {
  const dialog = control.controls?.find(group => group.dialog)?.dialog;
  if (!dialog || !Array.isArray(dialog.size)) return control;
  const width = JOURNAL_DIALOG_WIDTH;
  const height = Number(dialog.size[1]);
  const inner = width - 16;
  dialog.size = [width, height];
  dialog.anchor_from = "center";
  dialog.anchor_to = "center";
  dialog.offset = [0, 0];
  const buttons = (dialog.controls ?? []).flatMap(group => Object.values(group))
    .filter(item => item.controls?.some(child => child.press));
  const buttonWidth = buttons.length > 1 ? (width - 16 - 6) / 2 : 84;
  buttons.forEach((button, index) => {
    const x = buttons.length === 1 ? (width - 84) / 2 : 8 + index * (buttonWidth + 6);
    button.offset = [x, height - 24];
    button.size = [buttonWidth, 16];
    const press = button.controls?.find(group => group.press)?.press;
    if (press) press.size = [buttonWidth, 16];
    const caption = button.controls?.find(group => group.caption)?.caption;
    if (caption) caption.size = [buttonWidth - 2, 12];
  });
  for (const group of dialog.controls ?? []) {
    const item = Object.values(group)[0];
    if (item?.type !== "label" || item.font_scale_factor === 0.5) continue;
    item.offset = [8, 8];
    item.size = [inner, Array.isArray(item.size) ? item.size[1] : "default"];
  }
  return control;
}

function modal(control: UiControl): UiControl {
  return {
    ...fitDialog(paperDialog(control)), layer: 120, anchor_from: "top_left", anchor_to: "top_left",
    size: [...JOURNAL_BOOK], offset: [-JOURNAL_RIGHT_CONTENT.x, -JOURNAL_RIGHT_CONTENT.y],
  };
}

function sharedControls(d: number, flow: boolean, board?: BountyBoard, editing = false): UiControl {
  const confirmation = detailConfirmation(d, "journal");
  if (board) confirmation.controls!.find(group => group.dialog)!.dialog.controls!.push({
    abandon: gate("|abandon|", d + 4, label("tzgq.ui.bounty_abandon_prompt", box(12, 35, 186, 12))),
  });
  const stamps = (Object.keys(stampColors) as (keyof typeof stampColors)[]).map(state => {
    const hex = stampColors[board && state === "complete" ? "locked" : state];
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
      ...stamps.map(({ state, key, color }) => ({         ["stamp_" + state]: gate("|" + (board ? "stamp_" + state : state) + "|", d + 4, {
        ...panel, ...box("100% - 55px", 0, 50, 12),
        controls: [
          {               caption: {                 ...label("tzgq.ui." + (board ? ({ locked: "bounty_offered", active: "journal_active", claimable: "bounty_ready", complete: "bounty_failed" })[state] : "journal_" + key), {}, 1), color, text_alignment: "center",
            anchor_from: "right_middle", anchor_to: "right_middle" } },
          { border: { ...image("stamp"), anchor_from: "right_middle", anchor_to: "right_middle",
            offset: [3, -1], size: ["100%sm + 8px", "100%sm + 6px"], layer: 1, color } },
        ],
      }) })),
      // Beside the chapter name, for administrators.
      ...(editing ? [{ edit: gate("|edit|", d + DETAIL_EDIT_SLOT,
        action(d + DETAIL_EDIT_SLOT, "edit", box("100% - 54px", 14, 54, 13), undefined, "|edit|")) }] : []),
      { cooldown: gate("|cooldown|", d + 4, {
        ...panel, ...stampPosition, controls: [{ time: progress(d + 2, box(0, 0, full, full)) }],
      }) },
      { footer: {
        ...panel, ...box(0, "100% - 14px", "100% - 16px", 14),
        controls: [
          ...(board ? [
            ...["lock", "unlock"].map(tag => ({                 [tag]: gate("|" + tag + "|", d + 4,
              action(d + 38, "journal_" + tag, pinPosition, tag === "lock" ? "pin" : "unpin"))               })),
            ...["accept", "abandon", "claim", "cancel_failed", "limit"].map(tag => ({                 [tag]: gate("|button_" + tag + "|", d + 4,
              action(d + 1, SHORT_CAPTIONS[tag] ?? "bounty_" + tag, claimPosition))               })),
          ] : []),
          ...(board ? [] : ["pin", "unpin", "pin_limit"]).map(tag => {
            const key = tag === "unpin" ? "unpin" : "pin";
            return { [tag]: gate("|" + tag + "|", d + DETAIL_PIN_SLOT, action(d + DETAIL_PIN_SLOT, key, pinPosition, key, "|" + tag + "|")) };
          }),
          // Pages with a flowchart show it where "Check now" would be (the script swaps the action).
          ...(flow ? [{ flowchart: gate("|flowchart|", d + 1, action(d + 1, "journal_flowchart", claimPosition)) }] : []),
          ...(board ? [] : ["claim", "claim_all_quest", "inspect"]).map(tag => ({
            [tag]: gate("|" + tag + "|", d + 1, action(d + 1, SHORT_CAPTIONS[tag] ?? tag, claimPosition)),
          })),
        ],
      } },
      { confirmation: modal(confirmation) },
    ],
  });
}

function quantity(x: number, y: number, text: string): UiControl {
  return { ...box(x, y, 18, 18), type: "panel", layer: 8, controls: [{ quantity: {
    type: "label", text, localize: false, color: [1, 1, 1], shadow: true, text_alignment: "right",
    // Width follows the text so labels such as "Lv.2" may run left past the slot
    // instead of being clipped, as vanilla item counts do.
    font_scale_factor: 1, layer: 9, size: [Math.max(17, textWidth(text) + 1), 9],
    anchor_from: "bottom_right", anchor_to: "bottom_right", offset: [-1, -1],
  } }] };
}

// Numbers and section titles use font scale 1: the bitmap font only keeps even
// stroke widths at whole-number scales (0.8 drew "1/1" with uneven "1"s).
const HEADING_SCALE = 1;
// The scroll bar takes 2 units of the page.
const BODY_WIDTH = JOURNAL_RIGHT_CONTENT.width - 2;
// A slot-bound label has no text when the layout is measured, so "default"
// width collapses to 0; callers pass the widest text the amount can show. The
// label keeps its own collection_panel: a stack_panel between a bound label and
// its collection breaks the slot binding in game. The number sits 1 lower so its
// baseline meets the leader dots.
function heading(caption: string, amount: UiControl, width: number): UiControl {
  return { ...panel, ...box(0, 0, full, 14), controls: [{ line: {
    type: "stack_panel", orientation: "horizontal", size: [full, 10],
    anchor_from: "bottom_left", anchor_to: "bottom_left",
    controls: [
      { caption: { ...label("tzgq.ui." + caption, {}, HEADING_SCALE), size: ["default", 10] } },
      { gap_left: { type: "panel", size: [3, 10] } },
      { dots: { type: "panel", size: ["fill", 10], controls: [{ line: {
        ...image("dots"), tiled: true, size: ["100%", 1],
        anchor_from: "bottom_left", anchor_to: "bottom_left", offset: [0, -1],
      } }] } },
      { gap_right: { type: "panel", size: [3, 10] } },
      { amount: { ...panel, size: [width, 10], controls: [{ text: {
        ...amount, ...box(0, 1, full, 9), text_alignment: "right", font_scale_factor: HEADING_SCALE,
      } }] } },
    ],
  } }] };
}
const numberWidth = (text: string) => textWidth(text) + 1;
// Count text as compactCount writes it, so the slot never outgrows its box.
const countText = (value: number) => value < 1000 ? String(value) : value < 1e6 ? "9.9k" : "9.9m";

// The slot's text starts with a letter for the filled width, which picks the picture (journalBar.ts). Every
// condition of every quest draws its own bar when the book opens, so each control here costs opening time.
function progressBar(slot: number): UiControl {
  return {
    ...panel, ...box(0, 0, full, full), controls: [
      { track: image("bar_bg") },
      { fill: { ...box(0, 0, 60, 3), type: "image", texture: JOURNAL_BAR + "a", layer: 1, collection_index: slot, bindings: [
        { binding_type: "collection", binding_collection_name: collection, binding_name: "#hover_text" },
        { binding_type: "view", source_property_name: JOURNAL_BAR_TEXTURE, target_property_name: "#texture" },
      ] } },
    ],
  };
}

/** The page of a quest changed in the game: one for the whole book, filled from slots (editedUi.ts). */
const EDITED_BODY = "journal_body_edited";
function editedBody(d: number, viewport: TooltipViewport, extras: Group[], time?: { day: boolean; night: boolean }): UiControl {
  const count = (slot: number, x: number, y: number): UiControl => ({ ...box(x, y, 18, 18), ...panel, layer: 8, controls: [{ quantity: editedCount(slot, {
    type: "label", localize: false, color: [1, 1, 1], shadow: true, text_alignment: "right", layer: 9, size: [17, 9],
    anchor_from: "bottom_right", anchor_to: "bottom_right", offset: [-1, -1], allow_clipping: false,
  }) }] });
  const row = (slot: number, control: UiControl, height: number): UiControl => ({ ...panel, ...box(0, 0, full, "100%cm"), controls: [
    { shown: gate("|e|", slot, { ...panel, ...box(0, 0, full, height), controls: control.controls }) },
  ] });
  const goals = Array.from({ length: DETAIL_LIMIT }, (_, i): Group => {
    const slot = d + EDITED_SLOT.condition.picture + i, status = d + entrySlot("condition", i);
    const countWidth = numberWidth("999/999");
    return { ["condition_" + i]: row(slot, { controls: [
      { slot: image("slot", box(0, 2, 18, 18)) },
      { done: gate("|done|", status, { ...image("slot_done", box(0, 2, 18, 18)), layer: 1 }) },
      { quantity: gate("|show_qty|", status, count(slot, 0, 2)) },
      { target: editedIcon(slot, box(2, 4, 14, 14)) },
      ...(["day", "night"] as const).filter(name => time?.[name]).map(name => ({ ["time_" + name]: gate("|" + name + "|", slot, {
        ...box(12, 0, 8, 8), type: "image", layer: 6, texture: "textures/tzgq/time_" + name,
      }) })),
      { name: { ...panel, ...box(22, 0, "100% - 24px", 11), controls: [{ text: slotText(d + EDITED_SLOT.condition.name + i, label("", box(0, 0, full, full), 1)) }] } },
      { badge: gate("|done|", status, { ...image("badge_done", box(12, 14, 7, 7)), layer: 12 }) },
      { count: gate("|show_count|", status, slotCountLabel(d + entrySlot("progress", i), box(22, 12, countWidth, 9), HEADING_SCALE)) },
      { completed: gate("|show_done|", status, { ...label("tzgq.ui.journal_done", box(22, 12, 40, 10), 1), color: [91 / 255, 140 / 255, 58 / 255] }) },
      { bar: gate("|show_bar|", status, { ...progressBar(status), ...box(22 + countWidth + 3, 15, 60, 3) }) },
      ...["verify", "submit"].map(caption => ({ ["action_" + caption]: gate("|" + caption + "|", d + entrySlot("submit", i), action(d + entrySlot("submit", i), "journal_" + caption, {
        ...box(-1, 0, 38, 11), anchor_from: "bottom_right", anchor_to: "bottom_right",
      })) })),
    ] }, 23) };
  });
  const reward = (i: number): Group => {
    const slot = d + EDITED_SLOT.reward.picture + i, status = d + entrySlot("reward", i);
    return { ["reward_" + i]: { ...panel, ...box(i % DETAIL_ROW * 22, 0, 22, "100%cm"), controls: [{ shown: gate("|e|", slot, { ...panel, ...box(0, 0, 22, 23), controls: [
      { slot: image("slot", box(0, 0, 18, 18)) },
      { icon: editedIcon(slot, box(2, 2, 14, 14)) },
      { claimable: gate("|show_claimable|", status, { ...image("badge_claimable", box(12, 12, 7, 7)), layer: 12 }) },
      { done: gate("|show_claimed|", status, { ...image("badge_done", box(12, 12, 7, 7)), layer: 12 }) },
      { quantity: gate("|show_qty|", status, count(slot, 0, 0)) },
      ...editedTarget(d, "reward", i, i % DETAIL_ROW * 22, 22, viewport, "|show_hint|"),
    ] }) }] } };
  };
  return {
    ...box(0, 0, full, "100%c"), type: "stack_panel", orientation: "vertical",
    controls: [
      ...editedAbout(d, full, { color: faded, shadow: false, text_alignment: "left" }),
      ...extras,
      { tasks_gap: { type: "panel", size: [full, 4] } },
      { tasks: heading("journal_tasks", slotCountLabel(d + 37, {}, HEADING_SCALE, "right").controls![0].text, numberWidth("12/12")) },
      ...goals,
      { rewards: heading("journal_rewards", slotCountLabel(d + EDITED_SLOT.repeat, {}, HEADING_SCALE, "right").controls![0].text, numberWidth("12")) },
      { items_gap: { type: "panel", size: [full, 2] } },
      ...[0, DETAIL_ROW].map(from => ({ ["items_" + from]: { ...box(0, 0, full, from ? "100%cm" : 23), type: "panel" as const,
        controls: Array.from({ length: DETAIL_ROW }, (_, i) => reward(from + i)) } })),
    ],
  };
}

export function journalDetails(
  pages: BuiltPage[], language: LangPack | undefined, textures: ReadonlyMap<string, string>,
  strips?: IconStripRegistry, animations?: UsedFlipAnimations, timeIcons?: { day: boolean; night: boolean },
  foreground?: (id: string, questKey?: string) => string, board?: BountyBoard, stations?: Stations, editing = false,
) {
  const definitions: Group = {};
  const controls: Group[] = [];
  const d = pages.find(page => page.details?.length)?.detailStart;
  if (d === undefined) return { controls, definitions };
  const icon = (texture: string, position: UiControl) => resolveIconControl(texture, position, strips, animations, { layer: 2 });
  const viewport = { minX: -120, maxX: 184, minY: -56, maxY: 40 };
  const editedExtras: Group[] = [];
  for (const page of pages) for (const { quest, id, rivals, closable, related } of page.details ?? []) {
    const offer = board?.pools.flatMap(p => p.bounties).find(b => b.id === quest.id);
    const prefix = "tzgq.detail." + id;
    const body = "journal_body_" + id.replaceAll("-", "_");
    const rewards: Group[] = [];
    quest.rewards.slice(0, DETAIL_LIMIT).forEach((reward, i) => {
      const x = i % DETAIL_ROW * 22, y = Math.floor(i / DETAIL_ROW) * 22;
      const key = prefix + ".reward." + i;
      const count = slotCount(rewardCountText(reward));
      const hint = reward.type === "choice" ? "choose" : lotteryAnimated(reward) ? "lottery" : "claim";
      rewards.push(
        { ["reward_slot_" + i]: image("slot", box(x, y, 18, 18)) },
        { ["reward_icon_" + i]: icon(rewardArt(reward, textures), box(x + 2, y + 2, 14, 14)) },
        { ["reward_claimable_" + i]: gate("|show_claimable|", d + entrySlot("reward", i), {
          ...image("badge_claimable", box(x + 12, y + 12, 7, 7)), layer: 12,
        }) },
        { ["reward_done_" + i]: gate("|show_claimed|", d + entrySlot("reward", i), {
          ...image("badge_done", box(x + 12, y + 12, 7, 7)), layer: 12,
        }) },
        { ["reward_target_" + i]: tooltipButton(d + entrySlot("claim", i), x, y, key, "tzgq.ui.detail_click_" + hint,
          language, undefined, viewport, rewardTooltipExtra(reward, key), "|show_hint|") },
      );
      // Claimable and claimed slots use a status badge; the count stays in the hover text.
      if (count !== undefined) rewards.push({ ["reward_count_" + i]: gate("|show_qty|", d + entrySlot("reward", i), quantity(x, y, count)) });
    });

    // Between the description and the goals. Only the exported quest has these, also after it was changed in the game.
    const extras = (): Group[] => [
        ...recipeRows(quest, id, BODY_WIDTH, { blocksAt: d + (page.blockSlot ?? 0), stations, textures, strips, animations }, ink),
        ...(related ? [{ related_gap: { type: "panel", size: [full, 4] } as UiControl },
          ...relatedControls(relatedStart(d, page.detailSlots ?? DETAIL_SLOTS), related, BODY_WIDTH, "paper")] : []),
        // Gates need a collection panel as their direct parent, so each line sits in a panel of its own.
        ...(rivals ? [{ route_pick: { ...panel, ...box(0, 0, full, "100%cm"), controls: [
          { text: gate("|pick|", d + 4, { ...label(prefix + ".route", box(0, 0, full, "default")), color: [168 / 255, 106 / 255, 0] as [number, number, number] }) },
        ] } }] : []),
        ...(closable ? [{ route_closed: { ...panel, ...box(0, 0, full, "100%cm"), controls: [
          { text: gate("|closed|", d + 4, { ...label("tzgq.ui.route_closed", box(0, 0, full, "default")), color: [0.7, 0.12, 0.1] as [number, number, number] }) },
        ] } }] : []),
        ...(page.related?.[quest.id] ? [{ related: { ...panel, ...box(0, 0, full, "100%cm"), controls: [
          // The gate needs a collection panel as its direct parent; the stack is not one.
          { button: gate("|related|", d + 3, action(d + 3, "journal_related", box(0, 0, "50%", 14))) },
        ] } }] : []),
    ];
    if (editing && extras().length) editedExtras.push({ ["extras_" + id]: { ...panel, ...box(0, 0, full, "100%cm"), controls: [
      { quest_extras: gate(detailMarker(id), 0, { ...box(0, 0, full, "100%c"), type: "stack_panel", orientation: "vertical", controls: extras() }) },
    ] } });

    // Auto-height text plus fixed-size entry rows scroll together. The title
    // and the action strip stay accessible even on short screens.
    definitions[body] = {
      ...box(0, 0, full, "100%c"), type: "stack_panel", orientation: "vertical",
      controls: [
        { description: { ...label(quest.descriptionKey, box(0, 0, full, "default"), 1), color: faded } },
        ...(offer?.timeLimitMinutes || offer?.noDeath ? [{           extra: {
          ...label("tzgq.ui.bounty_extra_" + (offer.noDeath ? offer.timeLimitMinutes ? "both" : "no_death" : "timed"), box(0, 0, full, "default")),
          color: [0.7, 0.12, 0.1] as [number, number, number],
        }         }] : []),
        ...extras(),
        { tasks_gap: { type: "panel", size: ["100%", 4] } },
        { tasks: heading("journal_tasks", slotCountLabel(d + 37, {}, HEADING_SCALE, "right").controls![0].text,
          numberWidth(`${quest.conditions.length}/${quest.conditions.length}`)) },
        ...quest.conditions.slice(0, DETAIL_LIMIT).map((entry, i): Group => {
          const status = d + entrySlot("condition", i);
          const bar = "journal_progress_" + i;
          definitions[bar] ??= progressBar(status);
          const total = countText(entry.type === "scoreboard" ? entry.min : "count" in entry && typeof entry.count === "number" ? entry.count : 1);
          const countWidth = numberWidth(`${total}/${total}`);
          const caption = entry.type === "checkmark" ? "verify" : entry.type === "collect" && entry.consume ? "submit" : "auto";
          return { ["condition_" + i]: {
            ...panel, ...box(0, 0, full, 23),
            controls: [
              { slot: image("slot", box(0, 2, 18, 18)) },
              { done: gate("|done|", status, { ...image("slot_done", box(0, 2, 18, 18)), layer: 1 }) },
              ...("count" in entry && slotCount(entry.count) ? [{ quantity: gate("|show_qty|", status, quantity(0, 2, String(entry.count))) }] : []),
              { target: icon(conditionArt(entry, textures), box(2, 4, 14, 14)) },
              // The action sits on the second line, so the name can use the full width.
              { name: { ...label(prefix + ".condition." + i, box(22, 0, "100% - 24px", 11), 1),
                anchor_from: "top_left", anchor_to: "top_left" } },
              { badge: gate("|done|", status, { ...image("badge_done", box(12, 14, 7, 7)), layer: 12 }) },
              { count: gate("|show_count|", status, slotCountLabel(d + entrySlot("progress", i), box(22, 12, countWidth, 9), HEADING_SCALE)) },
              { completed: gate("|show_done|", status, {
                ...label("tzgq.ui.journal_done", box(22, 12, 40, 10), 1),
                color: [91 / 255, 140 / 255, 58 / 255],
              }) },
              // Count ends at x 44; the bar starts 3px later. y 15 centres the 3px bar on the label.
              { ["bar@chest." + bar]: gate("|show_bar|", status, box(22 + countWidth + 3, 15, 60, 3)) },
              // Second line, right of the count and bar (they end by x 113 for counts up to 64/64).
              { action: gate("|show_action|", status, action(d + entrySlot("submit", i), "journal_" + caption, {
                ...box(-1, 0, 38, 11), anchor_from: "bottom_right", anchor_to: "bottom_right",
              })) },
            ],
          } };
        }),
        { rewards: heading("journal_rewards", { ...label(String(quest.rewards.length), {}, HEADING_SCALE), localize: false },
          numberWidth(String(quest.rewards.length))) },
        // Same 2-unit gap below the heading as condition slots (which sit at y 2 in their row).
        { items_gap: { type: "panel", size: ["100%", 2] } },
        { items: { ...panel, ...box(0, 0, full, quest.rewards.length > DETAIL_ROW ? 45 : 23), controls: rewards } },
      ],
    };

    const dialogs = detailRewardDialogs(quest, prefix, d, language, textures, "journal", viewport, strips, animations);
    for (const group of dialogs) for (const key of Object.keys(group)) group[key] = modal(group[key]);
    const texture = foreground?.(quest.icon, page.campaignId + "/" + quest.id) ?? quest.icon;
    controls.push({ ["tzgq_detail_" + id]: gate(detailMarker(id), 0, {
      ...panel, size: [full, full], controls: [
        { frame: image("icon_frame", box(0, 0, 24, 24)) },
        { icon: icon(texture, box(4, 4, 16, 16)) },
        // One line high, so a long title ends in "..." instead of wrapping under the divider.
        { title: { ...label(quest.titleKey, box(28, 0, "100% - 85px", 10), 1), ...(editing ? unless("|heads|", d + 4, {}) : {}) } },
        { divider: image("title_divider", box(28, 12, 35, 3)) },
        { subtitle: { ...label(page.chapterTitleKey, box(28, 16, editing ? "100% - 86px" : "100% - 30px", 10), 1),
          color: offer ? inkColor(rarityInk[offer.rarity ?? "common"]) : faded } },
        ...(offer?.timeLimitMinutes ? [{ timer: gate("|bty_status_time|", d + 4, slotCountLabel(d + 2, box(98, 16, 62, 10), 1, "right")) }] : []),
        { body: {
          ...box(0, 32, full, "100% - 50px"), type: "panel", clips_children: true,
          controls: [{ "body_scroll@common.scrolling_panel": journalScroll(body) }],
          ...(editing ? unless("|body|", d + 4, {}) : {}),
        } },
        ...dialogs,
      ],
    }) });
  }
  if (editing) {
    definitions[EDITED_BODY] = editedBody(d, viewport, editedExtras, timeIcons);
    controls.push({ journal_edited: gate(DETAIL_PANEL_MARKER, 0, { ...panel, size: [full, full], controls: [
      { title: { ...panel, ...box(28, 0, "100% - 85px", 10), controls: [
        { text: gate("|heads|", d + 4, { ...panel, ...box(0, 0, full, full), controls: [
          { name: slotText(d + EDITED_SLOT.title, label("", box(0, 0, full, full), 1)) },
        ] }) },
      ] } },
      { body: gate("|body|", d + 4, {
        ...box(0, 32, full, "100% - 50px"), type: "panel", clips_children: true,
        controls: [{ "body_scroll@common.scrolling_panel": journalScroll(EDITED_BODY) }],
      }) },
    ] }) });
  }
  controls.push({ journal_shared: sharedControls(d, pages.some(page => page.flow), board, editing) });
  if (board) {
    const m = bountyMetadataStart(d, pages[0].detailSlots);
    // The dots end right before the value. Its width is only known in game, so the
    // script reports it in six-unit cells (m + 15) and one line per width is gated.
    const line = (key: string, y: number, rest: Group[], suffix: Group[] = []): UiControl => ({
      ...panel, ...box(0, y, full, 14), controls: [{ line: {
        type: "stack_panel", orientation: "horizontal", size: [full, 10], anchor_from: "bottom_left", anchor_to: "bottom_left",
        controls: [
          { caption: { ...label("tzgq.ui." + key, {}, HEADING_SCALE), size: ["default", 10] } },
          { gap: { type: "panel", size: [3, 10] } },
          { rest: { ...panel, size: ["fill", 10], controls: rest } },
          ...suffix,
        ],
      } }],
    });
    const dots = (cells: number): UiControl => ({ ...image("dots"), tiled: true, size: [`100% - ${cells * 6 + 3}px`, 1],
      anchor_from: "bottom_left", anchor_to: "bottom_left", offset: [0, -1] });
    const row = (key: string, value: number, y: number, max: number, suffix?: Group[]) => line(key, y, [
      ...Array.from({ length: max }, (_, i) => ({ ["dots_" + (i + 1)]: gate(`|w${value}:${i + 1}|`, m + 15, dots(i + 1)) })),
      { value: { ...slotCountLabel(m + value, {}, HEADING_SCALE, "right").controls![0].text, ...box(0, 1, full, 9) } },
    ], suffix);
    const price = board.reroll?.cost;
    const unit: Group[] = !price ? [] : price.type === "scoreboard" ? [
      { unit_gap: { type: "panel", size: [2, 10] } },
      { unit: { ...label("tzgq.ui.journal_points", {}, HEADING_SCALE), size: ["default", 10], offset: [0, 1] } },
    ] : [{ unit: { type: "panel", size: [14, 10], controls: [
      { icon: icon(rewardArt(price.type === "item" ? { type: "item", itemId: price.itemId, count: 1 } :
        { type: "xp", amount: 1, unit: "points" }, textures), box(2, -1, 12, 12)) },
    ] } }];
    const cost = (y: number): UiControl => ({ ...panel, ...box(0, y, full, 14), controls: [
      { free: gate("|free|", m + 14, line("journal_cost", 0, [
        { dots: dots(1) }, { value: { ...label("0", box(0, 1, full, 9), HEADING_SCALE), localize: false, text_alignment: "right" } },
      ])) },
      { paid: gate("|paid|", m + 14, row("journal_cost", 12, 0, 7, unit)) },
    ] });
    const longest = Math.max(board.refreshMinutes, board.cooldownMinutes, board.failedCooldownMinutes, board.abandonCooldownMinutes);
    const time = longest > 60 ? 11 : 7;
    const special = (info: boolean): UiControl => {
      const refresh = info ? "journal_refresh" : "journal_refresh_now";
      return gate(info ? "|info|" : "|special|", 0, {
      ...panel, size: [full, full], controls: [
        { frame: image("icon_frame", box(0, 0, 24, 24)) },
        { icon: icon(info ? foreground?.(board.icon) ?? board.icon : "textures/tzgq/bounty/barrier", box(4, 4, 16, 16)) },
        ...(info ? [{ title: label("tzgq.ui.journal_board_info", box(28, 0, 132, 11)) }] :
          ["waiting", "locked"].map(tag => ({ [tag]: gate("|" + tag + "|", 0, label("tzgq.ui." + (tag === "waiting" ? "bounty_waiting" : "journal_locked"), box(28, 0, 132, 11))) }))),
        { divider: image("title_divider", box(28, 12, 35, 3)) },
        { subtitle: { ...label(board.titleKey, box(28, 16, 132, 10)), color: faded } },
        ...(info ? [
          { bounty_reputation: row("bounty_reputation", 8, 36, 7) }, { journal_done: row("journal_done", 9, 55, 6) },
          { journal_active: row("journal_active", 10, 74, 3) }, { bounty_refresh: row("bounty_refresh", 11, 93, time) },
          ...(price ? [{ journal_cost: cost(112) }] : []),
        ] : [
          { requirement: gate("|locked|", 0, { ...panel, ...box(0, 36, full, 14), controls: [
            { row: row("journal_threshold", 13, 0, 7) },
          ] }) },
          { refresh: gate("|waiting|", 0, { ...panel, ...box(0, 36, full, 33), controls: [
            { row: row("bounty_refresh", 13, 0, time) }, ...(price ? [{ cost: cost(19) }] : []),
          ] }) },
        ]),
        ...(board.reroll ? [{ actions: gate(info ? "|info|" : "|waiting|", 0, { ...panel, size: [full, full], controls: [
          { reroll: gate("|refreshable|", m + 14, action(26, refresh, box(62, 169, 84, 14))) },
          { disabled: gate("|disabled|", m + 14, { ...action(26, refresh, box(62, 169, 84, 14)), alpha: 0.55 }) },
        ] }) }] : []),
      ],
    }); };
    controls.push({ info: special(true) }, { special: special(false) });
  }
  return { controls, definitions };
}
