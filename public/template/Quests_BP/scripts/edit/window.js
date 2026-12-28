import { BlockTypes, CommandPermissionLevel, CustomCommandStatus, EntityTypes, ItemTypes, system, world } from "@minecraft/server";
import { CustomForm, ObservableBoolean, ObservableNumber, ObservableString, ObservableUIRawMessage } from "@minecraft/server-ui";
import { campaigns } from "../config/index.js";
import { questTexts, searchNames } from "../generated/edit.js";
import { layouts } from "../generated/layout.js";
import { searchTexts } from "../generated/search.js";
import { ui } from "../ui/session.js";
import { mayEdit, restoreQuest, saveEdit } from "./index.js";
import { MAX_ABOUT, MAX_ENTRIES, byteLength, draftOf, editOf, editVersion, goalEditing, goalFields, originalOf, rewardEditing } from "./store.js";

// The window for changing a quest. Everything is made once and shown or hidden, because a form
// cannot get new parts while it is open. docs/spec/ingame-editor.md section 4
const ROWS = 36;
const FOUND = 20;
const PICK_TICKS = 600;
const SLIDER = 64;
const GOALS = Object.keys(goalFields);
const REWARDS = ["item", "points", "levels"];
const MODES = ["all", "any", "count"];
const KINDS = { itemId: "item", blockId: "block", entityId: "entity" };
const TYPES = { item: ItemTypes, block: BlockTypes, entity: EntityTypes };

/** player ID -> what the player is doing. Nobody holds an open quest book meanwhile. */
const editing = new Map();
const last = new Map();
export const isEditing = playerId => editing.has(playerId);

const say = value => ({ text: value });
const join = (...parts) => ({ rawtext: parts.flat().map(part => typeof part === "string" ? say(part) : part) });
const translated = (key, ...parts) => ({ translate: key, with: { rawtext: parts.map(part => typeof part === "string" ? say(part) : part) } });
const escaped = value => value.replace(/\r?\n/g, "\\n");
const unescaped = value => value.replace(/\\n/g, "\n");
const wait = ticks => new Promise(resolve => system.runTimeout(resolve, ticks));

/* ---- names ---- */
function nameOf(kind, id) {
  if (!id) return say("?");
  try {
    const key = TYPES[kind].get(id)?.localizationKey ?? ItemTypes.get(id)?.localizationKey;
    return key ? { translate: key } : say(id);
  } catch {
    return say(id);
  }
}

function lineOf(campaign, quest, part, entry) {
  const list = originalOf(quest)[part];
  const index = list.findIndex(other => other.id === entry.id);
  const id = layouts[campaign.id]?.[quest.chapterId]?.[quest.pageId]?.details?.[quest.id] ?? quest.id;
  return index < 0 ? undefined : { original: list[index], key: `tzgq.detail.${id}.${part === "conditions" ? "condition" : "reward"}.${index}` };
}

/**
 * A goal or reward in words, the ones of the pack exactly as the book says them.
 * Buttons cannot show colors, so every line also comes without them ("….plain").
 */
function sentence(campaign, quest, part, entry, plain = "") {
  const line = lineOf(campaign, quest, part, entry);
  if (line && JSON.stringify(line.original) === JSON.stringify(entry)) return { translate: line.key + plain };
  if (part === "conditions") {
    if (entry.type === "checkmark") return ui("checkmark");
    const field = goalFields[entry.type];
    if (goalEditing(entry) === "all") return translated(`tzgq.ui.${entry.type}${plain}`, nameOf(KINDS[field], entry[field]), String(entry.count));
    return line ? join({ translate: line.key + plain }, ` → ${entry.count}`) : say(entry.type);
  }
  if (entry.type === "item") return translated("tzgq.ui.item" + plain, nameOf("item", entry.itemId), String(entry.count));
  if (entry.type === "xp") return translated("tzgq.ui." + entry.unit + plain, "", String(entry.amount));
  return line ? { translate: line.key + plain } : say(entry.type);
}

function titleOf(player, campaign, quest) {
  let locale;
  try { locale = player.clientSystemInfo?.locale; } catch { /* Not known yet. */ }
  return questTexts[locale]?.[campaign.id]?.[quest.id] ?? questTexts.en_US?.[campaign.id]?.[quest.id] ?? ["", ""];
}

