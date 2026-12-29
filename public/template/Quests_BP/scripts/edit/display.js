import { entryIcons, icons, lines, recipeQuests } from "../generated/edit.js";
import { layouts } from "../generated/layout.js";
import { formatCooldown } from "../ui/chestDetail.js";
import { byteLength, editOf, goalEditing, goalFields, originalOf } from "./store.js";
import { KINDS, lineOf, nameKey, unchanged } from "./text.js";

// Writes a changed quest into the slots of the book. docs/spec/ingame-editor.md section 5
// The places and widths are those of src/export/detailUi.ts (EDITED_SLOT) and editedUi.ts (EDITED_FIELDS).
const TITLE = 69, ABOUT = 70, ABOUT_LINES = 5, REPEAT = 75;
const PART = {
  conditions: { status: 5, press: 17, picture: 76, name: 88, tag: "condition" },
  rewards: { status: 11, press: 23, picture: 100, name: 112, tag: "reward" },
};
const FIELDS = [96, 20, 10, 8];
const SLOT_BYTES = 255;
const COUNTED = ["collect", "kill", "tame", "breed", "break_block", "place_block", "nearby_block", "interact_entity", "use_item", "enchanted_item", "scoreboard"];
const NO_ICON = { conditions: "textures/tzgq/detail_check_incomplete", rewards: "textures/tzgq/start_badge_claimable" };
const spot = (base, index) => index < 6 ? base + index : 39 + [5, 11, 17, 23, 31].indexOf(base) * 6 + index - 6;

/** A longer name makes the game drop the whole slot. */
export function fit(value, limit = SLOT_BYTES) {
  let size = 0, out = "";
  for (const char of value) {
    size += byteLength(char);
    if (size > limit) break;
    out += char;
  }
  return out;
}

const localeOf = player => {
  try { return player.clientSystemInfo?.locale; } catch { return undefined; }
};
/** In a slot the game puts the player's own language in place of %key%. The reset keeps the next letter out of the key. */
const keyed = key => `%${key}\u00a7r`;
const name = (kind, id) => { const key = nameKey(kind, id); return key ? keyed(key) : `${id}\u00a7r`; };

function words(player, key, ...values) {
  const text = lines[localeOf(player)]?.[key] ?? lines.en_US[key];
  return text.replace(/%(\d)/g, (_all, index) => values[Number(index) - 1] ?? "");
}

function sentenceText(view, part, entry) {
  const { player, campaign, detail: { quest } } = view;
  const line = lineOf(campaign, quest, part, entry);
  let text;
  if (unchanged(line, entry)) text = keyed(line.key);
  else if (part === "conditions") {
    const field = goalFields[entry.type];
    text = entry.type === "checkmark" ? words(player, "checkmark")
      : goalEditing(entry) === "all" ? words(player, entry.type, name(KINDS[field], entry[field]), String(entry.count))
        : line ? `${keyed(line.key)} \u2192 ${entry.count}` : entry.type;
  } else {
    text = entry.type === "item" ? words(player, "item", name("item", entry.itemId), String(entry.count))
      : entry.type === "xp" ? words(player, entry.unit, "", String(entry.amount)) : line ? keyed(line.key) : entry.type;
  }
  return fit("\u00a7r" + (view.journal ? text.replace(/\u00a7[^r]/g, "") : text));
}

function iconOf(view, part, entry) {
  const { campaign, detail: { quest } } = view;
  const line = lineOf(campaign, quest, part, entry);
  const field = part === "conditions" ? goalFields[entry.type] : "itemId";
  // A new count leaves the picture as it is.
  const kept = line && line.original.type === entry.type && line.original[field] === entry[field];
  const id = entry[field]?.replace(/^minecraft:/, "");
  const path = kept ? entryIcons[campaign.id + "/" + quest.id]?.[part === "conditions" ? 0 : 1][line.index]
    : entry.type === "xp" ? icons.item.experience_bottle : id && (field === "entityId" ? icons.entity[id] : icons.item[id]);
  return path && path.length <= FIELDS[0] ? path : NO_ICON[part];
}

function countText(entry) {
  if (entry.type === "item") return String(entry.count ?? 1);
  if (entry.type === "xp") return entry.unit === "levels" ? `Lv${entry.amount}` : String(entry.amount);
  return entry.type === "scoreboard" ? String(entry.amount) : entry.type === "random" ? "?" : "";
}

function fields(...values) {
  return values.map((value, index) => value.slice(0, FIELDS[index]).padEnd(FIELDS[index], "$")).join("");
}

/* ---- the description ---- */
const letter = char => /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/.test(char) ? 9 : /[iIl.,'!|:; ]/.test(char) ? 4 : 6;

/** Breaks a text into lines, so its pieces can be cut where nobody sees it. */
export function wrapLines(text, width) {
  const out = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "", used = 0;
    // Words stay whole; signs of East Asian scripts may break anywhere.
    for (const word of paragraph.match(/\u00a7.|[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]|[^\s\u00a7\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]+|\s+/g) ?? []) {
      const size = word[0] === "\u00a7" ? 0 : [...word].reduce((sum, char) => sum + letter(char), 0);
      // Closing signs may stand over the edge, so none begins a line.
      if (used && used + size > width && !/^[\s\uff0c\u3002\uff01\uff1f\u3001\uff1b\uff1a\uff09\u300d\u300f\u300b.,!?;:)]/.test(word)) {
        out.push(line.trimEnd());
        line = "";
        used = 0;
      }
      line += word;
      used += size;
    }
    out.push(line.trimEnd());
  }
  return out;
}

