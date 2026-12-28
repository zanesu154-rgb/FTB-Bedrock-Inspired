// Prototype of editing in the game. Not part of any release.
import { BlockTypes, CommandPermissionLevel, CustomCommandStatus, EntityTypes, ItemTypes, PlayerPermissionLevel, system, world } from "@minecraft/server";
import { CustomForm, ObservableBoolean, ObservableNumber, ObservableString, ObservableUIRawMessage } from "@minecraft/server-ui";
import { campaigns, indexCampaignEvents } from "../config/index.js";
import { ICONS } from "./data.js";

const PREFIX = "tzgq:e1:";
const TYPES = ["collect", "break_block", "kill"];
const TYPE_NAMES = ["收集物品", "破坏方块", "击杀生物"];
const editing = new Map();
const last = new Map();
const patches = new Map();
const text = value => ({ text: value });
const tr = key => ({ translate: key });
const keyOf = (campaign, quest) => `${campaign.id}:${quest.id}`;
const log = message => console.warn(`[BTB edit] ${message}`);

export const isEditing = id => editing.has(id);
export const mayEdit = player => {
  try {
    return player.commandPermissionLevel >= CommandPermissionLevel.GameDirectors || player.playerPermissionLevel === PlayerPermissionLevel.Operator;
  } catch { return false; }
};

/* ---- names and icons ---- */
function nameKey(kind, id) {
  try {
    if (kind === "kill") return EntityTypes.get(id)?.localizationKey ?? id;
    return (kind === "break_block" ? BlockTypes.get(id)?.localizationKey : ItemTypes.get(id)?.localizationKey) ?? ItemTypes.get(id)?.localizationKey ?? id;
  } catch (error) { log(`name ${id}: ${error}`); return id; }
}
const iconOf = (kind, id) => ICONS[kind === "kill" ? `${id}_spawn_egg` : id] ?? "textures/items/book_normal";
const targetField = { collect: "itemId", break_block: "blockId", kill: "entityId" };

/* ---- stored changes ---- */
function applyPatch(campaign, quest, patch) {
  const saved = patch.condition;
  if (saved) quest.conditions[0] = { id: quest.conditions[0].id, type: saved.type, [targetField[saved.type]]: saved.target, count: saved.count };
  if (patch.reward) {
    const index = quest.rewards.findIndex(entry => entry.type === "item");
    if (index >= 0) quest.rewards[index] = { id: quest.rewards[index].id, type: "item", itemId: patch.reward.target, count: patch.reward.count };
  }
  patches.set(keyOf(campaign, quest), patch);
  // The same objects are used everywhere, so the indexes are the only thing to rebuild.
  Object.assign(campaign, indexCampaignEvents(campaign.quests, campaign));
}
world.afterEvents.worldLoad.subscribe(() => {
  let count = 0;
  for (const campaign of campaigns.values()) for (const quest of campaign.quests) {
    const raw = world.getDynamicProperty(PREFIX + keyOf(campaign, quest));
    if (typeof raw !== "string") continue;
    try { applyPatch(campaign, quest, JSON.parse(raw)); count++; } catch (error) { log(`${quest.id}: ${error}`); }
  }
  log(`${count} edited quests loaded`);
});

/** Item names take 255 bytes, and a Chinese character or a font picture takes three of them. */
function fit(value) {
  let used = 0, out = "";
  for (const char of value) {
    const code = char.codePointAt(0);
    used += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
    if (used > 255) return out;
    out += char;
  }
  return out;
}