/* ---- searching ---- */
let registry;
/** Every item, block and entity of this world with the words it is found by. */
function everything(kind) {
  registry ??= {};
  return registry[kind] ??= TYPES[kind].getAll().map(({ id }) => id).filter(id => !id.startsWith("tzgq:") && id !== "minecraft:player")
    .map(id => ({ id, words: (searchNames[kind === "entity" ? "entity" : "item"][id.replace(/^minecraft:/, "")] ?? "").split("\n") }));
}

function searchIds(kind, query) {
  const wanted = query.trim().toLowerCase();
  if (!wanted) return [];
  const plain = wanted.replace(/ /g, "_");
  const rank = ({ id, words }) => {
    const name = id.slice(id.indexOf(":") + 1);
    if (words.includes(wanted) || name === plain) return 0;
    if (words.some(word => word.startsWith(wanted)) || name.startsWith(plain)) return 1;
    return words.some(word => word.includes(wanted)) || id.includes(plain) ? 2 : 3;
  };
  return everything(kind).map(entry => ({ id: entry.id, rank: rank(entry) })).filter(entry => entry.rank < 3)
    .sort((left, right) => left.rank - right.rank || left.id.length - right.id.length || (left.id < right.id ? -1 : 1)).map(entry => entry.id);
}

function bagIds(player, kind) {
  const container = player.getComponent("minecraft:inventory")?.container;
  const ids = new Set();
  for (let slot = 0; slot < (container?.size ?? 0); slot++) {
    const id = container.getItem(slot)?.typeId;
    if (id && !id.startsWith("tzgq:") && (kind === "item" || TYPES[kind].get(id))) ids.add(id);
  }
  return [...ids];
}

/** The quests in front of this one first, then the others that match. */
function depRows(state) {
  const { campaign, quest, draft } = state;
  const wanted = state.query.trim().toLowerCase();
  const names = searchTexts[campaign.id]?.quests ?? {};
  const found = campaign.quests.filter(other => other !== quest && (!wanted || (names[other.id]?.[0] ?? "").includes(wanted) || other.id.includes(wanted)));
  return [...found.filter(other => draft.deps.includes(other.id)), ...found.filter(other => !draft.deps.includes(other.id))];
}

/* ---- what the window shows ---- */
function newState(player, campaign, quest) {
  const state = { player, campaign, quest, view: "main", part: "conditions", at: 0, source: "bag", query: "", rows: [], more: 0, message: undefined };
  reload(state);
  return state;
}

function reload(state) {
  const { player, campaign, quest } = state;
  state.draft = draftOf(quest);
  state.version = editVersion(quest);
  state.saved = JSON.stringify(state.draft);
  state.stale = state.askRestore = false;
  const [title, about] = titleOf(player, campaign, quest);
  state.packTitle = title;
  state.packAbout = escaped(about);
  state.title = state.draft.title ?? title;
  state.about = state.draft.about === undefined ? state.packAbout : escaped(state.draft.about);
  state.depCount = String(state.draft.depCount ?? 1);
  state.cooldown = String(state.draft.repeatable?.cooldownSec ?? 60);
  state.view = "main";
}

const entryOf = state => state.draft[state.part][state.at];
const isGoal = state => state.part === "conditions";
const modeOf = state => {
  const entry = entryOf(state);
  return !entry ? "none" : isGoal(state) ? goalEditing(entry) : rewardEditing(entry);
};
/** "item", "block" or "entity": what the open goal or reward is about. */
const kindOf = state => {
  const entry = entryOf(state);
  return !entry || modeOf(state) !== "all" ? undefined : isGoal(state) ? KINDS[goalFields[entry.type]] : entry.type === "item" ? "item" : undefined;
};
const targetField = state => isGoal(state) ? goalFields[entryOf(state).type] : "itemId";
const amountField = state => entryOf(state)?.type === "xp" ? "amount" : "count";
const hasCount = state => {
  const entry = entryOf(state);
  return !!entry && modeOf(state) !== "none" && entry.type !== "checkmark";
};
const numberOf = value => /^[0-9]{1,15}$/.test(value.trim()) ? Number(value) : 0;
const limitOf = (state, part) => Math.max(MAX_ENTRIES, originalOf(state.quest)[part].length);

function openEntry(state, part, at) {
  Object.assign(state, { view: "entry", part, at });
  state.count = String(entryOf(state)[amountField(state)] ?? 1);
}

function setCount(state, value) {
  state.count = value;
  // An item reward may be a range such as 2-5.
  const range = !isGoal(state) && entryOf(state).type === "item" && /^\s*([0-9]+)\s*-\s*([0-9]+)\s*$/.exec(value);
  entryOf(state)[amountField(state)] = range ? `${Number(range[1])}-${Number(range[2])}` : numberOf(value);
}

