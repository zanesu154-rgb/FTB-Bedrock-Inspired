import { encodePNG } from "../export/png";
import type { StationPart, StationSlot, StationTank } from "../schema/quest";
import { contentBox, STATION_INPUT_LIMIT, STATION_OUTPUT_LIMIT, STATION_PART_LIMIT, STATION_SIZE, STATION_TANK_LIMIT, stationArt, trimStation, type Box } from "../schema/station";
import { renderNineSlice, type TextureMetadata } from "./nineSlice";
import type { Pixels } from "./textureAsset";
import { fields } from "./textureAtlas";

/** Reads machine pages from an addon's own screens (docs/spec/custom-stations.md). */

type Json = Record<string, unknown>;
type Definition = { base: string; body: Json; namespace: string; file: string };
export type ImportedPart = Exclude<StationPart, { kind: "image" }> | { kind: "image"; art: string; x: number; y: number; width: number; height: number; front?: true };
export type ImportedStation = {
  id: string;
  names: { zh_CN?: string; en_US?: string };
  icon?: string;
  size: [number, number];
  /** `hint` names art here, like the parts do. */
  parts: ImportedPart[]; inputs: StationSlot[]; outputs: StationSlot[]; tanks?: StationTank[];
  /** Slots whose use the file does not tell. They count as materials. */
  unsure?: number;
  /** Slots beyond what a station can have. */
  left?: number;
};
/** What a pack offers for custom stations: its machine pages, the art they need, and its other interface pictures. */
export type PackUi = { stations: ImportedStation[]; art: Record<string, string>; pictures: Record<string, string> };

const PICTURE_BYTES = 256 * 1024;
const PICTURES_BYTES = 6 * 1024 * 1024;
/** Interface pictures, and bars or arrows that a pack keeps among its items. */
export const offeredPicture = (path: string) => /^textures\/ui\//i.test(path) || /^textures\/.*(?:progress|energy|_bar)[^/]*(?:\/|\d+$)/i.test(path);

/** The pack's own pictures as PNG, smallest first so that a few large ones cannot push out the rest. */
export async function readPictures(paths: readonly string[], read: (path: string) => Promise<{ pixels: Pixels; png?: Uint8Array } | undefined>) {
  const all = (await Promise.all(paths.filter(offeredPicture).map(async path => {
    const found = await read(path);
    if (!found) return [];
    const { pixels, png } = found;
    if (pixels.width > 1024 || pixels.height > 1024) return [];
    return [{ path, png: png ?? encodePNG(pixels.rgba, pixels.width, pixels.height) }];
  }))).flat().sort((a, b) => a.png.length - b.png.length);
  let left = PICTURES_BYTES;
  return Object.fromEntries(all.filter(({ png }) => png.length <= PICTURE_BYTES && (left -= png.length) >= 0).map(({ path, png }) => [path, pngText(png)] as const)
    .sort(([a], [b]) => a < b ? -1 : 1));
}

export const mergeUi = (list: PackUi[]): PackUi => ({ stations: list.flatMap(ui => ui.stations), art: Object.assign({}, ...list.map(ui => ui.art)), pictures: Object.assign({}, ...list.map(ui => ui.pictures)) });

export type UiSource = {
  /** Every interface file with its path. */
  files: { path: string; data: unknown }[];
  texture: (path: string) => Promise<{ pixels: Pixels; slice?: unknown } | undefined>;
  /** Paths of the pack's pictures without an extension. */
  textures: readonly string[];
  /** Language keys and texts. */
  text: { zh_CN: Record<string, string>; en_US: Record<string, string> };
  /** Items and blocks of the pack. */
  ids: ReadonlySet<string>;
  /** Keeps the art of several packs apart. */
  prefix?: string;
};

const refParts = (name: string) => { const at = name.indexOf("@"); return at < 0 ? [name, ""] : [name.slice(0, at), name.slice(at + 1)]; };
const DEPTH = 24;

function definitions(files: UiSource["files"]) {
  const all = new Map<string, Definition>();
  for (const { path, data } of files) {
    const root = fields(data);
    if (typeof root.namespace !== "string") continue;
    for (const [key, value] of Object.entries(root)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const [name, base] = refParts(key);
      all.set(`${root.namespace}.${name}`, { base, body: value as Json, namespace: root.namespace, file: path });
    }
  }
  return all;
}

