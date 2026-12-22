import type { BountyBoard } from "../schema/quest";
import { boardRarities, boardSlots, bountyPage, rarityInk, rarityRibbon } from "../schema/bounty";
import { JOURNAL_HIT_PADDING, journalMetrics } from "../editor/journalLines";
import { resolveIconControl, type IconStripRegistry, type UsedFlipAnimations } from "./iconSequence";
import { inkColor, JOURNAL_FLOW, JOURNAL_FLOW_SLOTS as flowSlots } from "./journal";
import { registered } from "../i18n/registry";
import { journalLang } from "../skin/journalLang";
import { textWidth } from "./tooltipText";
import { hasTag } from "./detailUi";
import { journalColor, JOURNAL_BOOK, JOURNAL_CLIP, JOURNAL_CORNER, JOURNAL_FIRST_ROW, JOURNAL_LEFT_CONTENT, JOURNAL_RIBBON, JOURNAL_RIBBONS, JOURNAL_RIGHT_CONTENT, JOURNAL_RIGHT_PAGE, journalScroll } from "./journal";
import type { UiBinding, UiControl } from "./jsonUi";
import type { BuiltPage } from "./layout";
import { NORMALIZED_HOVER } from "./statusBadge";
import { subtractAll } from "./uiExpression";

type Pair = NonNullable<UiControl["size"]>;
type Children = NonNullable<UiControl["controls"]>;
const full: Pair = ["100%", "100%"];
const collection = "container_items";
const details = { binding_type: "collection_details", binding_collection_name: collection, binding_condition: "once" };
const hover = { binding_type: "collection", binding_collection_name: collection, binding_name: "#hover_text" };
const bind = (source_property_name: string, target_property_name = "#visible"): UiBinding => ({
  binding_type: "view", source_property_name, target_property_name,
});
const placement = (offset: Pair, size: Pair, layer = 1): UiControl => ({
  offset, size, layer, anchor_from: "top_left", anchor_to: "top_left",
});
const panel = (offset: Pair, size: Pair, controls: Children, layer = 1): UiControl => ({
  ...placement(offset, size, layer), type: "collection_panel", collection_name: collection, controls,
});
const visible = (slot: number, condition: string, control: UiControl): UiControl => ({
  ...control, collection_index: slot, bindings: [details, hover, bind(condition)],
});
const art = (name: string, offset: Pair = [0, 0], size: Pair = full, layer = 1): UiControl => ({
  ...placement(offset, size, layer), type: "image", keep_ratio: false, texture: "textures/tzgq/journal/journal_" + name,
});
const text = (key: string, offset: Pair, size: Pair, center = false): UiControl => ({
  ...placement(offset, size, 4), type: "label", text: key, localize: true,
  color: [0.2, 0.15, 0.11], shadow: false, text_alignment: center ? "center" : "left",
  // Whole-number scale keeps the bitmap font's strokes even.
  font_scale_factor: 1, allow_clipping: true,
});
function barePress(slot: number, offset: Pair = [0, 0], size: Pair = full): UiControl {
  return {
    ...placement(offset, size, 6), type: "button", collection_index: slot, bindings: [details],
    consume_hover_events: true, sound_name: "random.click",
    button_mappings: ["button.menu_select", "button.menu_ok"].map(from_button_id => ({
      from_button_id, to_button_id: "button.container_auto_place", mapping_type: "pressed",
    })),
  };
}
function press(slot: number, offset: Pair = [0, 0], size: Pair = full): UiControl {
  return {
    ...barePress(slot, offset, size),
    hover_control: "highlight",
    controls: [{ highlight: slot >= JOURNAL_FIRST_ROW
      ? { ...panel([0, 0], full, []), layer: 0, controls: [{
        arrow: visible(slot, hasTag("|leaf|"), { ...art("arrow_r", ["100% - 6px", 3], [5, 6]), alpha: 0.3 }),
      }, {
        // Chapter headings get the same hover tint as the scope title.
        group: visible(slot, hasTag("|group|"), { ...art("highlight"), alpha: 0.3 }),
      }] }
      : { ...art("highlight"), alpha: 0.3 } }],
  };
}