function setGoalType(state, type) {
  const entry = entryOf(state), before = KINDS[goalFields[entry.type]], field = goalFields[type];
  const target = entry[goalFields[entry.type]];
  state.draft.conditions[state.at] = { id: entry.id, type,
    ...(field ? { ...(before === KINDS[field] && target ? { [field]: target } : {}), count: entry.count ?? 1 } : {}) };
  state.count = String(entry.count ?? 1);
}

function setRewardType(state, type) {
  const entry = entryOf(state), amount = entry.count ?? entry.amount;
  const count = typeof amount === "number" ? amount : 1;
  state.draft.rewards[state.at] = type === "item" ? { id: entry.id, type, count } : { id: entry.id, type: "xp", unit: type, amount: count };
  state.count = String(count);
}

function problemText(state, { code, index }) {
  const text = ui("edit_problem_" + code);
  if (index === undefined) return text;
  return join(ui(code.startsWith("goal") ? "edit_goal_n" : "edit_reward_n", String(index + 1)), " ", text);
}

function save(state) {
  const problems = saveEdit(state.player, state.campaign, state.quest, state.draft, state.version);
  state.stale = problems.some(problem => problem.code === "stale");
  if (problems.length) {
    state.message = join(problems.slice(0, 4).flatMap((problem, index) => [index ? "\n§c" : "§c", problemText(state, problem)]));
    return;
  }
  reload(state);
  state.message = join("§a", ui("edit_saved"));
}

const dirty = state => JSON.stringify(state.draft) !== state.saved;

function preview(state) {
  const { campaign, quest, draft } = state;
  const parts = ["§l", state.title.trim() ? say(state.title) : say("§c?"), "§r"];
  for (const part of ["conditions", "rewards"]) for (const entry of draft[part]) parts.push(part === "conditions" ? "\n§r- " : "\n§r+ ", sentence(campaign, quest, part, entry));
  return join(parts);
}

function statusText(state) {
  if (state.message) return state.message;
  return join(dirty(state) ? "§e" : "§7", ui(dirty(state) ? "edit_unsaved" : editOf(state.quest) ? "edit_changed" : "edit_original"));
}

function rowsOf(state) {
  let rows = [];
  if (state.view === "deps") rows = depRows(state);
  else if (state.view === "pick") rows = state.source === "bag" ? bagIds(state.player, kindOf(state)) : searchIds(kindOf(state), state.query);
  const most = state.view === "pick" && state.source === "bag" ? ROWS : FOUND;
  state.more = Math.max(0, rows.length - most);
  state.rows = rows.slice(0, most);
}

function rowText(state, row) {
  if (row === undefined) return say(" ");
  if (state.view === "deps") return join(state.draft.deps.includes(row.id) ? "[X] " : "[  ] ", titleMessage(row));
  return join(nameOf(kindOf(state), row), ` (${row.replace(/^minecraft:/, "")})`);
}
const titleMessage = quest => editOf(quest)?.title ? say(editOf(quest).title) : { translate: quest.titleKey };

function chooseRow(state, row) {
  if (row === undefined) return;
  const { draft } = state;
  if (state.view === "deps") {
    draft.deps = draft.deps.includes(row.id) ? draft.deps.filter(id => id !== row.id) : [...draft.deps, row.id];
  } else {
    entryOf(state)[targetField(state)] = row;
    state.view = "entry";
  }
}