type Resolved = { props: Json; /** Where the children were written, for names without a namespace. */ home: string; chain: string[]; external?: string };

/** The game's own controls are not in the pack; `external` is the first of them in the chain. */
function resolve(all: Map<string, Definition>, base: string, own: Json, namespace: string, depth = 0): Resolved {
  if (!base) return { props: own, home: namespace, chain: [] };
  const id = base.includes(".") ? base : `${namespace}.${base}`;
  const found = all.get(id);
  if (!found || depth > DEPTH) return { props: own, home: namespace, chain: [id], external: id };
  const parent = resolve(all, found.base, found.body, found.namespace, depth + 1);
  return { props: { ...parent.props, ...own }, home: "controls" in own ? namespace : parent.home, chain: [id, ...parent.chain], external: parent.external };
}

type Vars = Record<string, unknown>;
function value(raw: unknown, vars: Vars, depth = 0): unknown {
  if (depth > 8) return undefined;
  if (Array.isArray(raw)) return raw.map(entry => value(entry, vars, depth + 1));
  if (typeof raw !== "string" || !raw.includes("$")) return raw;
  if (/^\$[\w|]+$/.test(raw)) return raw in vars && vars[raw] !== raw ? value(vars[raw], vars, depth + 1) : undefined;
  const not = /^\(not (\$\w+)\)$/.exec(raw);
  if (not) return !truthy(value(not[1], vars, depth + 1));
  return raw;
}
const truthy = (entry: unknown) => entry === true || entry === "true";

/** "100%", "50% - 4px" and plain numbers. Sizes that follow the content count as the parent's. */
function length(raw: unknown, parent: number): number {
  if (typeof raw === "number") return raw;
  if (typeof raw !== "string") return parent;
  let total = 0, found = false;
  for (const [, sign, digits, unit] of raw.replace(/\s/g, "").matchAll(/([+-]?)(\d+(?:\.\d+)?)(%[a-z]*|px)?/g)) {
    found = true;
    total += (sign === "-" ? -1 : 1) * Number(digits) * (unit?.startsWith("%") ? parent / 100 : 1);
  }
  return found ? total : parent;
}
const anchors: Record<string, readonly [number, number]> = {
  top_left: [0, 0], top_middle: [.5, 0], top_right: [1, 0], left_middle: [0, .5], center: [.5, .5], right_middle: [1, .5],
  bottom_left: [0, 1], bottom_middle: [.5, 1], bottom_right: [1, 1],
};
const anchor = (name: unknown) => anchors[String(name)] ?? anchors.center;

const SLOT = /(?:^|\.)(?:container_item|container_slot_button_prototype|chest_grid_item|(?:\w+_)?(?:input|output|result|fuel|ingredient)_(?:item|slot)|grid_item\w*)$/;
const DISPLAY = /(?:^|\.)(?:item_renderer|inventory_item_renderer)$/;
type Role = "input" | "output";
type Slot = { box: Box; role?: Role; layer: number };
type Display = { box: Box; path: string; layer: number };
type Picture = { box: Box; texture: string; layer: number; alpha: number; /** One frame of a strip, in pixels. */ frame?: { at: [number, number]; size: [number, number] } };
type Found = { slots: Slot[]; displays: Display[]; pictures: Picture[] };

/** The innermost name that tells what a slot is for. */
function roleOf(path: readonly string[]): Role | undefined {
  for (const name of [...path].reverse()) {
    if (/output|result|product|(?:^|[_.])out(?:_|$)/i.test(name)) return "output";
    if (/input|ingredient|fuel|catalyst|material|reagent|(?:^|[_.])in(?:_|$)/i.test(name)) return "input";
  }
}

type Place = { box: Box; layer: number; vars: Vars; path: string[]; namespace: string };