// Each row in the scrolling collection has a 96-character status field followed
// by a localization key (or ???). See journal slots in the behavior pack.
const rowText = subtractAll(NORMALIZED_HOVER, "('%.96s' * " + NORMALIZED_HOVER + ")");
// Rows are 11 high to match the branch art (journal_tree_t is 3×11, twig on row 5).
const ROW = 11;
// Clicking a row takes its item for a moment, so nothing that sets a height may
// depend on that row's item being present:
// - a row stays visible unless its slot says |blank| (unused rows get a blank item);
// - each gap is shown when either of the two rows beside it asks for it, so the
//   gap survives a click on either one.
// A long name adds a second (|l2|) and third (|l3|) line of 10 units, each
// requested by the row and by the row after it (|pl2|, |pl3|) like the gaps. The
// branch continues on them for middle quests (|l2c|, |l3c|), the highlight covers
// them when selected (|l2s|, |l3s|), and they are clickable.
const EXTRA = 10;
/** The most lines any chapter or quest name takes in this book. */
export type JournalLines = { chapter: number; quest: number };

function journalRow(slot: number, next: number | undefined, most: JournalLines): UiControl {
  // The script marks every row with its line count (|n1| to |n3|). Each count has
  // its own caption whose height stops at that many lines, so a language that
  // runs longer than the main one ends in "..." instead of spilling onto the
  // next row.
  const caption = (group: boolean, n: number): UiControl => ({
    ...text("#text", [group ? 9 : 19, 1], [group ? "100% - 10px" : "100% - 26px", "default"]),
    max_size: [group ? "100% - 10px" : "100%", ROW - 1 + (n - 1) * EXTRA],
    ...(!group && { size: ["default", "default"], offset: [0, 1] }),
    collection_index: slot,
    bindings: [hover, bind(rowText, "#text"), bind(hasTag(group ? "|group|" : "|leaf|"))],
  });
  // Each count adds controls to every row, so the book only carries those it uses.
  const upTo = (n: number) => ([1, 2, 3] as const).filter(count => count <= n);
  const when = (tag: string, control: UiControl) => visible(slot, hasTag(tag), control);
  const lines = upTo(Math.max(most.chapter, most.quest)).filter(n => n > 1);
  const top = (n: number) => ROW + (n - 2) * EXTRA;
  const tall = (n: number) => ({ type: "panel", size: ["100%", top(n) + EXTRA] }) as UiControl;
  // "100%cm" (largest child), not "100%c" (sum): the height requests overlap.
  return panel([4, 0], ["100% - 4px", "100%cm"], [
    ...lines.flatMap(n => [
      { ["tall_" + n]: when("|l" + n + "|", tall(n)) },
      ...(next === undefined ? [] : [{ ["tall_" + n + "_next"]: visible(next, hasTag("|pl" + n + "|"), tall(n)) }]),
    ]),
    { line: visible(slot, "((#hover_text - '|blank|') = #hover_text)", panel([0, 0], ["100%", ROW], [
      { branch: when("|cont|", art("tree_t", [3, 0], [3, ROW])) },
      ...lines.map(n => ({ ["branch_" + n]: when("|l" + n + "c|", art("tree_v", [3, top(n)], [1, EXTRA])) })),
      { corner: when("|last|", art("tree_l", [3, 0], [3, 6])) },
      { arrow: when("|selected|", art("arrow_r", ["100% - 6px", 3], [5, 6])) },
      { expanded: when("|open|", art("fold_open", [0, 2], [7, 7])) },
      { collapsed: when("|closed|", art("fold_closed", [0, 2], [7, 7])) },
      ...["locked", "active", "claimable", "complete"].map(state => ({
        ["state_" + state]: when("|" + state + "|", art("state_" + state, [9, 2], [8, 8], 3)),
      })),
      ...upTo(most.chapter).map(n => ({ ["heading_" + n]: when("|n" + n + "|", panel([0, 0], full, [{ caption: caption(true, n) }])) })),
      { claimable: when("|chapter_claimable|", {
        ...art("badge_claimable", [0, 0], [7, 7], 4),
        anchor_from: "right_middle", anchor_to: "right_middle", offset: [-1, 0],
      }) },
      ...upTo(most.quest).map(n => ({ ["leaf_" + n]: when("|n" + n + "|", panel([19, 0], ["100% - 26px", ROW], [
        { name: caption(false, n) },
        { selected: when("|selected|", art("highlight", [-2, 0], ["100%sm + 4px", ROW])) },
        ...lines.filter(line => line <= n).map(line => ({ ["selected_" + line]: when("|l" + line + "s|", art("highlight", [-2, top(line)], ["100%sm + 4px", EXTRA])) })),
      ])) })),
      { press: when("|press|", press(slot)) },
      ...lines.map(n => ({ ["press_" + n]: when("|l" + n + "|", press(slot, [0, top(n)], ["100%", EXTRA])) })),
    ])) },
  ]);
}

