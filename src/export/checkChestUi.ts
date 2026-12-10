import { BOUNTY_FAILED_TEXTURE, bountyMetadataStart } from "./bountyUi";
import { BTB_CHECK, BTB_CLOSE, BTB_ERROR } from "../skin/btb";
import { representativeTextures, spawnEggTextures } from "../schema/conditionArt";
import { CONTAINER_SLOTS, MODAL_SLOTS } from "./contract";
import { expandChestTemplates } from "./chestTemplates";
import { DETAIL_PANEL_MARKER, DETAIL_SHARED_OVERLAY, DETAIL_SHARED_UNDERLAY, DETAIL_SLOTS, OVERLAY_TEXTURE, VANILLA_TOOLTIP, detailMarker, hasTag } from "./detailUi";
import { CHEST_TITLE, frameFitsCanvas } from "./chestUi";
import { LOGICAL_VANILLA, VANILLA_ICONS } from "../skin/vanilla-icons";
import { normalizeNineSlice, pngSize } from "../editor/nineSlice";
import type { LayoutIndex } from "./checkJsonUi";
import type { UiControl } from "./jsonUi";
import { BOUNTY_ACTION_SLOTS, BOUNTY_METADATA_SLOTS, BOUNTY_PAGE } from "../schema/bounty";

const path = "Quests_RP/ui/chest_screen.json";
const vanilla = new Set([
  OVERLAY_TEXTURE, VANILLA_TOOLTIP, BTB_CHECK, BTB_CLOSE, BTB_ERROR, BOUNTY_FAILED_TEXTURE,
  "textures/ui/timer", "textures/ui/refresh", "textures/ui/refresh_hover",
  "textures/ui/creator_icon", "textures/ui/time", "textures/ui/trade_icon", "textures/ui/random_dice", "textures/ui/icon_blackfriday",
  ...Object.values(representativeTextures), ...Object.values(spawnEggTextures), ...Object.values(VANILLA_ICONS), ...Object.values(LOGICAL_VANILLA),
]);
const children = (control?: UiControl): [string, UiControl][] =>
  (control?.controls ?? []).flatMap(group => Object.entries(group));