function walk(all: Map<string, Definition>, key: string, own: Json, place: Place, found: Found, depth = 0) {
  if (depth > DEPTH) return;
  const [rawName, rawBase] = refParts(key);
  const base = String(value(rawBase, place.vars) ?? "");
  const { props, home, chain, external } = resolve(all, base, own, place.namespace);
  const vars: Vars = { ...place.vars };
  // A default only applies where nothing outside has set the variable; a plain assignment always does.
  for (const [name, entry] of Object.entries(props)) if (name.startsWith("$") && name.endsWith("|default")) vars[name.slice(0, -8)] ??= value(entry, vars) ?? entry;
  for (const [name, entry] of Object.entries(props)) if (name.startsWith("$") && !name.includes("|")) vars[name] = value(entry, place.vars) ?? place.vars[name] ?? vars[name];
  const get = (name: string) => value(props[name], vars);
  if (get("visible") === false || get("visible") === "false" || truthy(get("ignored"))) return;
  const type = get("type");
  // Tabs, buttons and scrolling lists are not part of a recipe.
  if (type === "toggle" || type === "button" || type === "scroll_view" || type === "label" || type === "edit_box") return;
  const bindings = Array.isArray(props.bindings) ? props.bindings.map(fields) : [];
  if (bindings.some(binding => /toggle_state/.test(String(binding.source_property_name ?? "")))) return;

  const isSlot = !!external && SLOT.test(external);
  const isDisplay = !!external && DISPLAY.test(external) || type === "custom" && DISPLAY.test(String(get("renderer")));
  const size = get("size"), offset = get("offset");
  const fallback = isSlot ? 18 : undefined;
  const dimension = (i: 0 | 1, parent: number) => Array.isArray(size) ? length(size[i], parent) : fallback ?? parent;
  const width = dimension(0, place.box.width), height = dimension(1, place.box.height);
  const [fromX, fromY] = anchor(get("anchor_from")), [toX, toY] = anchor(get("anchor_to"));
  const shift = (i: 0 | 1, parent: number) => Array.isArray(offset) ? length(offset[i] ?? 0, parent) : 0;
  const box: Box = {
    x: place.box.x + place.box.width * fromX - width * toX + shift(0, place.box.width),
    y: place.box.y + place.box.height * fromY - height * toY + shift(1, place.box.height), width, height,
  };
  const layer = place.layer + (Number(get("layer")) || 0);
  const path = [...place.path, ...chain.slice().reverse(), rawName];
  if (isSlot) { found.slots.push({ box, role: roleOf(path), layer }); return; }
  if (isDisplay) { found.displays.push({ box, path: path.join("/"), layer }); return; }
  if (external) return;
  if (type === "image") {
    const texture = get("texture");
    if (typeof texture === "string" && texture.startsWith("textures/")) {
      const alpha = Number(get("alpha") ?? 1), uv = get("uv"), size = get("uv_size");
      // An animated picture is a strip; its definition says where the first frame is.
      const start = typeof uv === "string" && uv.startsWith("@") ? fields(all.get(uv.slice(1).includes(".") ? uv.slice(1) : `${home}.${uv.slice(1)}`)?.body).initial_uv ?? [0, 0] : uv ?? [0, 0];
      const pair = (raw: unknown): raw is [number, number] => Array.isArray(raw) && raw.length === 2 && raw.every(entry => typeof entry === "number" && entry >= 0);
      found.pictures.push({ box, texture, layer, alpha: alpha >= 0 && alpha <= 1 ? alpha : 1,
        ...(pair(size) && size[0] >= 1 && size[1] >= 1 && pair(start) ? { frame: { at: start, size } } : {}) });
    }
  }
  const inner = { layer, vars, path, namespace: home };
  if (type === "grid") {
    const [template, count] = [get("grid_item_template"), get("grid_dimensions")];
    if (typeof template !== "string" || !Array.isArray(count)) return;
    const [columns, rows] = count.map(Number);
    if (!(columns > 0 && rows > 0 && columns * rows <= 64)) return;
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
      walk(all, `cell@${template}`, {}, { ...inner, box: { x: box.x + width / columns * x, y: box.y + height / rows * y, width: width / columns, height: height / rows } }, found, depth + 1);
    }
    return;
  }
  const children = Array.isArray(props.controls) ? props.controls.flatMap(group => Object.entries(fields(group))) : [];
  let used = 0;
  for (const [name, child] of children) {
    let room = box;
    if (type === "stack_panel") {
      const vertical = get("orientation") !== "horizontal";
      const [childName, childBase] = refParts(name);
      const resolved = resolve(all, String(value(childBase, vars) ?? ""), fields(child), home);
      const childSize = value(resolved.props.size, { ...vars, ...Object.fromEntries(Object.entries(resolved.props).filter(([key]) => key.startsWith("$"))) });
      const extent = Array.isArray(childSize) ? length(childSize[vertical ? 1 : 0], vertical ? height : width) : childName ? 18 : 0;
      room = vertical ? { x: box.x, y: box.y + used, width, height: extent } : { x: box.x + used, y: box.y, width: extent, height };
      used += extent;
    }
    walk(all, name, fields(child), { ...inner, box: room }, found, depth + 1);
  }
}