/** Puts the new texts into free slots of the quest details. */
export function decorateDetail(view) {
  const { detail, campaign, player } = view;
  const { slots, quest } = detail;
  if (!slots[29] && mayEdit(player)) slots[29] = { text: "|enabled|edit|", action: { kind: "edit" } };
  const patch = patches.get(keyOf(campaign, quest));
  if (!patch) return void (slots[4] &&= { ...slots[4], text: slots[4].text + "|plain|" });
  if (!slots[4]) return;
  slots[4].text += "|edited|";
  if (patch.title) {
    slots[4].text += "|retitled|";
    slots[10] = { text: "§r" + patch.title };
  }
  slots[22] = { text: iconOf(patch.condition.type, patch.condition.target) };
  slots[28] = { text: nameKey(patch.condition.type, patch.condition.target) };
  slots[16] = { text: nameKey("collect", patch.reward.target) };
  // Three ways to show a whole sentence in the player's language, and the screenshot code on two font pages.
  const { type, target, count } = patch.condition;
  const words = { collect: "收集", break_block: "破坏", kill: "击杀" };
  slots[32] = { text: `§r1. ${words[type]} ${count} x §e%${nameKey(type, target)}§r` };
  slots[34] = { text: "§r2.", lore: [{ translate: "tzgq.edit." + type, with: { rawtext: [{ text: String(count) }, tr(nameKey(type, target))] } }] };
  slots[35] = { text: "§r" + picture(16, 4, 0xe200) };
  slots[12] = { text: "§r" + picture(16, 4, 0xed00) };
  slots[33] = { text: iconOf("collect", patch.reward.target) };
  slots[36] = { text: "§r" + patch.reward.count };
  slots[31] = { ...slots[31], text: "§r" + slots[31].text };
  // Tags of their own: the exported pictures and buttons wait for the plain ones.
  for (const index of [5, 11]) if (slots[index]) slots[index].text = slots[index].text.replace("|", "|e_");
  for (const index of [10, 12, 16, 22, 28, 32, 33, 34, 35, 36]) if (slots[index]) slots[index].text = fit(slots[index].text);
  for (const index of [17, 23]) slots[index] = slots[index]?.action ? { ...slots[index], text: "|e_press|" } : { text: "|e_hover|" };
}

/** Rows of bytes between two markers. The last byte of a row is the sum of the others. */
export function picture(width, rows, page) {
  const lines = [];
  for (let row = 0, next = 0; row < rows; row++) {
    const bytes = [row];
    while (bytes.length < width - 1) bytes.push(next = (next * 73 + 41 + row) & 255);
    bytes.push(bytes.reduce((sum, value) => (sum + value) & 255, 0));
    lines.push(String.fromCharCode(page + 256) + String.fromCharCode(...bytes.map(value => page + value)) + String.fromCharCode(page + 257));
  }
  return lines.join("\n");
}

/* ---- the window ---- */
const wait = ticks => new Promise(resolve => system.runTimeout(resolve, ticks));
const str = value => new ObservableString(value, { clientWritable: true });
const num = value => new ObservableNumber(value, { clientWritable: true });

export function openEditor(player, campaign, quest) {
  // One window per player, whatever asked for it.
  if (editing.has(player.id)) return log("already editing");
  return edit(player, campaign, quest, newDraft(campaign, quest));
}
async function edit(player, campaign, quest, draft) {
  last.set(player.id, { campaign, quest });
  editing.set(player.id, { state: "form" });
  let next;
  try {
    next = await showForm(player, campaign, quest, draft);
  } catch (error) {
    log(`form: ${error} ${error?.stack ?? ""}`);
    if (player.isValid) player.sendMessage(`§c[BTB] 窗口出错：${error}`);
  }
  if (next && player.isValid) return pickInWorld(player, campaign, quest, draft, next);
  editing.delete(player.id);
}

function newDraft(campaign, quest) {
  const patch = patches.get(keyOf(campaign, quest));
  if (patch) return structuredClonePatch(patch);
  const first = quest.conditions[0], item = quest.rewards.find(entry => entry.type === "item");
  return {
    title: "", condition: { type: TYPES.includes(first.type) ? first.type : "collect", target: first[targetField[first.type]] ?? "minecraft:diamond", count: first.count ?? 1 },
    reward: { target: item?.itemId ?? "minecraft:bread", count: Number(item?.count) || 1 },
  };
}
const structuredClonePatch = patch => JSON.parse(JSON.stringify(patch));