/** Builds the form for the state as it is and shows it. Returns "block" or "entity" to pick one in the world. */
async function showForm(state) {
  const { player, quest } = state;
  const watchers = [];
  let leave, changing = false;
  const form = new CustomForm(player, ui("edit_title"));
  const refresh = () => {
    // Setting a value can call its own listener.
    if (changing) return;
    changing = true;
    try {
      rowsOf(state);
      for (const watch of watchers) watch();
    } finally {
      changing = false;
    }
  };
  const act = job => () => {
    if (leave) return;
    try {
      state.message = undefined;
      if (job !== askRestore) state.askRestore = false;
      job();
    } catch (error) {
      console.warn(`[TZGQ] Edit window: ${error} ${error?.stack ?? ""}`);
      state.message = join("§c", ui("error"));
    }
    refresh();
  };
  const when = test => {
    const value = new ObservableBoolean(!!test());
    watchers.push(() => { if (value.getData() !== !!test()) value.setData(!!test()); });
    return value;
  };
  const words = make => {
    let shown = make(), known = JSON.stringify(shown);
    const value = new ObservableUIRawMessage(shown);
    watchers.push(() => {
      shown = make();
      const next = JSON.stringify(shown);
      if (next !== known) value.setData(shown);
      known = next;
    });
    return value;
  };
  const bound = (Type, get, set) => {
    const value = new Type(get(), { clientWritable: true });
    value.subscribe(next => {
      if (changing || next === get()) return;
      act(() => set(next))();
    });
    watchers.push(() => { if (value.getData() !== get()) value.setData(get()); });
    return value;
  };
  const view = (name, test = () => true) => when(() => state.view === name && test());
  const go = name => act(() => Object.assign(state, { view: name, query: "" }));
  const choices = names => names.map((name, value) => ({ label: ui(name), value }));

  /* main */
  const main = view("main");
  form.label(words(() => preview(state)), { visible: main });
  form.label(words(() => statusText(state)), { visible: when(() => state.view === "main" || !!state.message) });
  form.divider({ visible: main });
  form.textField(ui("edit_name"), bound(ObservableString, () => state.title, value => {
    state.title = value;
    if (value === state.packTitle) delete state.draft.title;
    else state.draft.title = value;
  }), { visible: main });
  form.textField(ui("edit_about"), bound(ObservableString, () => state.about, value => {
    state.about = value;
    if (value === state.packAbout) delete state.draft.about;
    else state.draft.about = unescaped(value);
  }), { visible: main, description: words(() => {
    const used = state.draft.about === undefined ? 0 : Math.round(byteLength(state.draft.about) / MAX_ABOUT * 100);
    return used > 50 ? ui("edit_about_used", String(used), "\\n") : ui("edit_about_hint", "\\n");
  }) });
  for (const part of ["conditions", "rewards"]) {
    const goals = part === "conditions";
    form.header(ui(goals ? "detail_goals" : "detail_rewards"), { visible: main });
    for (let index = 0; index < limitOf(state, part); index++) {
      form.button(words(() => state.draft[part][index] ? join(`${index + 1}. `, sentence(state.campaign, quest, part, state.draft[part][index], ".plain")) : say(" ")),
        act(() => { if (state.draft[part][index]) openEntry(state, part, index); }), { visible: view("main", () => index < state.draft[part].length) });
    }
    form.button(ui(goals ? "edit_add_goal" : "edit_add_reward"), act(() => {
      state.draft[part].push(goals ? { type: "collect", count: 1 } : { type: "item", count: 1 });
      openEntry(state, part, state.draft[part].length - 1);
    }), { visible: view("main", () => state.draft[part].length < limitOf(state, part)) });
  }
  form.header(ui("edit_other"), { visible: main });
  form.button(words(() => ui("edit_deps", String(state.draft.deps.length))), go("deps"), { visible: main });
  form.button(ui("edit_options"), go("options"), { visible: main });
  form.divider({ visible: main });
  form.button(ui("edit_save"), act(() => save(state)), { visible: view("main", () => !state.stale) });
  form.button(ui("edit_reload"), act(() => reload(state)), { visible: view("main", () => state.stale) });
  form.button(ui("edit_overwrite"), act(() => {
    state.version = editVersion(quest);
    save(state);
  }), { visible: view("main", () => state.stale) });
  form.label(ui("edit_save_hint"), { visible: main });
  const askRestore = () => {
    if (!state.askRestore) return void (state.askRestore = true);
    const problems = restoreQuest(player, state.campaign, quest);
    if (problems.length) return void (state.message = join("§c", problemText(state, problems[0])));
    reload(state);
    state.message = join("§a", ui("edit_restored"));
  };
  form.button(words(() => ui(state.askRestore ? "edit_restore_sure" : "edit_restore")), act(askRestore), { visible: view("main", () => editOf(quest)) });

  /* one goal or reward */
  const entry = test => view("entry", test);
  const back = go("main");
  form.button(ui("back"), back, { visible: when(() => ["entry", "deps", "options"].includes(state.view)) });
  form.label(words(() => entryOf(state) ? sentence(state.campaign, quest, state.part, entryOf(state)) : say(" ")), { visible: entry() });
  form.label(ui("edit_on_web"), { visible: entry(() => modeOf(state) === "none") });
  form.label(ui("edit_count_only"), { visible: entry(() => modeOf(state) === "count") });
  form.dropdown(ui("edit_type"), bound(ObservableNumber, () => Math.max(0, isGoal(state) ? GOALS.indexOf(entryOf(state)?.type) : 0),
    value => { if (isGoal(state) && GOALS[value]) setGoalType(state, GOALS[value]); }), choices(GOALS.map(type => "edit_type_" + type)),
  { visible: entry(() => isGoal(state) && modeOf(state) === "all") });
  form.dropdown(ui("edit_type"), bound(ObservableNumber, () => {
    const reward = !isGoal(state) && entryOf(state);
    return reward ? Math.max(0, REWARDS.indexOf(reward.unit ?? reward.type)) : 0;
  }, value => { if (!isGoal(state) && REWARDS[value]) setRewardType(state, REWARDS[value]); }), choices(REWARDS.map(type => "edit_type_" + type)),
  { visible: entry(() => !isGoal(state) && modeOf(state) === "all") });
  const pick = source => act(() => Object.assign(state, { view: "pick", source, query: "" }));
  form.button(ui("edit_from_bag"), pick("bag"), { visible: entry(() => ["item", "block"].includes(kindOf(state))) });
  for (const kind of ["block", "entity"]) {
    form.button(ui("edit_point_" + kind), () => {
      if (leave) return;
      leave = kind;
      form.close();
    }, { visible: entry(() => kindOf(state) === kind) });
  }
  form.button(ui("edit_by_name"), pick("name"), { visible: entry(() => !!kindOf(state)) });
  const counted = entry(() => hasCount(state));
  form.textField(ui("edit_count"), bound(ObservableString, () => state.count ?? "1", value => setCount(state, value)), { visible: counted });
  form.slider(ui("edit_count_slide"), bound(ObservableNumber, () => Math.min(SLIDER, Math.max(1, numberOf(state.count ?? "1"))), value => setCount(state, String(value))),
    1, SLIDER, { step: 1, visible: counted });
  form.toggle(ui("edit_consume"), bound(ObservableBoolean, () => entryOf(state)?.consume === true, value => {
    if (value) entryOf(state).consume = true;
    else delete entryOf(state).consume;
  }), { visible: entry(() => isGoal(state) && entryOf(state)?.type === "collect" && modeOf(state) === "all"), description: ui("edit_consume_hint") });
  form.divider({ visible: entry() });
  form.button(words(() => ui(isGoal(state) ? "edit_remove_goal" : "edit_remove_reward")), act(() => {
    state.draft[state.part].splice(state.at, 1);
    state.view = "main";
  }), { visible: entry() });

  /* quests before this one */
  form.dropdown(ui("edit_dep_mode"), bound(ObservableNumber, () => Math.max(0, MODES.indexOf(state.draft.depMode)), value => {
    state.draft.depMode = MODES[value] ?? "all";
    if (state.draft.depMode === "count") state.draft.depCount = numberOf(state.depCount);
    else delete state.draft.depCount;
  }), choices(MODES.map(mode => "edit_dep_" + mode)), { visible: view("deps") });
  form.textField(ui("edit_dep_count"), bound(ObservableString, () => state.depCount, value => {
    state.depCount = value;
    state.draft.depCount = numberOf(value);
  }), { visible: view("deps", () => state.draft.depMode === "count") });

  /* settings */
  form.toggle(ui("edit_optional"), bound(ObservableBoolean, () => state.draft.optional, value => { state.draft.optional = value; }),
    { visible: view("options"), description: ui("edit_optional_hint") });
  form.toggle(ui("edit_auto"), bound(ObservableBoolean, () => state.draft.autoClaim, value => { state.draft.autoClaim = value; }), { visible: view("options") });
  form.toggle(ui("edit_repeat"), bound(ObservableBoolean, () => !!state.draft.repeatable, value => {
    state.draft.repeatable = value ? { cooldownSec: numberOf(state.cooldown) } : null;
  }), { visible: view("options") });
  form.textField(ui("edit_cooldown"), bound(ObservableString, () => state.cooldown, value => {
    state.cooldown = value;
    state.draft.repeatable = { cooldownSec: numberOf(value) };
  }), { visible: view("options", () => !!state.draft.repeatable) });

  /* lists */
  form.button(ui("back"), go("entry"), { visible: view("pick") });
  form.textField(ui("edit_search"), bound(ObservableString, () => state.query, value => { state.query = value; }),
    { visible: when(() => state.view === "deps" || state.view === "pick" && state.source === "name") });
  form.label(words(() => ui(state.view === "pick" && state.source === "bag" ? "edit_bag_empty" : state.query.trim() || state.view === "deps" ? "search_none" : "edit_type_to_search")),
    { visible: when(() => ["deps", "pick"].includes(state.view) && !state.rows.length) });
  for (let index = 0; index < ROWS; index++) {
    form.button(words(() => rowText(state, state.rows[index])), act(() => chooseRow(state, state.rows[index])), { visible: when(() => index < state.rows.length) });
  }
  form.label(words(() => ui("edit_more", String(state.more))), { visible: when(() => state.more > 0) });
  form.closeButton();
  refresh();

  // Right after the book or a command closes, the game can still be busy.
  for (let attempt = 0; attempt < 30 && player.isValid; attempt++) {
    if (await form.show() !== "UserBusy") break;
    await wait(5);
  }
  return leave;
}