const right = (box: Box) => box.x + box.width, bottom = (box: Box) => box.y + box.height;
const union = (boxes: Box[]): Box => {
  const x = Math.min(...boxes.map(box => box.x)), y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(right)) - x, height: Math.max(...boxes.map(bottom)) - y };
};
const common = (a: Box, b: Box) => Math.max(0, Math.min(right(a), right(b)) - Math.max(a.x, b.x)) * Math.max(0, Math.min(bottom(a), bottom(b)) - Math.max(a.y, b.y));
const same = (a: Box, b: Box) => Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2;

type PictureGroup = { name: string; frames: string[] };
/** Numbered files side by side, such as energy/f_00 to f_48, are the states of one picture. */
export function groupPictures(paths: readonly string[]): PictureGroup[] {
  const groups = new Map<string, { path: string; n: number }[]>();
  for (const path of paths) {
    const match = /^(.*?)[_-]?(\d+)$/.exec(path);
    const key = match ? match[1] + "#" : path;
    groups.set(key, [...groups.get(key) ?? [], { path, n: Number(match?.[2] ?? 0) }]);
  }
  return [...groups].flatMap(([key, list]) => {
    const frames = list.sort((a, b) => a.n - b.n).map(entry => entry.path);
    // Two or three numbered files are usually variants rather than states.
    if (!key.endsWith("#") || frames.length < 4) return frames.map(path => ({ name: path, frames: [path] }));
    // "energy/f_00" is named after its folder.
    const stem = key.slice(0, -1).split("/");
    return [{ name: (stem.at(-1)!.length < 3 ? stem.slice(0, -1) : stem).join("/"), frames }];
  });
}

/** The part of a set of pictures that is not empty in any of them. */
export function opaqueBox(pictures: readonly Pixels[]): Box | undefined {
  let box: Box | undefined;
  for (const { width, height, rgba } of pictures) {
    let [left, top, end, base] = [width, height, -1, -1];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (rgba[(y * width + x) * 4 + 3]) {
      left = Math.min(left, x); end = Math.max(end, x); top = Math.min(top, y); base = Math.max(base, y);
    }
    if (end < 0) continue;
    const next = { x: left, y: top, width: end - left + 1, height: base - top + 1 };
    box = box ? union([box, next]) : next;
  }
  return box;
}

export function cutPixels({ width, rgba }: Pixels, box: Box): Pixels {
  const out = new Uint8Array(box.width * box.height * 4);
  for (let y = 0; y < box.height; y++) out.set(rgba.subarray(((box.y + y) * width + box.x) * 4, ((box.y + y) * width + box.x + box.width) * 4), y * box.width * 4);
  return { width: box.width, height: box.height, rgba: out };
}

const stateOf = (path: string): "energy" | "liquid" | "flame" | "progress" | undefined => {
  for (const name of path.split("/").reverse()) {
    if (/energy|power|battery/i.test(name)) return "energy";
    if (/liquid|fluid|tank|gas\b/i.test(name)) return "liquid";
    if (/fuel|flame|burn|fire/i.test(name)) return "flame";
    if (/progress|arrow/i.test(name)) return "progress";
  }
};
const stateNames = {
  energy: /(?:^|[/_])(?:energy|power)$/i, liquid: /(?:^|[/_])water$/i, flame: /(?:^|[/_])(?:fuel|flame|burn|fire)(?:_bar)?$/i, progress: /(?:^|[/_])progress(?:_right)?(?:_big)?$/i,
};