async function showForm(player, campaign, quest, draft) {
  let leave;
  const form = new CustomForm(player, "编辑任务（测试）");
  const preview = new ObservableUIRawMessage(text("…"));
  const status = str(draft.message ?? "§7还没有保存");
  delete draft.message;
  const title = str(draft.title);
  const type = num(TYPES.indexOf(draft.condition.type));
  const count = num(draft.condition.count), countText = str(String(draft.condition.count));
  const rewardCount = num(draft.reward.count);
  const isItem = new ObservableBoolean(draft.condition.type === "collect");
  const isBlock = new ObservableBoolean(draft.condition.type === "break_block");
  const isKill = new ObservableBoolean(draft.condition.type === "kill");
  const refresh = () => {
    const { condition, reward } = draft;
    preview.setData({ rawtext: [
      text("§l"), draft.title ? text(draft.title) : tr(quest.titleKey), text(`§r\n§7目标：§f${TYPE_NAMES[TYPES.indexOf(condition.type)]} `),
      tr(nameKey(condition.type, condition.target)), text(` ×${condition.count}\n§7奖励：§f`), tr(nameKey("collect", reward.target)), text(` ×${reward.count}`),
    ] });
    isItem.setData(condition.type === "collect");
    isBlock.setData(condition.type === "break_block");
    isKill.setData(condition.type === "kill");
  };
  const setTarget = (part, id) => { draft[part].target = id; refresh(); };

  form.label(preview).label(status).divider();

  form.textField("任务名称", title, { description: "可以打中文。上面的预览应该跟着变。" });
  title.subscribe(value => { draft.title = value; refresh(); });

  form.header("目标");
  form.dropdown("类型", type, TYPE_NAMES.map((label, value) => ({ label, value })));
  type.subscribe(value => {
    const kind = TYPES[value];
    if (!kind || kind === draft.condition.type) return;
    draft.condition.type = kind;
    draft.condition.target = { collect: "minecraft:diamond", break_block: "minecraft:stone", kill: "minecraft:zombie" }[kind];
    refresh();
  });
  form.slider("数量（拖动）", count, 1, 64, { step: 1 });
  form.textField("数量（打字）", countText);
  count.subscribe(value => {
    if (value === draft.condition.count) return;
    draft.condition.count = value;
    countText.setData(String(value));
    refresh();
  });
  countText.subscribe(value => {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 9999 || parsed === draft.condition.count) return;
    draft.condition.count = parsed;
    if (parsed <= 64) count.setData(parsed);
    refresh();
  });

  // The bag: every row is made beforehand and only shown when needed.
  const bagOpen = { condition: new ObservableBoolean(false), reward: new ObservableBoolean(false) };
  const bag = part => {
    const container = player.getComponent("minecraft:inventory").container;
    const seen = new Set();
    for (let i = 0; i < container.size; i++) {
      const item = container.getItem(i);
      if (!item || item.typeId.startsWith("tzgq:") || seen.has(item.typeId)) continue;
      seen.add(item.typeId);
      form.button({ rawtext: [text("  "), tr(item.localizationKey), text(` (${item.typeId})`)] }, () => {
        setTarget(part, item.typeId);
        bagOpen[part].setData(false);
      }, { visible: bagOpen[part] });
    }
    if (!seen.size) form.label("§7背包是空的", { visible: bagOpen[part] });
  };
  form.button("从背包里选物品", () => bagOpen.condition.setData(!bagOpen.condition.getData()), { visible: isItem });
  bag("condition");
  form.button("去选：点一下或打一下方块", () => { leave = "break_block"; form.close(); }, { visible: isBlock });
  form.button("去选：点一下或打一下生物", () => { leave = "kill"; form.close(); }, { visible: isKill });

  const query = str("");
  form.textField("搜索物品 ID", query, { description: "例如 iron。下面的结果应该边打字边变。", visible: isItem });
  const all = ItemTypes.getAll().map(entry => entry.id).filter(id => !id.startsWith("tzgq:"));
  const rows = Array.from({ length: 6 }, () => ({ id: undefined, label: new ObservableUIRawMessage(text("")), shown: new ObservableBoolean(false) }));
  for (const row of rows) form.button(row.label, () => { if (row.id) setTarget("condition", row.id); }, { visible: row.shown });
  query.subscribe(value => {
    const wanted = value.trim().toLowerCase();
    const found = wanted ? all.filter(id => id.includes(wanted)).slice(0, rows.length) : [];
    rows.forEach((row, index) => {
      row.id = found[index];
      if (row.id) row.label.setData({ rawtext: [text("  "), tr(nameKey("collect", row.id)), text(` (${row.id})`)] });
      row.shown.setData(!!row.id);
    });
  });

  form.divider().header("奖励");
  form.button("从背包里选奖励", () => bagOpen.reward.setData(!bagOpen.reward.getData()));
  bag("reward");
  form.slider("奖励数量", rewardCount, 1, 64, { step: 1 });
  rewardCount.subscribe(value => { draft.reward.count = value; refresh(); });

  const code = str("");
  form.divider();
  form.button("保存", () => {
    const patch = structuredClonePatch(draft);
    const raw = JSON.stringify(patch);
    world.setDynamicProperty(PREFIX + keyOf(campaign, quest), raw);
    applyPatch(campaign, quest, patch);
    code.setData(raw);
    status.setData(`§a已保存（${raw.length} 字），马上生效`);
    player.sendMessage(`[BTB] 字体测试：\ue100 \ue2ff\ue20f\ue300 \uedff\ued0f\uee00`);
    log(`saved ${keyOf(campaign, quest)} ${raw}`);
  });

  // Phones cannot copy out of a field, so the changes become a picture: one byte per character of a font page of our own.
  form.divider().header("测试：截图代码").label("截图代码改到任务详情里了，先保存，再打开任务看。");
  form.label(`原版：\ue100\ue102  自定义：\ue2ff\ued0f\ue300`);
  form.closeButton();
  refresh();

  // Right after the book or a command closes, the game may still be busy.
  for (let attempt = 0; attempt < 30 && player.isValid; attempt++) {
    const reason = await form.show();
    if (reason !== "UserBusy") { log(`closed: ${reason}, attempts ${attempt + 1}`); break; }
    await wait(5);
  }
  return leave;
}