function bookmarks(pages: BuiltPage[], flow?: BuiltPage): Children {
  const campaigns = new Map<string, Map<string, string | undefined>>();
  for (const page of pages) {
    if (flow && page.campaignId !== flow.campaignId) continue;
    const chapters = campaigns.get(page.campaignId) ?? new Map();
    chapters.set(page.chapterId, page.chapterColor);
    campaigns.set(page.campaignId, chapters);
  }
  return Array.from(campaigns, ([campaign, chapters]) => ({
    ["ribbons_" + campaign]: visible(0, hasTag(flow ? "|flow:" + flow.layoutId + "|" : "|journal:" + campaign + "|"),
      panel([0, JOURNAL_RIBBON.top], [JOURNAL_RIBBON.selected + 6, "100% - " + JOURNAL_RIBBON.top + "px"], Array.from(chapters.values()).slice(0, JOURNAL_RIBBONS).map((custom, index) => {
        const slot = flow ? flow.detailStart! + flowSlots.ribbon + index : 4 + index;
        const hex = journalColor(index, custom);
        const value = (start: number) => parseInt(hex.slice(start, start + 2), 16) / 255;
        const color: [number, number, number] = [value(1), value(3), value(5)];
        // The selected ribbon reaches over the cover to the paper (left page x 10):
        // the 22-wide art plus its last column stretched 4 more.
        const tail = 4;
        const ribbon = (selected: boolean) => {
          const width = selected ? 22 + tail : 14;
          const shown = selected ? JOURNAL_RIBBON.selected : JOURNAL_RIBBON.collapsed;
          const tag = flow ? "|" + (selected ? "s" : "r") + index + "|" : selected ? "|selected|" : "|ribbon|";
          return visible(flow ? flow.detailStart! + flowSlots.navigation : slot, hasTag(tag),
            // The selected ribbon draws over the book image (layer 12), as if it
            // comes out from between the pages; collapsed ribbons stay behind it.
            panel([-shown, JOURNAL_RIBBON.pitch * index], [width, JOURNAL_RIBBON.pitch], [
              { face: { ...art(selected ? "ribbon_selected" : "ribbon", [0, 0], selected ? [22, "100%"] : full), color } },
              ...(selected ? [{ tail: { ...art("ribbon_selected", [22, 0], [tail, "100%"]), uv: [21, 0], uv_size: [1, 16], color } }] : []),
              { press: flow ? barePress(slot) : press(slot) },
            ], selected ? 10 : 1));
        };
        return { ["bookmark_" + index]: panel([0, 0], full, [{ normal: ribbon(false) }, { selected: ribbon(true) }]) };
      }), 2)),
  }));
}

export const boardRowsName = (index: number) => index ? `board_rows_${index}` : "board_rows";

function list(board?: BountyBoard, index = 0): UiControl {
  const page = JOURNAL_LEFT_CONTENT;
  return panel([page.x, page.y], [page.width, page.height], [
    { scope: board ? boardScope(board) : { ...text("#text", [0, 0], ["100% - 20px", 11]), font_type: "default", collection_index: 16,
      bindings: [hover, bind(NORMALIZED_HOVER, "#text")] } },
    // Keep the visibility slot off the button's immediate collection parent.
    { campaign: visible(12, `(${NORMALIZED_HOVER} = '|enabled|')`, {
      ...placement([0, 0], ["100% - 20px", 12]), type: "panel", controls: [
        { title_slot: panel([0, 0], full, [
          { press: { ...barePress(16), hover_control: "hover", pressed_control: "pressed",
            controls: ["hover", "pressed"].map(state => ({ [state]: { ...art("highlight"), alpha: 0.3 } })) } },
        ]) },
      ],
    }) },
    ...["l", "r"].map((arrow, index) => ({
      ["more_" + index]: visible(14 + index, hasTag("|enabled|"),
        panel([index ? "100% - 10px" : "100% - 20px", 0], [10, 12], [
          { arrow: art("arrow_" + arrow, [2, 3], [6, 6]) }, { press: press(14 + index) },
        ])),
    })),
    { top_dots: { ...art("dots", [0, 12], ["100%", 1]), tiled: true } },
    { body: { ...placement([0, 15], ["100%", "100% - 34px"]), type: "panel", clips_children: true,
      controls: [{ "scroll@common.scrolling_panel": journalScroll(board ? boardRowsName(index) : "journal_rows") }]       }     },
    { bottom_dots: { ...art("dots", [0, "100% - 18px"], ["100%", 1]), tiled: true } },
    // From the bottom of the dotted rule to the paper edge (4 below the list).
    ...(board ? ["all", "active"] : ["all", "done", "active"]).map((key, i, keys) => {
      const id = "tzgq.ui.journal_" + key;
      const width = Math.max(...registered.map(({ id: locale }) => textWidth(journalLang(locale)[id])));
      const center = { anchor_from: "center", anchor_to: "center" };
      const slot = 1 + i;
      return {         ["filter_" + key]: panel([i * 100 / keys.length + "%", "100% - 17px"], [board ? 51 : 37, 21], [
        { ring: visible(slot, hasTag("|selected|"), {
          ...art("filter_ring", [0, 0], [Math.min(37, width + 8), 18]), ...center,
        }) },
        { caption: { ...text(id, [0, 0], [width, 10], true), ...center } },
        { press: barePress(slot, [0, 0], [board ? 51 : 37, 21]) },
      ]) };
    }),
  ], 4);
}