function pieces(text, width) {
  const out = [];
  let style = "", piece = "";
  for (const line of wrapLines(text, width)) {
    const next = piece ? `${piece}\n${line}` : line || " ";
    if (byteLength(style + next) + 3 > SLOT_BYTES && piece) {
      out.push(style + piece);
      style = (style + piece).split("\u00a7r").at(-1).match(/\u00a7./g)?.join("") ?? "";
      piece = line || " ";
    } else piece = next;
  }
  out.push(style + piece);
  return out.map(value => fit("\u00a7r" + value));
}

/** After detailSlots: adds what an administrator changed, and the tags that hide the exported parts. */
export function decorateDetail(view) {
  const { detail, campaign, player, journal } = view;
  const { quest, slots } = detail;
  const patch = editOf(quest), state = slots[4];
  if (!patch || !state) return;
  const has = field => Object.hasOwn(patch, field);
  const put = (slot, text) => { slots[slot] = { text }; };
  const tags = [];
  // The dialogs of choices and lotteries were made for the place the reward had in the pack.
  state.text = state.text.replace(/\|(choice|lottery):(\d+)\|/, (all, kind, index) => {
    const line = lineOf(campaign, quest, "rewards", quest.rewards[index]);
    return line ? `|${kind}:${line.index}|` : all;
  });

  if (has("title") || has("optional") || has("repeatable")) {
    const { optional, repeatable } = quest;
    tags.push("heads", optional || repeatable ? "heads_narrow" : "heads_wide");
    if (repeatable) tags.push("tag_repeat");
    if (optional) tags.push(repeatable ? "tag_optional_left" : "tag_optional");
    put(TITLE, fit("\u00a7r" + (patch.title ?? keyed(quest.titleKey))));
    if (repeatable && !journal) put(REPEAT, `\u00a7r${keyed("tzgq.ui.edit_wait")} ${formatCooldown(repeatable.cooldownSec * 1000)}`);
    if (!originalOf(quest).repeatable && state.text.includes("|cooldown|")) tags.push("new_wait");
  }

  const entries = has("conditions") || has("rewards"), about = has("about");
  if (about || journal && entries) {
    const beside = recipeQuests.includes(campaign.id + "/" + quest.id), side = !beside && layouts[campaign.id][quest.chapterId][quest.pageId].sections?.[quest.id];
    tags.push(journal ? "body" : beside ? "about_recipe" : side ? "about_side" : "about");
    const text = about ? pieces(patch.about, journal ? 146 : beside || side ? 146 : 312) : [keyed(quest.descriptionKey)];
    for (let i = 0; i < ABOUT_LINES; i++) put(ABOUT + i, text[i] ?? "|blank|");
  }

  if (entries || journal && about) {
    if (!journal) tags.push("entries");
    for (const [part, at] of Object.entries(PART)) {
      if (quest[part].length <= 6) tags.push("one_" + at.tag);
      quest[part].slice(0, 12).forEach((entry, index) => {
        const status = slots[spot(at.status, index)], press = slots[spot(at.press, index)];
        let icon = iconOf(view, part, entry);
        if (entry.type === "checkmark" && !journal) {
          // The box itself shows the state.
          const box = status?.text === "|ready|" ? "detail_check_ready" : status?.text === "|done|" ? "start_badge_complete" : undefined;
          if (box) {
            icon = "textures/tzgq/" + box;
            status.text = "|shown|";
          }
        }
        const goal = part === "conditions";
        const hint = goal ? "submit" : entry.type === "choice" ? "choose" : entry.type === "random" && entry.animation !== false ? "lottery" : "claim";
        const flags = "|e|" + (goal && COUNTED.includes(entry.type) ? "|count|" : "") + (entry.when?.time ? `|${entry.when.time}|` : "");
        put(at.picture + index, fields(icon, flags, `|${hint}|`, goal ? COUNTED.includes(entry.type) ? String(entry.count ?? entry.min ?? "") : "" : countText(entry)));
        put(at.name + index, sentenceText(view, part, entry));
        // The journal has a short button with a word of its own for each kind.
        if (journal && goal && press?.action) press.text += entry.type === "checkmark" ? "|verify|" : "|submit|";
      });
    }
    if (journal) put(REPEAT, `\u00a7r${quest.rewards.length}`);
  }
  state.text += tags.map(tag => `|${tag}|`).join("");
}

/** The name of a quest in a list whose rows were made for the exported one. */
export const TITLE_AT = 32;
const shownTitle = quest => quest.edited?.title ? quest.titleKey : "%" + quest.titleKey;
export const titledRow = (text, quest) => fit(`${text}|t|`.padEnd(TITLE_AT, "_") + shownTitle(quest));
export const PIN_TITLE_AT = 48;
export const titledPin = (quest, progress) => fit(`|pin:${quest.id}||t|`.padEnd(PIN_TITLE_AT, "_") + shownTitle(quest), SLOT_BYTES - 16) + `  ${progress}`;
