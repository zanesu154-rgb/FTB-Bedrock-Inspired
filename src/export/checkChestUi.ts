import { JOURNAL_FIRST_ROW } from "./journal";
import { hasChainedSubtraction } from "./uiExpression";
import { containerSlots } from "./layout";
import { signsContent } from "./bountySigns";
import { uiText } from "../i18n/messages";
import { BOUNTY_FAILED_TEXTURE, bountyMetadataStart } from "./bountyUi";
import { BTB_CHECK, BTB_CLOSE, BTB_ERROR } from "../skin/btb";
import { representativeTextures, spawnEggTextures } from "../schema/conditionArt";
import { CONTAINER_SLOTS, MODAL_SLOTS } from "./contract";
import { expandChestTemplates } from "./chestTemplates";
import { DETAIL_PANEL_MARKER, DETAIL_SHARED_OVERLAY, DETAIL_SHARED_UNDERLAY, DETAIL_SLOTS, DETAIL_SLOT_COUNTS, OVERLAY_TEXTURE, VANILLA_TOOLTIP, detailMarker, hasTag } from "./detailUi";
import { CHEST_TITLE, frameFitsCanvas } from "./chestUi";
import { potionTextures } from "../schema/potions";
import { LOGICAL_VANILLA, VANILLA_ICONS } from "../skin/vanilla-icons";
import { normalizeNineSlice, pngSize, type TextureMetadata } from "../editor/nineSlice";
import type { LayoutIndex } from "./checkJsonUi";
import type { UiControl } from "./jsonUi";
import { BOUNTY_ACTION_SLOTS, BOUNTY_METADATA_SLOTS, boardControl, bountyPage } from "../schema/bounty";

const path = "Quests_RP/ui/chest_screen.json";
// Mojang/bedrock-samples resource_pack/textures/ui/*.json. These are safe
// stretched, but tiling a zero-sized center hangs the Bedrock renderer.
const vanillaSlices = new Map<string, TextureMetadata & { base_size: [number, number] }>([
  ["textures/ui/book_pageedge_left", { base_size: [40, 120], nineslice_size: [40, 40, 0, 40] }],
  ["textures/ui/book_pageedge_right", { base_size: [40, 120], nineslice_size: [0, 40, 40, 40] }],
  ["textures/ui/book_frame", { base_size: [42, 42], nineslice_size: 21 }],
]);
const vanilla = new Set([
  ...vanillaSlices.keys(),
  OVERLAY_TEXTURE, VANILLA_TOOLTIP, BTB_CHECK, BTB_CLOSE, BTB_ERROR, BOUNTY_FAILED_TEXTURE,
  "textures/ui/timer", "textures/ui/refresh", "textures/ui/refresh_hover", "textures/ui/aimassist_block_highlight",
  "textures/ui/creator_icon", "textures/ui/time", "textures/ui/trade_icon", "textures/ui/random_dice", "textures/ui/icon_blackfriday",
  ...potionTextures,
  ...Object.values(representativeTextures), ...Object.values(spawnEggTextures), ...Object.values(VANILLA_ICONS), ...Object.values(LOGICAL_VANILLA),
]);
const children = (control?: UiControl): [string, UiControl][] =>
  (control?.controls ?? []).flatMap(group => Object.entries(group));