export function journalUi(pages: BuiltPage[], detailStart: number, details: Children, board?: BountyBoard, metadata = 0, index = 0, most: JournalLines = { chapter: 3, quest: 3 }) {
  const rows: UiControl = {
    type: "stack_panel", orientation: "vertical", ...placement([0, 0], ["100%", "100%c"]),
    controls: Array.from({ length: detailStart - JOURNAL_FIRST_ROW }, (_, i) => {
      const slot = JOURNAL_FIRST_ROW + i;
      const last = slot + 1 === detailStart;
      // Children overlap at the top of a plain panel, so either request gives one gap.
      const gap = (height: number, ...requests: [number, string][]) => panel([0, 0], ["100%", "100%cm"],
        requests.map(([at, tag], k) => ({ ["space_" + k]: visible(at, hasTag(tag), {
          type: "panel", size: ["100%", height],
        }) })));
      return [
        ...(i ? [{ ["chapter_gap_" + i]: gap(6, [slot - 1, "|gn|"], [slot, "|group|"]) }] : []),
        { ["journal_row_" + i]: journalRow(slot, last ? undefined : slot + 1, most) },
        // As in the reference book, no line joins a chapter to its first quest.
        { ["tree_gap_" + i]: gap(1, [slot, "|open|"], ...(last ? [] : [[slot + 1, "|ao|"] as [number, string]])) },
      ];
    }).flat(),
  };
  const clipTop = JOURNAL_RIGHT_PAGE.y + JOURNAL_CLIP.bite - JOURNAL_CLIP.height;
  const book = visible(0, hasTag(board ? bountyPage(index) : "|journal:"), {
    ...panel([0, 0], [...JOURNAL_BOOK], [
      { frame: { ...placement([0, 0], [...JOURNAL_BOOK], 12), type: "image", texture: "textures/tzgq/journal/journal_book" } },
      ...(board ? rarityBookmarks(board, pages[0], index) : bookmarks(pages)),
      { clip: { ...art("clip", [JOURNAL_CLIP.centerX - JOURNAL_CLIP.width / 2, clipTop], [JOURNAL_CLIP.width, JOURNAL_CLIP.height]), layer: 16 } },
      { list: { ...list(board, index), layer: 14 } },
      { right: panel([JOURNAL_RIGHT_CONTENT.x, JOURNAL_RIGHT_CONTENT.y], [JOURNAL_RIGHT_CONTENT.width, JOURNAL_RIGHT_CONTENT.height], details, 14) },
      { close: {
        ...barePress(13, [JOURNAL_BOOK[0] - JOURNAL_CORNER.width, JOURNAL_BOOK[1] - JOURNAL_CORNER.height], [JOURNAL_CORNER.width, JOURNAL_CORNER.height]),
        layer: 30, default_control: "default", hover_control: "hover", pressed_control: "pressed",
        controls: ["default", "hover", "pressed"].map(state => ({ [state]: art("corner_back_" + state) })),
      } },
    ]), max_size: ["100% - 16px", "100% - 16px"], anchor_from: "center", anchor_to: "center",
  });
  return { book, rows: board ? boardRows(board, metadata) : rows, thumb: art("scroll", [0, 0], [2, "100%"]) };
}