export function checkChestUi(files: Map<string, Uint8Array>, layouts?: LayoutIndex, externalTextures: ReadonlySet<string> = new Set()): string[] {
  const errors: string[] = [];
  const fail = (message: string) => errors.push(`${path}：${message}`);
  const raw = files.get(path);
  if (!raw) return [`${path}：未生成容器界面`];
  try {
    const defs = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/_ui_defs.json")));
    if (defs.ui_defs?.filter((entry: unknown) => entry === "ui/chest_screen.json").length !== 1) {
      fail("ui/chest_screen.json 必须在 _ui_defs.json 登记一次");
    }
  } catch { fail("无法解析 _ui_defs.json"); }
  let doc;
  try { doc = expandChestTemplates(JSON.parse(new TextDecoder().decode(raw))); }
  catch (error) { return [`${path}：无法解析容器界面（${error instanceof Error ? error.message : error}）`]; }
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
      if (control.collection_index === 0 && !/^(drawer_campaign_|scroll_shield_|scroll_chrome_)/.test(name)) for (const binding of control.bindings ?? []) {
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
        fail(`页签标记存在子串冲突：${marker.name} (${marker.text}) / ${other.name} (${other.text})`);
      }
    }
  }
  const script = new TextDecoder().decode(files.get("Quests_BP/scripts/generated/chestTitles.js"));
  if (doc.namespace !== "chest" || matches.length !== 1 ||
      matches[0].requires !== `($new_container_title = '${CHEST_TITLE}')` ||
      script.trim() !== `export const chestTitle = ${JSON.stringify(CHEST_TITLE)};` ||
      shell?.collection_name !== "container_items") fail("任务书标题路由缺失或行为包标题不一致");
  const allPages = Object.entries(layouts ?? {}).flatMap(([campaignId, chapters]) =>
    Object.values(chapters).flatMap(pages => Object.values(pages).map(page => ({ ...page, campaignId }))));
  const detailStart = Math.max(controls.has("tzgq_bounty_board") ? BOUNTY_ACTION_SLOTS + 1 : 1, ...allPages.map(page => page.actions.length + page.edges.length + 1));
  const expectedDetails = new Set<string>();
  function visitDetail(name: string, parent: UiControl) {
    for (const [key, control] of children(parent)) {
      const slot = control.collection_index;
      if ((slot !== undefined || control.type === "button") &&
          (typeof slot !== "number" || !Number.isInteger(slot) || slot < detailStart || slot >= detailStart + DETAIL_SLOTS)) {
        fail(`${name}/${key} 详情槽 ${slot} 无效`);
      }
      if (control.texture && !vanilla.has(control.texture) && !externalTextures.has(control.texture) && !files.has(`Quests_RP/${control.texture}.png`)) {
        fail(`${name}/${key} 缺少贴图 ${control.texture}`);
      }
      visitDetail(name, control);
    }
  }
  for (const page of allPages) {
    const id = page.token.split("/").at(-1);
    const name = `tzgq_page_${id}`;
    const root = controls.get(name);
    if (root?.collection_index !== 0 || root.collection_name !== "container_items" ||
        !root.bindings?.some(binding => binding.target_property_name === "#visible" &&
          binding.source_property_name?.includes(`'page:${id}'`))) fail(`${name} 缺少页签绑定`);
    const graph = new Map(children(root)).get("graph");
    const graphChildren = new Map(children(graph));
    const port = graphChildren.get("graph_port");
    const layer = new Map(children(port ?? graph)).get("page_layer");
    const sharedSize = [...controls].find(([key]) => key.startsWith("tzgq_page_"))?.[1].size;
    if (root?.anchor_from !== "center" || root.anchor_to !== "center" ||
        !graph?.size || !layer?.size || root.size?.some((size, axis) => size !== sharedSize?.[axis]) ||
        [...graph.size, ...layer.size].some(size => !Number.isFinite(Number(size)) || Number(size) <= 0)) {
      fail(`${name} 的外框尺寸必须与其他页一致，且画布与页面必须有有效尺寸`);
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
      if (control.factory) fail(`${name}/${key} 不应创建控件工厂`);
      if (control.texture && !vanilla.has(control.texture) && !externalTextures.has(control.texture) && !files.has(`Quests_RP/${control.texture}.png`)) {
        fail(`${name}/${key} 缺少贴图 ${control.texture}`);
      }
      const slot = Number(control.collection_index);
      if (control.type === "button") {
        if (slot !== expectedSlot || disabled.has(slot) || (clicks.has(slot) && !(repeat && sidebarSlots.has(slot))) || slot < 1 || slot > page.actions.length || !Number.isInteger(slot) ||
            !control.bindings?.some(binding => binding.binding_collection_name === "container_items") ||
            !Array.isArray(control.button_mappings) ||
            !control.button_mappings.some(mapping => mapping.to_button_id === "button.container_auto_place")) {
          fail(`${name}/${key} 的按钮槽 ${slot} 无效`);
        }
        clicks.add(slot);
        if (repeat) sidebarSlots.add(slot);
      }
      if (/^edge_\d+$/.test(key)) {
        if (slot !== page.actions.length + Number(key.slice(5)) + 1) fail(`${name}/${key} 的连线槽 ${slot} 无效`);
        edges.add(slot);
      }
      for (const [child, value] of children(control)) visit(child, value, expectedSlot, repeat);
    }
    if (root) visit(name, root);
    const scrollChrome = controls.get(`scroll_chrome_${id}`);
    if (scrollChrome) visit(`scroll_chrome_${id}`, scrollChrome);
    if (drawer.size) {
      // One sidebar per campaign, shown by the campaign tag the script adds to slot 0.
      const drawerPage = drawer.get(`drawer_campaign_${page.campaignId}`);
      if (drawerPage?.collection_index !== 0 ||
          !drawerPage.bindings?.some(binding => binding.target_property_name === "#visible" &&
            binding.source_property_name?.includes(`'|camp:${page.campaignId}|'`))) {
        fail(`${name} 缺少章节抽屉绑定`);
      } else visit(`drawer_campaign_${page.campaignId}`, drawerPage);
    }
    if (clicks.size !== page.actions.length - disabled.size || edges.size !== page.edges.length) fail(`${name} 的容器槽与 layout.js 不一致`);
    if (page.actions.length + page.edges.length + 1 > 500) fail(`${name} 超过 500 个容器槽`);
    if (!page.details) continue; // Older exports and the standalone prototype.
    if (page.detailStart !== detailStart || (Object.keys(page.details).length && detailStart + DETAIL_SLOTS > 500)) {
      fail(`${name} 的详情槽与图形槽重叠或超出 500 槽`);
    }
    const questIds = page.actions.flatMap(action => {
      const entry = action as { kind?: string; id?: string };
      return entry.kind === "quest" && entry.id ? [entry.id] : [];
    });
    if (questIds.length !== Object.keys(page.details).length || questIds.some(id => !Object.hasOwn(page.details!, id))) {
      fail(`${name} 详情任务与 layout.js 不一致`);
    }
    for (const id of Object.values(page.details)) {
      const detailName = `tzgq_detail_${id}`;
      const detail = controls.get(detailName);
      if (expectedDetails.has(detailName) || !detail || !markers.some(marker => marker.name === detailName && marker.text === detailMarker(id))) {
        fail(`${detailName} 详情控件缺失、重复或标记与 layout.js 不一致`);
        continue;
      }
      expectedDetails.add(detailName);
      visitDetail(detailName, detail);
    }
  }
  const bountyBoard = controls.get("tzgq_bounty_board");
  const bountyDetails = [...controls].filter(([name]) => name.startsWith("tzgq_bounty_detail_"));
  const bountyScript = files.get("Quests_BP/scripts/generated/bounty.js");
  if (Boolean(bountyBoard) !== Boolean(bountyScript) || Boolean(bountyBoard) !== Boolean(bountyDetails.length)) {
    fail("悬赏榜、详情和运行时配置必须同时存在");
  }
  if (bountyBoard) {
    if (bountyBoard.collection_index !== 0 || bountyBoard.collection_name !== "container_items" ||
        !bountyBoard.bindings?.some(binding => binding.source_property_name === hasTag(BOUNTY_PAGE))) fail("悬赏榜缺少页签绑定");
    const buttonSlots = new Set<number>();
    const metadata = bountyMetadataStart(detailStart);
    if (metadata + BOUNTY_METADATA_SLOTS > CONTAINER_SLOTS) fail("悬赏元数据槽超过容器范围");
    function visitBoard(parent: UiControl) {
      for (const [name, control] of children(parent)) {
        const slot = control.collection_index;
        const inRange = typeof slot === "number" && Number.isInteger(slot) &&
          (slot >= 1 && slot <= BOUNTY_ACTION_SLOTS || (control.type === "label" || control.type === "collection_panel") && slot >= metadata && slot < metadata + BOUNTY_METADATA_SLOTS);
        if ((slot !== undefined || control.type === "button") && !inRange) {
          fail(`悬赏榜/${name} 的槽位 ${slot} 无效`);
        }
        if (control.bindings?.some(binding => binding.binding_type === "collection") && parent.type !== "collection_panel") {
          fail(`悬赏榜/${name} 的贴图或文本绑定缺少 collection_panel 父级`);
        }
        if (control.type === "button" && typeof slot === "number") {
          const interactive = Array.isArray(control.button_mappings) && control.button_mappings.length > 0;
          if (interactive && buttonSlots.has(slot)) fail(`悬赏榜/${name} 重复使用按钮槽 ${slot}`);
          if (interactive) buttonSlots.add(slot);
        }
        if (control.texture && !files.has(`Quests_RP/${control.texture}.png`) && !vanilla.has(control.texture)) {
          fail(`悬赏榜/${name} 缺少贴图 ${control.texture}`);
        }
        visitBoard(control);
      }
    }
    visitBoard(bountyBoard);
    for (const [name, sign] of children(new Map(children(bountyBoard)).get("inner"))) {
      if (!name.startsWith("bounty_slot_")) continue;
      const slot = Number(name.slice("bounty_slot_".length));
      const layers = new Map(children(sign));
      for (const [key, expected] of [["sign", 20 + slot], ["offer_icon", 8 + slot]] as const) {
        const control = layers.get(key);
        if (control?.collection_index !== expected || !control.bindings?.some(binding => binding.target_property_name === "#texture")) {
          fail(`${name}/${key} 缺少贴图槽绑定`);
        }
      }
    }
    try {
      const source = new TextDecoder().decode(bountyScript);
      const generated = JSON.parse(/^export default (.*);$/.exec(source.trim())?.[1] ?? "");
      const expected = new Set<string>();
      if (generated.detailStart !== detailStart || generated.metadataStart !== metadata) fail("悬赏详情槽与布局不一致");
      for (const pool of generated.pools) for (const entry of pool.bounties) {
        const name = `tzgq_bounty_detail_${entry.detailId}`;
        if (expected.has(name) || !markers.some(marker => marker.name === name && marker.text === `|detail:${entry.detailId}|bounty_panel|`)) {
          fail(`${name} 详情控件缺失、重复或页签有误`);
        }
        expected.add(name);
        const texture = entry.iconTexture;
        if (!vanilla.has(texture) && !externalTextures.has(texture) && !files.has(`Quests_RP/${texture}.png`)) {
          fail(`${name} 缺少悬赏图标贴图 ${texture}`);
        }
        if (!files.has(`Quests_RP/textures/tzgq/bounty/hanging_sign_${entry.wood}_no_chains.png`)) fail(`${name} 缺少告示牌贴图`);
      }
      if (expected.size !== bountyDetails.length) fail("悬赏详情数量与运行时配置不一致");
      for (const [name, detail] of bountyDetails) visitDetail(name, detail);
    } catch { fail("无法解析悬赏榜运行时配置"); }
  }
  const hasDetails = [...controls.keys()].some(name => name.startsWith("tzgq_detail_"));
  for (const name of [DETAIL_SHARED_UNDERLAY, DETAIL_SHARED_OVERLAY]) {
    const layers = children(shell).filter(([key]) => key === name);
    if (layers.length !== Number(hasDetails)) fail(`${name} 共用详情层数量无效`);
    for (const [, layer] of layers) {
      const visibility = layer.bindings?.filter(binding => binding.target_property_name === "#visible");
      if (layer.type !== "collection_panel" || layer.collection_name !== "container_items" || layer.collection_index !== 0 ||
          visibility?.length !== 1 || visibility[0].source_property_name !== hasTag(DETAIL_PANEL_MARKER)) {
        fail(`${name} 缺少共用详情标记`);
      }
      visitDetail(name, layer);
    }
  }
  for (const [name, modal] of controls) {
    if (!name.startsWith("tzgq_modal_")) continue;
    const start = detailStart + DETAIL_SLOTS;
    if (start + MODAL_SLOTS > CONTAINER_SLOTS || modal.collection_index !== 0 ||
        !markers.some(marker => marker.name === name && marker.text.startsWith("|modal:"))) {
      fail(`${name} 的弹窗标记或槽位范围无效`);
    }
    const buttons = new Set<number>();
    const visit = (key: string, control: UiControl) => {
      const slot = control.collection_index;
      if ((slot !== undefined || control.type === "button") &&
          (typeof slot !== "number" || !Number.isInteger(slot) || slot < start || slot >= start + MODAL_SLOTS)) {
        fail(`${name}/${key} 的弹窗槽 ${slot} 无效`);
      }
      if (control.type === "button" && typeof slot === "number") {
        if (buttons.has(slot)) fail(`${name}/${key} 重复使用按钮槽 ${slot}`);
        buttons.add(slot);
      }
      if (control.texture && !vanilla.has(control.texture) && !externalTextures.has(control.texture) && !files.has(`Quests_RP/${control.texture}.png`)) {
        fail(`${name}/${key} 缺少贴图 ${control.texture}`);
      }
      for (const [child, value] of children(control)) visit(child, value);
    };
    for (const [child, value] of children(modal)) visit(child, value);
  }
  for (const [file, bytes] of files) {
    if (!file.startsWith("Quests_RP/textures/tzgq/") || !file.endsWith(".json")) continue;
    try {
      const png = files.get(file.replace(/\.json$/, ".png"));
      if (!png) throw Error("缺少同名 PNG");
      normalizeNineSlice(JSON.parse(new TextDecoder().decode(bytes)), pngSize(png));
    } catch (error) { errors.push(`${file}：${error instanceof Error ? error.message : error}`); }
  }
  return errors;
}