// Only compare the same axis: a vertical stack may safely fill its parent's width.
// %c and %sm measure children or siblings, not the parent.
export function checkControlTree(name: string, parent: UiControl, fail: (reason: string) => void, visit?: (control: UiControl) => void) {
  visit?.(parent);
  const entries = children(parent);
  if (parent.type === "button") {
    for (const field of ["hover_control", "pressed_control", "default_control"]) {
      const ref = parent[field];
      if (ref !== undefined && !entries.some(([key]) => key.split("@")[0] === ref)) {
        fail(uiText("error.checkChestUi.buttonChild", { p0: name, p1: field, p2: String(ref) }));
      }
    }
  }
  for (const [key, child] of entries) {
    const childName = name + "/" + key;
    // The game drops a control without a type, with everything in it. After "@" comes a control that has one.
    if (child.type === undefined && !key.includes("@")) fail(uiText("error.checkChestUi.noType", { p0: childName }));
    for (const axis of [0, 1]) {
      const size = parent.size?.[axis] ?? (parent.type === "label" ? "default" : undefined);
      if (typeof size !== "string" || !/(?:%(?:c|sm)\b|default)/.test(size)) continue;
      for (const pair of [child.size, child.offset]) {
        const value = Array.isArray(pair) ? pair[axis] : undefined;
        if (typeof value === "string" && /%(?![a-z])/i.test(value)) {
          fail(uiText("error.checkChestUi.circularSize", { p0: childName, p1: size, p2: value }));
        }
      }
    }
    checkControlTree(childName, child, fail, visit);
  }
}