/* ---- choosing something in the world ---- */
async function pickInWorld(player, campaign, quest, draft, kind) {
  await wait(4);
  // The press that closed the window can still reach the world.
  const session = { state: "pick", kind, from: system.currentTick + 6 };
  editing.set(player.id, session);
  const picked = await new Promise(resolve => {
    session.done = resolve;
    let left = 60;
    session.timer = system.runInterval(() => {
      if (!player.isValid || !left-- || player.isSneaking) return resolve(undefined);
      player.onScreenDisplay.setActionBar(`§e点一下或打一下${kind === "kill" ? "生物" : "方块"}来选，潜行取消（${Math.ceil(left / 2)}）`);
    }, 10);
  });
  system.clearRun(session.timer);
  if (!player.isValid) return void editing.delete(player.id);
  if (picked) draft.condition.target = picked;
  draft.message = picked ? `§a选中了 ${picked}` : "§e没有选";
  player.onScreenDisplay.setActionBar(" ");
  editing.set(player.id, { state: "form" });
  await wait(4);
  return edit(player, campaign, quest, draft);
}
function choose(player, kind, id) {
  const session = editing.get(player?.id);
  if (session?.state !== "pick") return false;
  if (system.currentTick >= session.from && session.kind === kind && id && id !== "minecraft:player" && !id.startsWith("tzgq:")) system.run(() => session.done(id));
  return true;
}
world.beforeEvents.playerInteractWithBlock.subscribe(event => { if (choose(event.player, "break_block", event.block.typeId)) event.cancel = true; });
world.beforeEvents.playerInteractWithEntity.subscribe(event => { if (choose(event.player, "kill", event.target.typeId)) event.cancel = true; });
world.beforeEvents.playerBreakBlock.subscribe(event => { if (choose(event.player, "break_block", event.block.typeId)) event.cancel = true; });
world.afterEvents.entityHitBlock.subscribe(({ damagingEntity, hitBlock }) => { choose(damagingEntity, "break_block", hitBlock.typeId); });
world.afterEvents.entityHitEntity.subscribe(({ damagingEntity, hitEntity }) => { if (hitEntity?.isValid) choose(damagingEntity, "kill", hitEntity.typeId); });
world.afterEvents.playerLeave.subscribe(({ playerId }) => { editing.delete(playerId); });

export function registerEdit(registry) {
  registry.registerCommand({ name: "tzgq:edit", description: "Edit the last quest you edited", permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: false }, origin => {
    const player = [origin.initiator, origin.sourceEntity].find(entity => entity?.typeId === "minecraft:player");
    if (!player) return { status: CustomCommandStatus.Failure };
    system.run(() => {
      const campaign = [...campaigns.values()][0];
      const known = last.get(player.id) ?? { campaign, quest: campaign.quests[0] };
      openEditor(player, known.campaign, known.quest);
    });
    return { status: CustomCommandStatus.Success };
  });
}