function flowButton(slot: number, offset: Pair, size: Pair, sprite: string, frame?: number): UiControl {
  // Pressing one of these hides the sheet at once, before the button is released. The game then keeps
  // showing its pressed face whenever the sheet opens again, so it has none.
  const states = ["default", "hover"];
  return {
    ...barePress(slot, offset, size),
    default_control: "default", hover_control: "hover", pressed_control: "default",
    controls: states.map(state => {
      const path = sprite.startsWith("pat_")
        ? "textures/tzgq/journal/" + sprite + (state === "default" ? "" : "_" + state)
        : "textures/tzgq/journal/journal_" + sprite + "_" + state;
      const face = frame ? art("", [JOURNAL_HIT_PADDING, JOURNAL_HIT_PADDING], [frame, frame]) : art("");
      return { [state]: { ...face, texture: path } };
    }),
  };
}

function flowFooter(d: number, index: number, total: number): Children {
  return [
    { divider: art("divider_full", [140, 191], [39, 3]) },
    { number: { ...text(`${index + 1} / ${total}`, [140, 196], [40, 10], true), localize: false } },
    ...(["prev", "next"] as const).map((direction, i) => {
      const offset: Pair = [i ? 181 : 121, 195];
      const size: Pair = [18, 11];
      const sprite = "pat_" + direction;
      // The disabled face is always present. Enabled buttons draw their
      // opaque faces on top of it and never gate themselves on a click.
      return { [direction]: panel(offset, size, [
        { disabled: { ...art(""), texture: "textures/tzgq/journal/" + sprite, alpha: 0.4 } },
        { enabled: visible(d + flowSlots.navigation, hasTag("|" + direction + "|"),
          panel([0, 0], full, [{ press: flowButton(d + flowSlots[direction], [0, 0], size, sprite) }])) },
      ]) };
    }),
  ];
}

/** The list and the sheet occupy the same container at different times. Slot
 * zero selects one page, so removing the item under a pointer cannot collapse
 * the scroll range or change any node's appearance. */
export function journalFlowPages(
  pages: BuiltPage[], contents: Record<string, UiControl>, foreground: (id: string, key?: string) => string,
  strips?: IconStripRegistry, animations?: UsedFlipAnimations,
): Children {
  const { width, height, inner } = JOURNAL_FLOW;
  return pages.flatMap((page): Children => {
    if (!page.flow) return [];
    const d = page.detailStart!;
    const chapter = pages.filter(p => p.campaignId === page.campaignId && p.chapterId === page.chapterId);
    const multi = chapter.length > 1;
    const content = "journal_flow_" + page.layoutId;
    const size: Pair = [page.width, page.height];
    const nodes = page.flow.nodes.map((quest, index) => {
      const { frame, hit, icon, inset } = journalMetrics(quest.frameSize);
      const texture = foreground(quest.icon, page.campaignId + "/" + quest.id);
      const state = d + flowSlots.states + Math.floor(index / flowSlots.group);
      const when = (tag: string, child: UiControl) => visible(state, hasTag("|" + tag + index % flowSlots.group + "|"), child);
      const hitOffset: Pair = [-JOURNAL_HIT_PADDING, -JOURNAL_HIT_PADDING];
      const button = index + 1;
      return { ["node_" + index]: panel([quest.x - frame / 2, quest.y - frame / 2], [frame, frame], [
        { normal: when("n", panel([0, 0], full, [
          { press: flowButton(button, hitOffset, [hit, hit], "node", frame) },
        ])) },
        { selected: when("s", panel([0, 0], full, [
          { frame: art("node_pressed") }, { press: barePress(button, hitOffset, [hit, hit]) },
        ])) },
        { secret: when("q", panel([0, 0], full, [
          { frame: art("node_default") }, { question: { ...text("?", [0, 0], full, true), localize: false } },
        ])) },
        { icon: when("v", resolveIconControl(texture, placement([inset, inset], [icon, icon], 12), strips, animations)) },
        { locked: when("l", art("badge_lock", [frame - 7, -2], [7, 8], 13)) },
        { claimable: when("r", art("badge_claimable", [frame - 7, -2], [7, 7], 13)) },
        { complete: when("c", art("badge_done", [frame - 7, -2], [7, 7], 13)) },
      ], 4) };
    });
    contents[content] = panel([0, 0], [inner.width, page.height], [
      { page_layer: panel([Math.max(0, Math.floor((inner.width - page.width) / 2)), 0], size, [
        ...(page.flow.texture ? [{ lines: { ...art("", [0, 0], size, 2), texture: page.flow.texture } }] : []),
        ...nodes,
      ]) },
    ]);
    const sheet = panel([0, 0], [width, height], [
      ...bookmarks(pages, page),
      { sheet: art("sheet", [0, 0], full, 4) },
      // The chapter name is the title; long names are clipped at the close button.
      { title: { ...placement([11, 8], [285, 10], 5), type: "panel", clips_children: true, controls: [
        { name: { ...text(page.chapterTitleKey, [0, 0], ["default", 10]), layer: 5 } },
      ] } },
      { dots: { ...art("dots", [11, 17], [285, 1], 5), tiled: true } },
      { close: flowButton(d + flowSlots.close, [303, 4], [13, 13], "close") },
      { viewport: { ...placement([inner.x, inner.y], [inner.width, inner.height - (multi ? 18 : 0)], 6),
        type: "panel", clips_children: true, controls: [{ "scroll@common.scrolling_panel": journalScroll(content) }] } },
      ...(multi ? [{ footer: panel([0, 0], full, flowFooter(d, chapter.indexOf(page), chapter.length), 6) }] : []),
    ]);
    return [{ ["tzgq_flow_" + page.layoutId]: visible(0, hasTag("|flow:" + page.layoutId + "|"),
      { ...sheet, anchor_from: "center", anchor_to: "center" }) }];
  });
}