/* ---- pointing at something in the world ---- */
async function pointAt(player, kind) {
  await wait(4);
  // The press that closed the window can still reach the world.
  const session = { pick: kind, from: system.currentTick + 6, until: system.currentTick + PICK_TICKS };
  editing.set(player.id, session);
  let timer;
  const picked = await new Promise(resolve => {
    session.done = resolve;
    const look = () => {
      if (!player.isValid || player.isSneaking || system.currentTick >= session.until) return resolve(undefined);
      player.onScreenDisplay.setActionBar(ui("edit_pointing_" + kind, String(Math.ceil((session.until - system.currentTick) / 20))));
    };
    timer = system.runInterval(look, 10);
  });
  system.clearRun(timer);
  if (player.isValid) player.onScreenDisplay.setActionBar(" ");
  return picked;
}

/** True while the player is choosing, so the press does nothing else. */
function point(player, kind, id) {
  const session = editing.get(player?.id);
  if (!session?.pick) return false;
  if (system.currentTick >= session.from && session.pick === kind && id && id !== "minecraft:player" && !id.startsWith("tzgq:")) system.run(() => session.done(id));
  return true;
}

/** Opens the window. One per player, whatever asks for it. */
export async function openEditor(player, campaign, quest) {
  if (editing.has(player.id) || !mayEdit(player)) return;
  editing.set(player.id, {});
  last.set(player.id, { campaign, quest });
  try {
    const state = newState(player, campaign, quest);
    while (player.isValid) {
      const kind = await showForm(state);
      if (!kind || !player.isValid) return;
      const id = await pointAt(player, kind);
      editing.set(player.id, {});
      if (id) entryOf(state)[targetField(state)] = id;
      state.message = id ? undefined : join("§e", ui("edit_nothing_picked"));
      await wait(4);
    }
  } catch (error) {
    console.warn(`[TZGQ] Edit window: ${error} ${error?.stack ?? ""}`);
    if (player.isValid) player.sendMessage(ui("error"));
  } finally {
    editing.delete(player.id);
  }
}