/** Paints one picture the way the game stretches it, at the size of the page or as sharp as the file. */
function paint(source: Pixels, slice: unknown, width: number, height: number, view: Box): Pixels {
  const metadata = slice && fields(slice).nineslice_size !== undefined ? slice as TextureMetadata : undefined;
  let slices;
  try { slices = metadata && renderNineSlice([source.width, source.height], metadata, width, height); } catch { /* Odd metadata: the game stretches the picture. */ }
  slices ??= [{ source: { x: 0, y: 0, width: source.width, height: source.height }, destination: { x: 0, y: 0, width, height }, tile: false }];
  const detail = metadata ? 1 : Math.min(4, Math.max(1, Math.round(source.width / width)));
  const out: Pixels = { width: Math.max(1, Math.round(view.width * detail)), height: Math.max(1, Math.round(view.height * detail)), rgba: new Uint8Array(0) };
  out.rgba = new Uint8Array(out.width * out.height * 4);
  for (let y = 0; y < out.height; y++) for (let x = 0; x < out.width; x++) {
    const px = (x + .5) / detail + view.x, py = (y + .5) / detail + view.y;
    const part = slices.find(({ destination: to }) => px >= to.x && px < right(to) && py >= to.y && py < bottom(to));
    if (!part) continue;
    const { source: from, destination: to, tile } = part;
    const u = tile ? (px - to.x) % from.width : (px - to.x) / to.width * from.width, v = tile ? (py - to.y) % from.height : (py - to.y) / to.height * from.height;
    const at = (Math.min(source.height - 1, Math.floor(from.y + v)) * source.width + Math.min(source.width - 1, Math.floor(from.x + u))) * 4;
    out.rgba.set(source.rgba.subarray(at, at + 4), (y * out.width + x) * 4);
  }
  return out;
}

export const pngText = (bytes: Uint8Array) => {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};
export const pngBytes = (text: string) => Uint8Array.from(atob(text), char => char.charCodeAt(0));

/** Whether the middle is left open, as in a border around a slot. */
function isOutline({ width, height, rgba }: Pixels) {
  const [left, top] = [Math.floor(width / 4), Math.floor(height / 4)];
  let filled = 0, all = 0;
  for (let y = top; y < height - top; y++) for (let x = left; x < width - left; x++) { all++; if (rgba[(y * width + x) * 4 + 3] > 8) filled++; }
  return filled < all / 10;
}

/** Definitions that lay out slots themselves, without the ones other pages are made of. */
function pages(all: Map<string, Definition>, files: UiSource["files"]) {
  const candidates = new Map<string, Found>();
  for (const [id, { base, body, namespace }] of all) {
    const { props } = resolve(all, base, body, namespace);
    const size = value(props.size, Object.fromEntries(Object.entries(props).filter(([key]) => key.startsWith("$")).map(([key, entry]) => [key.replace("|default", ""), entry])));
    const children = Array.isArray(props.controls) ? props.controls.flatMap(group => Object.keys(fields(group))) : [];
    if (!Array.isArray(size) || !size.every(entry => typeof entry === "number" && entry >= 40 && entry <= 400) || children.length < 2) continue;
    const found: Found = { slots: [], displays: [], pictures: [] };
    walk(all, id.slice(id.indexOf(".") + 1), { ...body, offset: [0, 0], anchor_from: "top_left", anchor_to: "top_left" }, { box: { x: 0, y: 0, width: Number(size[0]), height: Number(size[1]) }, layer: 0, vars: {}, path: [], namespace }, found);
    if ((found.slots.length || found.displays.some(({ path }) => stateOf(path) === "liquid")) && found.slots.length <= 40) candidates.set(id, found);
  }
  // A 3×3 grid used by several machines is not a machine.
  const used = new Set<string>();
  const visit = (raw: unknown, namespace: string) => {
    if (Array.isArray(raw)) for (const entry of raw) visit(entry, namespace);
    else for (const [key, child] of Object.entries(fields(raw))) {
      const [, base] = refParts(key);
      if (base && !base.startsWith("$")) used.add(base.includes(".") ? base : `${namespace}.${base}`);
      if (child && typeof child === "object") visit(child, namespace);
    }
  };
  for (const [id, { body, namespace }] of all) if (candidates.has(id)) visit(body.controls, namespace);
  const found = [...candidates].filter(([id]) => !used.has(id));
  // Packs keep old screens that nothing opens any more. A screen in use is named by another file, or changes one of the game's own.
  const opened = found.filter(([id]) => {
    const namespace = id.slice(0, id.indexOf(".")), own = files.filter(({ data }) => fields(data).namespace === namespace);
    return own.some(({ data }) => JSON.stringify(data).includes('"modifications"')) || files.some(file => !own.includes(file) && new RegExp(`["@]${namespace}\\.`).test(JSON.stringify(file.data)));
  });
  // Without a trace of how screens are opened, offering too many is better than none.
  return opened.length ? opened : found;
}