/** Board name, or the selected rarity in its own colour. */
function boardScope(board: BountyBoard): UiControl {
  const title = (tag: string, key: string, color?: UiControl["color"]) => visible(0, hasTag("|scope:" + tag + "|"),
    panel([0, 0], full, [{ name: { ...text(key, [0, 0], full), ...(color && { color }) } }]));
  return panel([0, 0], ["100%", 11], [
    { all: title("all", board.titleKey) },
    ...boardRarities(board).map(rarity => ({
      [rarity]: title(rarity, "tzgq.ui.bounty_rarity_" + rarity, inkColor(rarityInk[rarity])),
    })),
  ]);
}

function rarityBookmarks(board: BountyBoard, page: BuiltPage, index: number) {
  const ribbons = bookmarks(boardRarities(board).map(r => ({
    ...page, campaignId: "board", chapterId: r, chapterColor: rarityRibbon[r],
  })));
  return ribbons.map(({ ribbons_board }) => ({ ribbons_board: visible(0, hasTag(bountyPage(index)), ribbons_board) }));
}

// Only metadata determines the height. Picking up an action stack cannot reflow the book.
function boardRows(board: BountyBoard, m: number): UiControl {
  return {     type: "stack_panel", orientation: "vertical", size: ["100%", "100%c"], controls: [
    {         info: panel([4, 0], [98, 14], [
      { selected: visible(0, hasTag("|info|"), art("highlight", [0, 0], [94, 12])) },
      { caption: text("tzgq.ui.journal_board_info", [2, 1], [92, 11]) }, { press: barePress(JOURNAL_FIRST_ROW) },
    ])       },
    ...Array.from({ length: Math.min(8, boardSlots(board)) }, (_, i) => {
      const slot = m + i;
      const when = (tag: string, child: UiControl) => visible(slot, hasTag("|" + tag + "|"), child);
      return {           // No collection_index here: a stack panel's children cannot carry one (content log).
        ["offer_" + i]: panel([4, 0], [98, "100%cm"], [
        ...[1, 2, 3].map(n => ({               ["lines_" + n]: when("n" + n, panel([0, 0], [98, ROW + (n - 1) * EXTRA], [
          { selected: when("selected", art("highlight", [17, 0], [75, "100%"])) },
          { caption: { ...text("#text", [19, 1], [72, "100%"], false), collection_index: slot, bindings: [hover, bind(rowText, "#text")] } },
          { press: barePress(JOURNAL_FIRST_ROW + 1 + i) },
        ]))             })),
        { arrow: when("selected", art("arrow_r", [92, 3], [5, 6])) },
        { branch: when("cont", art("tree_t", [3, 0], [3, ROW])) },
        { corner: when("last", art("tree_l", [3, 0], [3, 6])) },
        ...[2, 3].map(n => ({ ["branch_" + n]: when("l" + n + "c", art("tree_v", [3, ROW + (n - 2) * EXTRA], [1, EXTRA])) })),
        ...["active", "claimable", "locked", "waiting", "failed", "pinned"].map(state => ({
          [state]: when(state, {                 ...art(state === "pinned" ? "icon_pin" : "state_" + (state === "waiting" ? "locked" : state), [9, 2], [8, 8], 3),
            ...(state === "failed" && { texture: "textures/ui/redX1" }), alpha: state === "waiting" ? 0.5 : 1               }),
        })),
      ])         };
    }),
  ]   };
}