export function registerEditCommand(commands) {
  commands.registerCommand({
    name: "tzgq:edit", description: "Edit the quest you edited last", permissionLevel: CommandPermissionLevel.GameDirectors, cheatsRequired: false,
  }, origin => {
    const player = [origin.initiator, origin.sourceEntity].find(entity => entity?.typeId === "minecraft:player");
    if (!player) return { status: CustomCommandStatus.Failure };
    system.run(() => {
      const known = last.get(player.id);
      if (known) openEditor(player, known.campaign, known.quest);
      else if (player.isValid) player.sendMessage(ui("edit_choose_first"));
    });
    return { status: CustomCommandStatus.Success };
  });
}

const cancelled = (kind, read) => event => { if (point(event.player, kind, read(event))) event.cancel = true; };
world.beforeEvents.playerInteractWithBlock.subscribe(cancelled("block", event => event.block.typeId));
world.beforeEvents.playerInteractWithEntity.subscribe(cancelled("entity", event => event.target.typeId));
world.beforeEvents.playerBreakBlock.subscribe(cancelled("block", event => event.block.typeId));
world.beforeEvents.entityHurt.subscribe(event => {
  const { damagingEntity } = event.damageSource;
  if (damagingEntity?.typeId === "minecraft:player" && point(damagingEntity, "entity", event.hurtEntity.typeId)) event.cancel = true;
});
world.afterEvents.entityHitBlock.subscribe(({ damagingEntity, hitBlock }) => { point(damagingEntity, "block", hitBlock.typeId); });
world.afterEvents.playerLeave.subscribe(({ playerId }) => {
  editing.delete(playerId);
  last.delete(playerId);
});