export async function readStations({ files, texture, textures, text, ids, prefix = "" }: UiSource): Promise<Omit<PackUi, "pictures">> {
  const all = definitions(files);
  const groups = groupPictures(textures).filter(group => group.frames.length > 1);
  const states = new Map<string, Promise<{ art: string; box: Box; full: Pixels } | undefined>>();
  const art: Record<string, string> = {};
  const keep = (pixels: Pixels) => {
    const data = pngText(encodePNG(pixels.rgba, pixels.width, pixels.height));
    const known = Object.keys(art).find(key => art[key] === data);
    const key = known ?? `${prefix}a${Object.keys(art).length}`;
    art[key] = data;
    return key;
  };
  /** The full state of the pack's own bar, arrow or flame, if one goes by that name. */
  const stateArt = (state: keyof typeof stateNames, size: number) => {
    const named = groups.filter(group => stateNames[state].test(group.name)).sort((a, b) => a.name.length - b.name.length);
    const key = `${state} ${size}`;
    let pending = states.get(key);
    if (!pending) states.set(key, pending = (async () => {
      for (const group of named) {
        const frames = (await Promise.all(group.frames.map(texture))).flatMap(entry => entry ? entry.pixels : []);
        const full = frames.at(-1), box = opaqueBox(frames);
        // The file and the place it is drawn in must agree, or this is another machine's bar.
        if (!full || !box || full.width !== size || frames.some(frame => frame.width !== full.width || frame.height !== full.height)) continue;
        return { art: keep(cutPixels(full, box)), box, full };
      }
    })());
    return pending;
  };

  /** The pack's own look of a tank with nothing in it. */
  const emptyTank = async (size: number) => {
    for (const path of textures) if (/(?:^|[/_])empty_(?:fluid|liquid|gas|tank)[^/]*$/i.test(path)) {
      const found = await texture(path);
      if (found?.pixels.width === size) return found.pixels;
    }
  };

  const stations: ImportedStation[] = [];
  for (const [id, { slots: allSlots, displays, pictures }] of pages(all, files)) {
    const slots = allSlots.filter((slot, i) => slot.box.width <= 40 && allSlots.findIndex(other => same(other.box, slot.box)) === i);
    if (!displays.length && !pictures.length || /upgrade|inventory|hotbar/i.test(id)) continue;
    type Piece = { box: Box; part: ImportedPart; bar?: boolean };
    const pieces: Piece[] = [];
    const tanks: { box: Box; role?: Role; frame?: true }[] = [];
    const empty: { layer: number; part: ImportedPart }[] = [];
    for (const [i, { box, path }] of displays.entries()) {
      if (displays.findIndex(other => same(other.box, box)) !== i) continue;
      // An item shown on top of a slot is that slot's own.
      if (slots.some(slot => common(slot.box, box) > 0.6 * box.width * box.height)) continue;
      const state = stateOf(path);
      const own = state && await stateArt(state, Math.round(box.width));
      const scale = own ? box.width / own.full.width : 1;
      if (state === "liquid") {
        // A machine is given its liquid, so a tank is a slot of its own. What is in it belongs to the recipe.
        const inner = own ? { x: box.x + own.box.x * scale, y: box.y + own.box.y * scale, width: own.box.width * scale, height: own.box.height * scale }
          : box.height > box.width * 1.6 ? box : { x: box.x + box.width / 3, y: box.y, width: box.width / 3, height: box.height };
        const x = Math.round(inner.x), y = Math.round(inner.y), width = Math.max(4, Math.round(inner.width)), height = Math.max(4, Math.round(inner.height));
        const bare = await emptyTank(Math.round(box.width));
        if (bare && own) empty.push({ layer: 0.5, part: { kind: "image", art: keep(cutPixels(bare, own.box)), x, y, width, height } });
        tanks.push({ box: { x, y, width, height }, role: roleOf(path.split("/")), ...(bare && own ? {} : { frame: true }) });
        continue;
      }
      if (own) {
        const at = { x: Math.round(box.x + own.box.x * scale), y: Math.round(box.y + own.box.y * scale), width: Math.round(own.box.width * scale), height: Math.round(own.box.height * scale) };
        pieces.push({ box: at, part: { kind: "image", art: own.art, ...at }, bar: at.height > at.width * 1.6 });
        continue;
      }
      const kind = state === "energy" ? "energy" : state === "flame" ? "flame" : "arrow";
      const [width, height] = stationArt[kind];
      const at = { x: Math.round(box.x + (box.width - width) / 2), y: Math.round(box.y + (box.height - height) / 2), width, height };
      // Our arrow is wider than the small ones some packs use; it must not run into the next slot.
      const next = slots.find(slot => common(slot.box, at) && slot.box.x > at.x);
      if (next && kind === "arrow") at.x = Math.round(next.box.x) - width;
      pieces.push({ box: at, part: { kind, x: at.x, y: at.y }, bar: kind === "energy" });
    }
    if (!slots.length && !tanks.length) continue;
    const bars = pieces.filter(piece => piece.bar);
    const hull = union([...slots.map(slot => slot.box), ...tanks.map(tank => tank.box), ...pieces.filter(piece => !piece.bar).map(piece => piece.box)]);
    const base = Math.min(1, ...slots.map(slot => slot.layer));
    const hints = new Map<Slot, string>();
    // Pictures that belong to a bar move together with it.
    const framed = new Map<Picture, Piece>();
    for (const picture of pictures) {
      const bar = bars.find(({ box }) => picture.box.width <= box.width + 6 && picture.box.height <= box.height + 6 && common(picture.box, box) > 0.5 * box.width * box.height);
      if (bar) framed.set(picture, bar);
    }
    // Bars stand far off beside a status screen that is left out, so they move up to the slots.
    const moves = new Map<Piece, number>();
    for (const side of [-1, 1]) {
      let edge = side < 0 ? hull.x : right(hull);
      for (const bar of bars.filter(({ box }) => side < 0 ? right(box) <= hull.x + 2 : box.x >= right(hull) - 2).sort((a, b) => side * (a.box.x - b.box.x))) {
        const gap = side < 0 ? edge - right(bar.box) : bar.box.x - edge;
        const by = gap > 8 ? Math.round(gap - 8) * -side : 0;
        moves.set(bar, by);
        edge = side < 0 ? bar.box.x + by : right(bar.box) + by;
      }
    }
    const placed = (box: Box, piece?: Piece): Box => ({ ...box, x: box.x + (piece && moves.get(piece) || 0) });
    let page = union([hull, ...bars.map(bar => placed(bar.box, bar))]);
    const parts: { layer: number; part: ImportedPart }[] = [...empty];
    for (const picture of [...pictures].sort((a, b) => a.layer - b.layer)) {
      const bar = framed.get(picture);
      const box = placed(picture.box, bar);
      // A status screen beside the slots is left out.
      if (box.width < 1 || box.height < 1 || !bar && !common(box, hull)) continue;
      const whole = union([page, box]);
      const fits = whole.width <= STATION_SIZE[0] && whole.height <= STATION_SIZE[1] && box.width * box.height <= page.width * page.height * 2;
      // A backdrop larger than the page is cut to what lies behind the slots.
      const edge = 4;
      const view = fits ? box : (() => {
        const x = Math.max(box.x, page.x - edge), y = Math.max(box.y, page.y - edge);
        return { x, y, width: Math.min(right(box), right(page) + edge) - x, height: Math.min(bottom(box), bottom(page) + edge) - y };
      })();
      const source = await texture(picture.texture);
      if (!source) continue;
      const [x, y] = [Math.round(view.x), Math.round(view.y)];
      const [width, height] = [Math.max(1, Math.round(view.width)), Math.max(1, Math.round(view.height))];
      const { frame, alpha } = picture;
      const shown = frame && frame.at[0] + frame.size[0] <= source.pixels.width && frame.at[1] + frame.size[1] <= source.pixels.height
        ? cutPixels(source.pixels, { x: frame.at[0], y: frame.at[1], width: frame.size[0], height: frame.size[1] }) : source.pixels;
      const painted = paint(shown, source.slice, box.width, box.height, { x: view.x - box.x, y: view.y - box.y, width, height });
      if (alpha < 1) for (let i = 3; i < painted.rgba.length; i += 4) painted.rgba[i] = Math.round(painted.rgba[i] * alpha);
      if (!opaqueBox([painted])) continue;
      // A faded picture of what belongs in a slot, which the game takes away once something is there.
      const holder = width <= 18 && height <= 18 && slots.find(slot => Math.abs(slot.box.x + slot.box.width / 2 - x - width / 2) <= 1 && Math.abs(slot.box.y + slot.box.height / 2 - y - height / 2) <= 1);
      if (holder && !isOutline(painted)) { hints.set(holder, keep(painted)); continue; }
      if (fits) page = whole;
      parts.push({ layer: picture.layer, part: { kind: "image", art: keep(painted), x, y, width, height, ...(picture.layer > base ? { front: true } : {}) } });
    }
    for (const piece of pieces) {
      const by = moves.get(piece) ?? 0;
      parts.push({ layer: 0.5, part: { ...piece.part, x: piece.part.x + by } });
    }
    const place = ({ box }: Slot): StationSlot => ({ x: Math.round(box.x + (box.width - 16) / 2), y: Math.round(box.y + (box.height - 16) / 2), frame: box.width >= 24 ? "large" : "slot" });
    const placeHint = (slot: Slot): StationSlot => ({ ...place(slot), ...(hints.has(slot) ? { hint: hints.get(slot)! } : {}) });
    const reading = [...slots].sort((a, b) => Math.abs(a.box.y - b.box.y) > 4 ? a.box.y - b.box.y : a.box.x - b.box.x);
    const outputs = reading.filter(slot => slot.role === "output"), inputs = reading.filter(slot => slot.role !== "output");
    const unsure = [...inputs, ...tanks].filter(slot => !slot.role).length;
    const left = Math.max(0, inputs.length - STATION_INPUT_LIMIT) + Math.max(0, outputs.length - STATION_OUTPUT_LIMIT) + Math.max(0, parts.length - STATION_PART_LIMIT) + Math.max(0, tanks.length - STATION_TANK_LIMIT);
    const draft = {
      parts: parts.sort((a, b) => a.layer - b.layer).slice(0, STATION_PART_LIMIT).map(({ part }) => part),
      inputs: inputs.slice(0, STATION_INPUT_LIMIT).map(placeHint), outputs: outputs.slice(0, STATION_OUTPUT_LIMIT).map(placeHint),
      ...(tanks.length ? { tanks: tanks.sort((a, b) => a.box.x - b.box.x).slice(0, STATION_TANK_LIMIT).map(({ box, role, frame }): StationTank => ({ ...box, ...(role === "output" ? { output: true } : {}), ...(frame ? { frame } : {}) })) } : {}),
    };
    // The geometry helpers do not look at which picture it is.
    const asParts = draft.parts.map((part): StationPart => part.kind === "image" ? { kind: "image", assetId: part.art, x: part.x, y: part.y, width: part.width, height: part.height, ...(part.front ? { front: true } : {}) } : part);
    const trimmed = trimStation({ ...draft, parts: asParts });
    const { width, height } = contentBox(trimmed);
    if (width > STATION_SIZE[0] || height > STATION_SIZE[1]) continue;
    const names = [all.get(id)!.file.split("/").at(-1)!.replace(/\.json$/i, ""), ...id.split(".").map(name => name.replace(/_(?:top|panel|screen|content|half)+$/, ""))].map(name => name.toLowerCase());
    const keyOf = (table: Record<string, string>) => {
      for (const name of names) for (const kind of ["tile", "entity", "item"]) {
        const key = Object.keys(table).find(key => key.startsWith(kind + ".") && (key.endsWith(`:${name}.name`) || key.endsWith(`:${name}`)));
        if (key) return key;
      }
    };
    const key = keyOf(text.zh_CN) ?? keyOf(text.en_US);
    const icon = [...ids].find(entry => names.includes(entry.split(":")[1]));
    const [zh_CN, en_US] = [key && text.zh_CN[key], key && text.en_US[key]];
    stations.push({
      id, names: { ...(zh_CN ? { zh_CN } : {}), en_US: en_US || names[0].replaceAll("_", " ") }, ...(icon ? { icon } : {}),
      size: trimmed.size, inputs: trimmed.inputs, outputs: trimmed.outputs, ...(trimmed.tanks ? { tanks: trimmed.tanks } : {}),
      parts: trimmed.parts.map((part): ImportedPart => {
        if (part.kind !== "image") return part;
        const { assetId, ...rest } = part;
        return { ...rest, art: assetId };
      }),
      ...(unsure ? { unsure } : {}), ...(left ? { left } : {}),
    });
  }
  // Drop pictures of pages that did not make it.
  const needed = new Set(stations.flatMap(station => [...station.parts.flatMap(part => part.kind === "image" ? part.art : []), ...[...station.inputs, ...station.outputs].flatMap(slot => slot.hint ?? [])]));
  return { stations, art: Object.fromEntries(Object.entries(art).filter(([key]) => needed.has(key))) };
}