export function checkChestUi(files: Map<string, Uint8Array>, layouts?: LayoutIndex, externalTextures: ReadonlySet<string> = new Set()): string[] {
  const errors: string[] = [];
  const fail = (message: string) => errors.push(`${path}：${message}`);
  const raw = files.get(path);
  if (!raw) return [uiText("error.checkChestUi.13", { p0: path })];
  try {
    const defs = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/_ui_defs.json")));
    if (defs.ui_defs?.filter((entry: unknown) => entry === "ui/chest_screen.json").length !== 1) {
      fail(uiText("error.checkChestUi.14"));
    }
  } catch { fail(uiText("error.checkChestUi.15")); }
  const checkedTiles = new Set<string>();
  function checkTile(control: UiControl, file: string) {
    if (control.type !== "image" || control.tiled !== true || typeof control.texture !== "string") return;
    const texture = control.texture.replace(/\.png$/i, "");
    if (checkedTiles.has(texture)) return;
    checkedTiles.add(texture);
    const asset = "Quests_RP/" + texture;
    const bytes = files.get(asset + ".json");
    const known = vanillaSlices.get(texture);
    try {
      const meta = bytes ? JSON.parse(new TextDecoder().decode(bytes)) : known;
      if (meta?.nineslice_size == null) return;
      const png = files.get(asset + ".png");
      const pixels = png ? pngSize(png) : meta.base_size;
      if (!pixels) throw Error(uiText("error.checkChestUi.51"));
      normalizeNineSlice(meta, pixels);
    } catch (error) {
      errors.push(file + " / " + texture + " (tiled): " + String(error));
    }
  }
  function parseUi(bytes: Uint8Array, file: string) {
    return JSON.parse(new TextDecoder().decode(bytes), (key, value) => {
      if (value?.type === "image") checkTile(value, file);
      if (key === "source_property_name" && typeof value === "string" && hasChainedSubtraction(value)) {
        errors.push(file + "： " + uiText("error.checkChestUi.subtraction", { p0: value }));
      }
      return value;
    });
  }
  const hudPath = "Quests_RP/ui/hud_screen.json";
  const hud = files.get(hudPath);
  let doc;
  try { doc = expandChestTemplates(parseUi(raw, path)); }
  catch (error) { return [uiText("error.checkChestUi.16", { p0: path, p1: error instanceof Error ? error.message : error })]; }
  for (const [key, control] of Object.entries(doc)) {
    if (control && typeof control === "object") checkControlTree(key, control as UiControl, fail, control => checkTile(control, path));
  }
  if (hud) {
    try {
      const failHud = (message: string) => errors.push(`${hudPath}：${message}`);
      for (const [key, control] of Object.entries(parseUi(hud, hudPath))) if (control && typeof control === "object") checkControlTree(key, control as UiControl, failHud);
    }
    catch (error) { errors.push(uiText("error.checkChestUi.16", { p0: hudPath, p1: String(error) })); }
  }
  const routes = doc.small_chest_screen?.modifications?.[0]?.value;
  const matches = Array.isArray(routes) ? routes.filter(route => route.$screen_content === "chest.tzgq_quest_book") : [];
  const shell = doc.tzgq_quest_book?.controls?.[0]?.tzgq_data as UiControl | undefined;
  const controls = new Map(children(shell));
  const drawerChrome = new Map(children(controls.get("btb_drawer_chrome")));
  const drawer = new Map(children(drawerChrome.get("btb_drawer")));
  const markers: { text: string; name: string }[] = [];
  function collectMarkers(parent: UiControl | undefined, prefix = "") {
    for (const [name, control] of children(parent)) {
      const qualified = prefix + name;
      if (control.collection_index === 0 && !/^(drawer_campaign_|sidebar_campaign_|scroll_shield_|scroll_chrome_|quest_extras$)/.test(name)) for (const binding of control.bindings ?? []) {
        if (binding.target_property_name !== "#visible") continue;
        for (const match of (binding.source_property_name ?? "").matchAll(/'((?:page:|[|]detail:|[|]modal:)[^']+)'/g)) {
          markers.push({ text: match[1], name: qualified });
        }
      }
      collectMarkers(control, qualified + "/");
    }
  }
  collectMarkers(shell);
  for (const [index, marker] of markers.entries()) {
    for (const other of markers.slice(index + 1)) {
      if (marker.text.includes(other.text) || other.text.includes(marker.text)) {
        fail(uiText("error.checkChestUi.17", { p0: marker.name, p1: marker.text, p2: other.name, p3: other.text }));
      }
    }
  }
  const script = new TextDecoder().decode(files.get("Quests_BP/scripts/generated/chestTitles.js"));
  if (doc.namespace !== "chest" || matches.length !== 1 ||
      matches[0].requires !== `($new_container_title = '${CHEST_TITLE}')` ||
      script.trim() !== `export const chestTitle = ${JSON.stringify(CHEST_TITLE)};` ||
      shell?.collection_name !== "container_items") fail(uiText("error.checkChestUi.18"));
  const allPages = Object.entries(layouts ?? {}).flatMap(([campaignId, chapters]) =>
    Object.values(chapters).flatMap(pages => Object.values(pages).map(page => ({ ...page, campaignId }))));
  const detailSlots = allPages[0]?.detailSlots ?? DETAIL_SLOTS;
  if (!DETAIL_SLOT_COUNTS.includes(detailSlots) || allPages.some(page => (page.detailSlots ?? DETAIL_SLOTS) !== detailSlots)) {
    fail(uiText("error.checkChestUi.29", { p0: "layouts" }));
  }
  const journal = controls.get("tzgq_journal");
  const journalDetails = new Map(children(new Map(children(journal)).get("right")));
  const detailStart = journal ? JOURNAL_FIRST_ROW + children(doc.journal_rows).filter(([key]) => key.startsWith("journal_row_")).length :
    Math.max(controls.has("tzgq_bounty_board") ? BOUNTY_ACTION_SLOTS + 1 : 1, ...allPages.map(page => page.actions.length + page.edges.length + 1));
  const expectedDetails = new Set<string>();
  function visitDetail(name: string, parent: UiControl) {
    for (const [key, control] of children(parent)) {
      const slot = control.collection_index;
      // The shared page of changed quests shows a quest's own recipes and lists by the open quest.
      if ((slot !== undefined || control.type === "button") && !(slot === 0 && key === "quest_extras") &&
          (typeof slot !== "number" || !Number.isInteger(slot) || slot < detailStart || slot >= detailStart + detailSlots)) {
        fail(uiText("error.checkChestUi.19", { p0: name, p1: key, p2: slot }));
      }
      if (control.texture && !vanilla.has(control.texture) && !externalTextures.has(control.texture) && !files.has(`Quests_RP/${control.texture}.png`)) {
        fail(uiText("error.checkChestUi.20", { p0: name, p1: key, p2: control.texture }));
      }
      visitDetail(name, control);
    }
  }
  if (journal) {
    const name = "tzgq_journal";
    if (journal.collection_index !== 0 || !journal.bindings?.some(b => b.source_property_name === hasTag("|journal:"))) {
      fail(uiText("error.checkChestUi.21", { p0: name }));
    }
    if (containerSlots(detailStart - 1, controls.has("tzgq_journal_board"), detailSlots) > CONTAINER_SLOTS) {
      fail(uiText("error.checkChestUi.28", { p0: name }));
    }
    const buttons = new Set<number>();
    function checkList(parent: UiControl) {
      for (const [key, control] of children(parent)) {
        if (key === "right") continue;
        const slot = control.collection_index;
        if (control.type === "button") {
          if (typeof slot !== "number" || !Number.isInteger(slot) || slot < 1 || slot >= detailStart ||
              !Array.isArray(control.button_mappings) || !control.button_mappings.some(mapping => mapping.to_button_id === "button.container_auto_place")) {
            fail(uiText("error.checkChestUi.24", { p0: name, p1: key, p2: slot }));
          } else buttons.add(slot);
        }
        if (control.texture && !vanilla.has(control.texture) && !files.has(`Quests_RP/${control.texture}.png`)) {
          fail(uiText("error.checkChestUi.20", { p0: name, p1: key, p2: control.texture }));
        }
        checkList(control);
      }
    }
    checkList(journal);
    for (let slot = 1; slot < detailStart; slot++) {
      if (slot >= 4 && slot <= 11 || slot === 12) continue; // chapter-dependent bookmarks and title gate
      if (!buttons.has(slot)) fail(uiText("error.checkChestUi.24", { p0: name, p1: "journal", p2: slot }));
    }
    for (const [key, control] of journalDetails) visitDetail(key, control);
    for (const [key, control] of Object.entries(doc)) {
      if (key.startsWith("journal_body_") || key.startsWith("journal_progress_")) visitDetail(key, control as UiControl);
    }
  }
  for (const page of allPages) {
    if (journal) {
      if (!("journal" in page && page.journal) || page.detailStart !== detailStart || page.actions.length || page.edges.length) {
        fail(uiText("error.checkChestUi.27", { p0: page.token }));
      }
      for (const [quest, id] of Object.entries(page.details ?? {})) {
        if (page.links?.[quest]) continue; // Uses the details of its own page.
        const name = "tzgq_detail_" + id;
        if (expectedDetails.has(name) || !journalDetails.has(name) ||
            !markers.some(marker => marker.name === "tzgq_journal/right/" + name && marker.text === detailMarker(id))) {
          fail(uiText("error.checkChestUi.31", { p0: name }));
        }
        expectedDetails.add(name);
      }
      continue;
    }
    const id = page.token.split("/").at(-1);
    const name = `tzgq_page_${id}`;
    const root = controls.get(name);
    if (root?.collection_index !== 0 || root.collection_name !== "container_items" ||
        !root.bindings?.some(binding => binding.target_property_name === "#visible" &&
          binding.source_property_name?.includes(`'page:${id}'`))) fail(uiText("error.checkChestUi.21", { p0: name }));
    const graph = new Map(children(root)).get("graph");
    const graphChildren = new Map(children(graph));
    const port = graphChildren.get("graph_port");
    const layer = new Map(children(port ?? graph)).get("page_layer");
    const sharedSize = [...controls].find(([key]) => key.startsWith("tzgq_page_"))?.[1].size;
    if (root?.anchor_from !== "center" || root.anchor_to !== "center" ||
        !graph?.size || !layer?.size || root.size?.some((size, axis) => size !== sharedSize?.[axis]) ||
        // A full-screen graph takes the rest of the screen, so only the page has a size of its own.
        [...graph.size.every(size => /^100%(?: - \d+px)?$/.test(String(size))) ? [] : graph.size, ...layer.size].some(size => !Number.isFinite(Number(size)) || Number(size) <= 0)) {
      fail(uiText("error.checkChestUi.22", { p0: name }));
    }
    const disabled = new Set<number>();
    if (!port && graph?.size && layer?.offset && Array.isArray(layer.offset)) {
      for (const [key, node] of children(layer)) {
        const index = /^action_(\d+)$/.exec(key)?.[1];
        if (index === undefined || !node.offset || !Array.isArray(node.offset) || !node.size) continue;
        const x = Number(layer.offset[0]) + Number(node.offset[0]);
        const y = Number(layer.offset[1]) + Number(node.offset[1]);
        if (!frameFitsCanvas(x, y, [Number(node.size[0]), Number(node.size[1])],
          { width: Number(graph.size[0]), height: Number(graph.size[1]) })) disabled.add(Number(index) + 1);
      }
    }
    const clicks = new Set<number>();
    const edges = new Set<number>();
    // Sidebar entries repeat once per row they can land on (entry_<index>_<row>); all copies press the same slot.
    const sidebarSlots = new Set<number>();
    function visit(key: string, control: UiControl, expectedSlot?: number, repeat = false) {
      if (/^action_\d+$/.test(key)) expectedSlot = Number(key.slice(7)) + 1;
      const entry = /^entry_(\d+)_\d+$/.exec(key);
      if (entry) {
        expectedSlot = Number(entry[1]) + 1;
        repeat = true;
      }
      if (control.factory) fail(uiText("error.checkChestUi.23", { p0: name, p1: key }));
      if (control.texture && !vanilla.has(control.texture) && !externalTextures.has(control.texture) && !files.has(`Quests_RP/${control.texture}.png`)) {
        fail(uiText("error.checkChestUi.20", { p0: name, p1: key, p2: control.texture }));
      }
      const slot = Number(control.collection_index);
      if (control.type === "button" && key === "addon_hint") {
        // The missing-pack explanation is hover-only and cannot replace a chapter's press target.
        if (!repeat || slot !== expectedSlot || (page.actions[slot - 1] as { kind?: string } | undefined)?.kind !== "chapter" ||
            !Array.isArray(control.button_mappings) || control.button_mappings.length || control.hover_control !== "notice") {
          fail(uiText("error.checkChestUi.24", { p0: name, p1: key, p2: slot }));
        }
      } else if (control.type === "button") {
        if (slot !== expectedSlot || disabled.has(slot) || (clicks.has(slot) && !(repeat && sidebarSlots.has(slot))) || slot < 1 || slot > page.actions.length || !Number.isInteger(slot) ||
            !control.bindings?.some(binding => binding.binding_collection_name === "container_items") ||
            !Array.isArray(control.button_mappings) ||
            !control.button_mappings.some(mapping => mapping.to_button_id === "button.container_auto_place")) {
          fail(uiText("error.checkChestUi.24", { p0: name, p1: key, p2: slot }));
        }
        clicks.add(slot);
        if (repeat) sidebarSlots.add(slot);
      }
      if (/^edge_\d+$/.test(key)) {
        if (slot !== page.actions.length + Number(key.slice(5)) + 1) fail(uiText("error.checkChestUi.25", { p0: name, p1: key, p2: slot }));
        edges.add(slot);
      }
      for (const [child, value] of children(control)) visit(child, value, expectedSlot, repeat);
    }
    if (root) visit(name, root);
    const scrollChrome = controls.get(`scroll_chrome_${id}`);
    if (scrollChrome) visit(`scroll_chrome_${id}`, scrollChrome);
    const sharedSidebar = drawer.size ? "drawer_campaign_" : [...controls.keys()].some(key => key.startsWith("sidebar_campaign_")) ? "sidebar_campaign_" : "";
    if (sharedSidebar) {
      // One sidebar per campaign, shown by the campaign tag the script adds to slot 0.
      const drawerPage = (drawer.size ? drawer : controls).get(sharedSidebar + page.campaignId);
      if (drawerPage?.collection_index !== 0 ||
          !drawerPage.bindings?.some(binding => binding.target_property_name === "#visible" &&
            binding.source_property_name?.includes(`'|camp:${page.campaignId}|'`))) {
        fail(uiText("error.checkChestUi.26", { p0: name }));
      } else visit(sharedSidebar + page.campaignId, drawerPage);
    }
    if (clicks.size !== page.actions.length - disabled.size || edges.size !== page.edges.length) fail(uiText("error.checkChestUi.27", { p0: name }));
    if (containerSlots(page.actions.length + page.edges.length, controls.has("tzgq_bounty_board"), detailSlots) > CONTAINER_SLOTS) fail(uiText("error.checkChestUi.28", { p0: name }));
    if (!page.details) continue; // Older exports and the standalone prototype.
    if (page.detailStart !== detailStart || (Object.keys(page.details).length && detailStart + detailSlots > 500)) {
      fail(uiText("error.checkChestUi.29", { p0: name }));
    }
    const questIds = page.actions.flatMap(action => {
      const entry = action as { kind?: string; id?: string };
      return entry.kind === "quest" && entry.id ? [entry.id] : [];
    });
    if (questIds.length !== Object.keys(page.details).length || questIds.some(id => !Object.hasOwn(page.details!, id))) {
      fail(uiText("error.checkChestUi.30", { p0: name }));
    }
    for (const [quest, id] of Object.entries(page.details)) {
      if (page.links?.[quest]) continue;
      const detailName = `tzgq_detail_${id}`;
      const detail = controls.get(detailName);
      if (expectedDetails.has(detailName) || !detail || !markers.some(marker => marker.name === detailName && marker.text === detailMarker(id))) {
        fail(uiText("error.checkChestUi.31", { p0: detailName }));
        continue;
      }
      expectedDetails.add(detailName);
      visitDetail(detailName, detail);
    }
  }
  const boardList = (name: "tzgq_bounty_board" | "tzgq_journal_board") =>
    [...controls].filter(([key]) => key === name || key.startsWith(name + "_")).map(([, control]) => control);
  const bountyBoards = boardList("tzgq_bounty_board"), paperBoards = boardList("tzgq_journal_board");
  const bountyDetails = [...controls].filter(([name]) => name.startsWith("tzgq_bounty_detail_"));
  const bountyScript = files.get("Quests_BP/scripts/generated/bounty.js");
  if (paperBoards.length) {
    if (!journal || !bountyScript || bountyBoards.length || bountyDetails.length || paperBoards.some((board, index) => board.collection_index !== 0 ||
        !board.bindings?.some(b => b.source_property_name === hasTag(bountyPage(index))))) fail(uiText("error.checkChestUi.33"));
    try {
      const source = new TextDecoder().decode(bountyScript);
      const boards = JSON.parse(source.replace(/^export default /, "").replace(/;\s*$/, ""));
      const metadata = bountyMetadataStart(detailStart, detailSlots);
      if (boards.length !== paperBoards.length) fail(uiText("error.checkChestUi.32"));
      paperBoards.forEach((paperBoard, index) => {
      const generated = boards[index];
      if (!generated.journal || generated.detailStart !== detailStart || generated.metadataStart !== metadata ||
        metadata + BOUNTY_METADATA_SLOTS > CONTAINER_SLOTS) fail(uiText("error.checkChestUi.40"));
      const right = new Map(children(new Map(children(paperBoard)).get("right")));
      const expected = new Set(["special", "info", "journal_shared"]);
      for (const pool of generated.pools) for (const entry of pool.bounties) {
        const name = "tzgq_detail_" + entry.detailId;
        if (expected.has(name) || !markers.some(m => m.name === boardControl("tzgq_journal_board", index) + "/right/" + name && m.text === detailMarker(entry.detailId))) fail(uiText("error.checkChestUi.44"));
        expected.add(name);
      }
      if (expected.size !== right.size || [...expected].some(key => !right.has(key))) fail(uiText("error.checkChestUi.44"));
      });
    } catch { fail(uiText("error.checkChestUi.45")); }
  } else if (Boolean(bountyBoards.length) !== Boolean(bountyScript) || Boolean(bountyBoards.length) !== Boolean(bountyDetails.length)) {
    fail(uiText("error.checkChestUi.32"));
  }
  bountyBoards.forEach((bountyBoard, index) => {
    if (bountyBoard.collection_index !== 0 || bountyBoard.collection_name !== "container_items" ||
        !bountyBoard.bindings?.some(binding => binding.source_property_name === hasTag(bountyPage(index)))) fail(uiText("error.checkChestUi.33"));
    const buttonSlots = new Set<number>();
    const metadata = bountyMetadataStart(detailStart, detailSlots);
    if (metadata + BOUNTY_METADATA_SLOTS > CONTAINER_SLOTS) fail(uiText("error.checkChestUi.34"));
    function visitBoard(parent: UiControl) {
      for (const [name, control] of children(parent)) {
        const slot = control.collection_index;
        const inRange = typeof slot === "number" && Number.isInteger(slot) &&
          (slot >= 1 && slot <= BOUNTY_ACTION_SLOTS || (control.type === "label" || control.type === "collection_panel") && slot >= metadata && slot < metadata + BOUNTY_METADATA_SLOTS);
        if ((slot !== undefined || control.type === "button") && !inRange) {
          fail(uiText("error.checkChestUi.35", { p0: name, p1: slot }));
        }
        if (control.bindings?.some(binding => binding.binding_type === "collection") && parent.type !== "collection_panel") {
          fail(uiText("error.checkChestUi.36", { p0: name }));
        }
        if (control.type === "button" && typeof slot === "number") {
          const interactive = Array.isArray(control.button_mappings) && control.button_mappings.length > 0;
          if (interactive && buttonSlots.has(slot)) fail(uiText("error.checkChestUi.37", { p0: name, p1: slot }));
          if (interactive) buttonSlots.add(slot);
        }
        if (control.texture && !files.has(`Quests_RP/${control.texture}.png`) && !vanilla.has(control.texture) && !externalTextures.has(control.texture)) {
          fail(uiText("error.checkChestUi.38", { p0: name, p1: control.texture }));
        }
        visitBoard(control);
      }
    }
    visitBoard(bountyBoard);
    const inner = new Map(children(bountyBoard)).get("inner");
    const signs = new Map(children(new Map(children(inner)).get("signs_port"))).get(signsContent(index));
    for (const [name, sign] of children(signs ?? inner)) {
      if (!name.startsWith("bounty_slot_")) continue;
      const slot = Number(name.slice("bounty_slot_".length));
      const layers = new Map(children(sign));
      for (const [key, expected] of [["sign", 20 + slot], ["offer_icon", 8 + slot]] as const) {
        // The orders of the Blueprint skin have no planks.
        if (key === "sign" && layers.has("order")) continue;
        const control = layers.get(key);
        if (control?.collection_index !== expected || !control.bindings?.some(binding => binding.target_property_name === "#texture")) {
          fail(uiText("error.checkChestUi.39", { p0: name, p1: key }));
        }
      }
    }
  });
  if (bountyBoards.length) {
    const metadata = bountyMetadataStart(detailStart, detailSlots);
    try {
      const source = new TextDecoder().decode(bountyScript);
      const boards = JSON.parse(/^export default (.*);$/.exec(source.trim())?.[1] ?? "");
      const expected = new Set<string>();
      if (boards.length !== bountyBoards.length) fail(uiText("error.checkChestUi.32"));
      for (const generated of boards) {
      if (generated.detailStart !== detailStart || generated.metadataStart !== metadata) fail(uiText("error.checkChestUi.40"));
      for (const pool of generated.pools) for (const entry of pool.bounties) {
        const name = `tzgq_bounty_detail_${entry.detailId}`;
        if (expected.has(name) || !markers.some(marker => marker.name === name && marker.text === `|detail:${entry.detailId}|bounty_panel|`)) {
          fail(uiText("error.checkChestUi.41", { p0: name }));
        }
        expected.add(name);
        const texture = entry.iconTexture;
        if (!vanilla.has(texture) && !externalTextures.has(texture) && !files.has(`Quests_RP/${texture}.png`)) {
          fail(uiText("error.checkChestUi.42", { p0: name, p1: texture }));
        }
        if (!files.has(`Quests_RP/textures/tzgq/bounty/hanging_sign_${entry.wood}_no_chains.png`)) fail(uiText("error.checkChestUi.43", { p0: name }));
      }
      }
      if (expected.size !== bountyDetails.length) fail(uiText("error.checkChestUi.44"));
      for (const [name, detail] of bountyDetails) visitDetail(name, detail);
    } catch { fail(uiText("error.checkChestUi.45")); }
  }
  const hasDetails = [...controls.keys()].some(name => name.startsWith("tzgq_detail_"));
  for (const name of [DETAIL_SHARED_UNDERLAY, DETAIL_SHARED_OVERLAY]) {
    const layers = children(shell).filter(([key]) => key === name);
    if (layers.length !== Number(hasDetails)) fail(uiText("error.checkChestUi.46", { p0: name }));
    for (const [, layer] of layers) {
      const visibility = layer.bindings?.filter(binding => binding.target_property_name === "#visible");
      if (layer.type !== "collection_panel" || layer.collection_name !== "container_items" || layer.collection_index !== 0 ||
          visibility?.length !== 1 || visibility[0].source_property_name !== hasTag(DETAIL_PANEL_MARKER)) {
        fail(uiText("error.checkChestUi.47", { p0: name }));
      }
      visitDetail(name, layer);
    }
  }
  for (const [name, modal] of controls) {
    const pins = name.startsWith("tzgq_pins_");
    if (!pins && !name.startsWith("tzgq_modal_")) continue;
    const start = detailStart + detailSlots;
    if (start + MODAL_SLOTS > CONTAINER_SLOTS || modal.collection_index !== 0 ||
        (!pins && !markers.some(marker => marker.name === name && marker.text.startsWith("|modal:")))) {
      fail(uiText("error.checkChestUi.48", { p0: name }));
    }
    const buttons = new Set<number>();
    const visit = (key: string, control: UiControl) => {
      const slot = control.collection_index;
      if ((slot !== undefined || control.type === "button") &&
          (typeof slot !== "number" || !Number.isInteger(slot) || slot < start || slot >= start + MODAL_SLOTS)) {
        fail(uiText("error.checkChestUi.49", { p0: name, p1: key, p2: slot }));
      }
      if (control.type === "button" && typeof slot === "number") {
        if (buttons.has(slot)) fail(uiText("error.checkChestUi.50", { p0: name, p1: key, p2: slot }));
        buttons.add(slot);
      }
      if (control.texture && !vanilla.has(control.texture) && !externalTextures.has(control.texture) && !files.has(`Quests_RP/${control.texture}.png`)) {
        fail(uiText("error.checkChestUi.20", { p0: name, p1: key, p2: control.texture }));
      }
      for (const [child, value] of children(control)) visit(child, value);
    };
    for (const [child, value] of children(modal)) visit(child, value);
  }
  for (const [file, bytes] of files) {
    if (!file.startsWith("Quests_RP/textures/tzgq/") || !file.endsWith(".json")) continue;
    try {
      const png = files.get(file.replace(/\.json$/, ".png"));
      if (!png) throw Error(uiText("error.checkChestUi.51"));
      const pixels = pngSize(png);
      const meta = JSON.parse(new TextDecoder().decode(bytes)) as { base_size?: [number, number] };
      // Journal slices are authored against the PNG pixels. Other skins may
      // declare a proportional base_size that is not the file's pixel size.
      if (file.includes("/textures/tzgq/journal/") &&
          (!meta.base_size || meta.base_size[0] !== pixels[0] || meta.base_size[1] !== pixels[1])) {
        throw Error(uiText("error.nineSlice.7"));
      }
      normalizeNineSlice(meta, pixels);
    } catch (error) { errors.push(`${file}：${error instanceof Error ? error.message : error}`); }
  }
  return errors;
}
