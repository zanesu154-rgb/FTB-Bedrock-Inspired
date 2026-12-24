import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { backgroundDigest } from "../export/background";
import type { LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import { recipeStations, type Station, type StationPart, type StationSlot, type StationTank } from "../schema/quest";
import { stationLayouts } from "../schema/recipe";
import { type Box, contentBox, moveStation, partBox, slotBox, slotsOverlap, STATION_INPUT_LIMIT, STATION_OUTPUT_LIMIT, STATION_PART_LIMIT, STATION_SIZE, STATION_TANK_LIMIT, stationImages, tankBox, stationUsers, trimStation, type SlotMoves } from "../schema/station";
import { useEditor } from "../store/editorStore";
import { MiddleSelect } from "../ui/MiddleSelect";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { pngSize } from "./nineSlice";
import { LayeredPicture, partUrl, stationPicture, useItemDescription } from "./RecipePicture";
import { fetchAsset } from "../export/loadTemplate";
import { ResourceArt, ResourcePicker } from "./ResourcePicker";
import { PackPictureDialog } from "./PackPictureDialog";
import { pngBytes, type ImportedStation, type PackUi } from "./stationSource";
import { StationSourceDialog } from "./StationSourceDialog";
import { useFitScale } from "./useFitScale";
import { StationImageDialog, type CroppedImage } from "./StationImageDialog";

type Role = "input" | "output";
type Item = { key: string } & ({ role: "part"; part: StationPart } | { role: Role; slot: StationSlot; from?: number } | { role: "tank"; tank: StationTank; from?: number });
type Draft = Pick<Station, "parts" | "inputs" | "outputs" | "tanks">;

let sequence = 0;
const newKey = () => `item_${++sequence}`;
const isSlot = (item: Item): item is Extract<Item, { slot: StationSlot }> => item.role === "input" || item.role === "output";
const isPart = (item: Item): item is Extract<Item, { part: StationPart }> => item.role === "part";
const boxOf = (item: Item) => isSlot(item) ? slotBox(item.slot) : isPart(item) ? partBox(item.part) : tankBox(item.tank);
const at = (item: Item) => isSlot(item) ? item.slot : isPart(item) ? item.part : item.tank;
const place = (item: Item, x: number, y: number): Item => isSlot(item) ? { ...item, slot: { ...item.slot, x, y } } : isPart(item) ? { ...item, part: { ...item.part, x, y } } : { ...item, tank: { ...item.tank, x, y } };

/** Moves an item, but keeps all of it on the board. */
function moved(item: Item, x: number, y: number): Item {
  const now = at(item), box = boxOf(item);
  const [left, top] = [now.x - box.x, now.y - box.y];
  const keep = (value: number, size: number, limit: number) => Math.max(0, Math.min(Math.max(0, limit - size), Math.round(value)));
  return place(item, keep(x - left, box.width, STATION_SIZE[0]) + left, keep(y - top, box.height, STATION_SIZE[1]) + top);
}

function toItems(draft: Draft, saved: boolean): Item[] {
  const { width, height } = contentBox(draft);
  const { parts, inputs, outputs, tanks = [] } = moveStation(draft, Math.floor((STATION_SIZE[0] - width) / 2), Math.floor((STATION_SIZE[1] - height) / 2));
  const slots = (role: Role, list: StationSlot[]) => list.map((slot, from): Item => ({ key: newKey(), role, slot, ...(saved ? { from } : {}) }));
  return [...parts.map((part): Item => ({ key: newKey(), role: "part", part })), ...slots("input", inputs), ...slots("output", outputs),
    ...tanks.map((tank, from): Item => ({ key: newKey(), role: "tank", tank, ...(saved ? { from } : {}) }))];
}

function toDraft(items: Item[]): Draft {
  const slots = (role: Role) => items.flatMap(item => item.role === role ? item.slot : []);
  const tanks = items.flatMap(item => item.role === "tank" ? item.tank : []);
  return { ...(tanks.length ? { tanks } : {}), parts: items.flatMap(item => item.role === "part" ? item.part : []), inputs: slots("input"), outputs: slots("output") };
}

const gridSlots = [1, 19, 37].flatMap(y => [1, 19, 37].map((x): StationSlot => ({ x, y, frame: "slot" })));
/** These two are easy to take apart. The other stations keep their picture in one piece. */
const vanilla: Partial<Record<string, Draft>> = {
  crafting: { parts: [{ kind: "arrow", x: 61, y: 19 }], inputs: gridSlots, outputs: [{ x: 95, y: 19, frame: "large" }] },
  furnace: { parts: [{ kind: "flame", x: 2, y: 21 }, { kind: "arrow", x: 25, y: 19 }], inputs: [{ x: 1, y: 1, frame: "slot", required: true }, { x: 1, y: 37, frame: "slot" }],
    outputs: [{ x: 61, y: 19, frame: "large" }] },
};

/** Pictures lying exactly on an item, such as the coloured outline of a slot. They go wherever it goes. */
function attached(items: Item[], item: Item): Item[] {
  const box = boxOf(item);
  return items.filter(other => other !== item && isPart(other) && other.part.kind === "image" && (["x", "y", "width", "height"] as const).every((side, i) => Math.abs(boxOf(other)[side] - box[side]) <= (i < 2 ? 1 : 2)));
}

/** Large pictures first, so that whatever lies on them can be reached. */
function reachable(items: Item[]) {
  const area = (item: Item) => { const { width, height } = boxOf(item); return width * height; };
  const front = (item: Item) => Number(isPart(item) && item.part.kind === "image" && !!item.part.front);
  return [...items.filter(isPart).sort((a, b) => area(b) - area(a) || front(b) - front(a)), ...items.filter(item => !isPart(item))];
}

export const tankLabel = (index: number, output: boolean) => uiText(output ? "ui.station.tankOutput" : "ui.station.tankInput").replace("{n}", String(index + 1));

type Guide = { axis: "x" | "y"; at: number };
/** Lines along which an item touches or lines up with another one. */
function guidesOf(items: Item[], key?: string): Guide[] {
  const current = items.find(item => item.key === key);
  if (!current) return [];
  const box = boxOf(current);
  const edges = (of: Box, axis: "x" | "y") => axis === "x" ? [of.x, of.x + of.width] : [of.y, of.y + of.height];
  // An uploaded picture is usually the backdrop, whose edges say nothing about the slots.
  const others = items.filter(item => item !== current && (!isPart(item) || item.part.kind !== "image" || item.part.front)).map(boxOf);
  return (["x", "y"] as const).flatMap(axis => [...new Set(edges(box, axis).filter(edge => others.some(other => edges(other, axis).includes(edge))))].map(at => ({ axis, at })));
}

const likeState = { energy: /energy|power/i, arrow: /progress|arrow/i, flame: /fuel|flame|burn|fire/i } as const;

/** One machine page. It is saved as a step of its own, for every recipe that uses it. */
export function StationDialog({ station, importing = false, onClose, onSaved, onDeleted }: {
  station?: Station; /** Starts with the machine pages of the imported packs. */ importing?: boolean; onClose: () => void; onSaved: (station: Station, moves: SlotMoves) => void; onDeleted: (id: string) => void;
}) {
  const { config, lang, locale, backgroundUrls, saveBackground, saveStation, deleteStation } = useEditor();
  const describe = useItemDescription();
  const [id] = useState(() => station?.id ?? `st_${crypto.randomUUID().replaceAll("-", "").slice(0, 10)}`);
  const titleKey = station?.titleKey ?? `tzgq.station.${id}.title`;
  const [name, setName] = useState(lang[locale]?.[titleKey] ?? "");
  const fallbackName = resolveProjectText(lang, locale, titleKey).value;
  const [icon, setIcon] = useState(station?.icon);
  const [items, setItems] = useState(() => station ? toItems(station, true) : []);
  const [selected, select] = useState<string>();
  const [picking, pick] = useState(false);
  const [uploading, upload] = useState(false);
  /** Choosing one of the pack's machine pages. */
  const [sourcing, source] = useState(importing);
  /** Choosing one of the pack's pictures, for a new part or in place of the selected one. */
  const [browsing, browse] = useState<"new" | "replace">();
  const [notice, setNotice] = useState("");
  /** The name in the languages the pack has, besides the one in the name field. */
  const [names, setNames] = useState<ImportedStation["names"]>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Pictures that are not in the project yet. */
  const [images, setImages] = useState<Record<string, { bytes: Uint8Array; url: string }>>({});
  const opened = useRef(images);
  opened.current = images;
  useEffect(() => () => { for (const { url } of Object.values(opened.current)) URL.revokeObjectURL(url); }, []);
  const urls = { ...backgroundUrls, ...Object.fromEntries(Object.entries(images).map(([key, { url }]) => [key, url])) };
  const drag = useRef<{ key: string; pointer: number; x: number; y: number; from: { x: number; y: number } }>(undefined);
  const board = useRef<HTMLDivElement>(null);
  const { place: boardPlace, scale } = useFitScale(STATION_SIZE[0]);
  /** Guide lines show while something moves, and shortly after. */
  const [moving, setMoving] = useState(false);
  const calm = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stir = () => {
    setMoving(true);
    clearTimeout(calm.current);
    calm.current = setTimeout(() => { if (!drag.current) setMoving(false); }, 1200);
  };
  useEffect(() => () => clearTimeout(calm.current), []);

  const draft = toDraft(items);
  const current = items.find(item => item.key === selected);
  const users = station ? stationUsers(config, station.id) : [];
  const edit = (key: string, change: (item: Item) => Item) => setItems(list => list.map(item => item.key === key ? change(item) : item));
  const move = (key: string, to: (item: Item) => { x: number; y: number }) => {
    setItems(list => {
      const item = list.find(entry => entry.key === key);
      if (!item) return list;
      const { x, y } = to(item), next = moved(item, x, y);
      const along = attached(list, item), dx = at(next).x - at(item).x, dy = at(next).y - at(item).y;
      return list.map(entry => entry === item ? next : along.includes(entry) ? place(entry, at(entry).x + dx, at(entry).y + dy) : entry);
    });
    stir();
  };
  const count = (role: Item["role"]) => items.filter(item => item.role === role).length;
  const limits = { part: STATION_PART_LIMIT, input: STATION_INPUT_LIMIT, output: STATION_OUTPUT_LIMIT, tank: STATION_TANK_LIMIT };
  const room = (role: Item["role"]) => count(role) < limits[role];
  /** Free space near the middle, so that parts added one after another do not hide each other. */
  const add = (item: Item) => {
    const box = boxOf(item), start = at(item);
    let next = moved(item, start.x + (STATION_SIZE[0] - box.width) / 2 - box.x, start.y + (STATION_SIZE[1] - box.height) / 2 - box.y);
    const taken = (candidate: Item) => items.some(other => at(other).x === at(candidate).x && at(other).y === at(candidate).y);
    for (let i = 0; i < 12 && taken(next); i++) next = moved(next, at(next).x + 6, at(next).y + 6);
    setItems([...items, next]);
    select(item.key);
  };
  const addSlot = (frame: "slot" | "large") => {
    // A small slot usually takes a material and a large one shows the result.
    const wanted: Role = frame === "large" ? "output" : "input";
    const role = room(wanted) ? wanted : wanted === "output" ? "input" : "output";
    add({ key: newKey(), role, slot: { x: 0, y: 0, frame } });
  };
  const addTank = () => add({ key: newKey(), role: "tank", tank: { x: 0, y: 0, width: 16, height: 48, frame: true } });
  const addPart = (kind: "arrow" | "plus" | "flame" | "energy") => add({ key: newKey(), role: "part", part: { kind, x: 0, y: 0 } });
  const keepImage = async (bytes: Uint8Array) => {
    const assetId = "img_" + (await backgroundDigest(bytes)).slice(0, 28);
    setImages(list => list[assetId] ? list : { ...list, [assetId]: { bytes, url: URL.createObjectURL(new Blob([bytes.slice()], { type: "image/png" })) } });
    return assetId;
  };
  const addImage = async ({ bytes, width, height }: CroppedImage) => {
    const item: Item = { key: newKey(), role: "part", part: { kind: "image", assetId: await keepImage(bytes), x: 0, y: 0, width, height } };
    // A picture usually is the background, so it goes under everything else.
    setItems(list => [moved(item, (STATION_SIZE[0] - width) / 2, (STATION_SIZE[1] - height) / 2), ...list]);
    select(item.key);
    upload(false);
  };
  const pickPicture = async ({ bytes, width, height }: CroppedImage) => {
    const old = browsing === "replace" ? current : undefined;
    browse(undefined);
    const ratio = Math.min(1, STATION_SIZE[0] / width, STATION_SIZE[1] / height);
    const size = { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
    const assetId = await keepImage(bytes);
    if (!old || !isPart(old)) return add({ key: newKey(), role: "part", part: { kind: "image", assetId, x: 0, y: 0, ...size } });
    // Another state of the same picture keeps its size, turn and place.
    const { part } = old, box = partBox(part);
    const turn = "turn" in part && part.turn || 0;
    const wide = part.kind === "image" ? (turn % 2 ? part.height : part.width) : size.width;
    const [w, h] = [wide, Math.max(1, Math.round(wide * height / width))];
    const next = { width: turn % 2 ? h : w, height: turn % 2 ? w : h };
    edit(old.key, () => moved({ key: old.key, role: "part", part: { kind: "image", assetId, ...next, ...(turn ? { turn } : {}), ...(part.kind === "image" && part.front ? { front: true } : {}),
      x: Math.round(box.x + (box.width - next.width) / 2), y: Math.round(box.y + (box.height - next.height) / 2) } }, Math.round(box.x + (box.width - next.width) / 2), Math.round(box.y + (box.height - next.height) / 2)));
  };
  const importPage = async (page: ImportedStation, art: PackUi["art"]) => {
    source(false);
    setBusy(true);
    const parts: StationPart[] = [];
    for (const part of page.parts) {
      if (part.kind !== "image") { parts.push(part); continue; }
      const { art: key, ...rest } = part;
      parts.push({ ...rest, assetId: await keepImage(pngBytes(art[key])) });
    }
    select(undefined);
    const hinted = async (slots: StationSlot[]) => {
      const kept: StationSlot[] = [];
      for (const slot of slots) kept.push(slot.hint ? { ...slot, hint: await keepImage(pngBytes(art[slot.hint])) } : slot);
      return kept;
    };
    setItems(toItems({ parts, inputs: await hinted(page.inputs), outputs: await hinted(page.outputs), ...(page.tanks ? { tanks: page.tanks } : {}) }, false));
    setNames(page.names);
    setName((locale.startsWith("zh") ? page.names.zh_CN : page.names.en_US) ?? page.names.en_US ?? "");
    if (page.icon) setIcon(page.icon);
    setNotice([uiText("ui.station.source.check"), page.unsure ? uiText("ui.station.source.unsure").replace("{count}", String(page.unsure)) : "",
      page.left ? uiText("ui.station.source.left").replace("{count}", String(page.left)) : "", page.outputs.length || page.tanks?.some(tank => tank.output) ? "" : uiText("ui.station.source.noOutput")].filter(Boolean).join(" "));
    setError("");
    setBusy(false);
  };
  const startFrom = async (source: string) => {
    setError("");
    const custom = config.stations?.find(entry => entry.id === source);
    if (custom) return setItems(toItems(custom, false));
    if (vanilla[source]) return setItems(toItems(vanilla[source], false));
    const layout = stationLayouts[source as keyof typeof stationLayouts];
    if (!layout) return;
    setBusy(true);
    try {
      const assetId = await keepImage(await fetchAsset(`template/Quests_RP/textures/tzgq/recipe/${layout.art}.png`));
      const [width, height] = layout.size;
      setItems(toItems({
        parts: [{ kind: "image", assetId, x: 0, y: 0, width, height }],
        inputs: layout.inputs.flatMap((places, i) => places.map(([x, y], j): StationSlot => ({ x, y, frame: "none", ...(layout.required.includes(i) && !j ? { required: true } : {}) }))),
        outputs: [{ x: layout.output[0], y: layout.output[1], frame: "none" }],
      }, false));
    } catch { setError(uiText("ui.station.loadFailed")); }
    setBusy(false);
  };
  const remove = (key: string) => {
    const item = items.find(entry => entry.key === key);
    const gone = item ? [item, ...attached(items, item)] : [];
    setItems(items.filter(entry => !gone.includes(entry)));
    select(undefined);
  };
  const order = (key: string, by: number) => setItems(list => {
    const from = list.findIndex(item => item.key === key);
    const parts = list.flatMap((item, i) => item.role === "part" ? i : []);
    const to = parts[parts.indexOf(from) + by];
    if (to === undefined) return list;
    const next = [...list];
    [next[from], next[to]] = [next[to], next[from]];
    return next;
  });
  const setSlot = (change: (slot: StationSlot) => StationSlot) => current && edit(current.key, item => {
    if (!isSlot(item)) return item;
    const next = { ...item, slot: change(item.slot) };
    return moved(next, next.slot.x, next.slot.y);
  });
  const setPart = (change: (part: StationPart) => StationPart) => current && edit(current.key, item => {
    if (!isPart(item)) return item;
    const next = { ...item, part: change(item.part) };
    return moved(next, next.part.x, next.part.y);
  });

  const setTank = (change: (tank: StationTank) => StationTank) => current && edit(current.key, item => {
    if (item.role !== "tank") return item;
    const next = { ...item, tank: change(item.tank) };
    return moved(next, next.tank.x, next.tank.y);
  });

  const press = (event: PointerEvent<HTMLButtonElement>, item: Item) => {
    if (event.button) return;
    select(item.key);
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { key: item.key, pointer: event.pointerId, x: event.clientX, y: event.clientY, from: { x: at(item).x, y: at(item).y } };
  };
  const pull = (event: PointerEvent) => {
    const start = drag.current;
    if (!start || start.pointer !== event.pointerId) return;
    // The dialog may be scaled, so measure the board instead of trusting the factor.
    const unit = (board.current?.getBoundingClientRect().width || STATION_SIZE[0] * scale) / STATION_SIZE[0];
    const x = start.from.x + (event.clientX - start.x) / unit, y = start.from.y + (event.clientY - start.y) / unit;
    move(start.key, () => ({ x, y }));
  };
  const drop = (event: PointerEvent) => { if (drag.current?.pointer === event.pointerId) { drag.current = undefined; stir(); } };
  const nudge = (event: KeyboardEvent, item: Item) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (step) move(item.key, entry => ({ x: at(entry).x + step[0], y: at(entry).y + step[1] }));
    else if (event.key === "Delete" || event.key === "Backspace") remove(item.key);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const problem = !name.trim() && !fallbackName ? uiText("ui.station.needName")
    : !draft.inputs.length && !draft.tanks?.some(tank => !tank.output) ? uiText("ui.station.needInput")
    : !draft.outputs.length && !draft.tanks?.some(tank => tank.output) ? uiText("ui.station.needOutput") : "";
  const submit = async () => {
    if (problem) return setError(problem);
    setBusy(true);
    const saved: Station = { id, titleKey, ...(icon ? { icon } : {}), ...trimStation(draft) };
    const stations = config.stations ?? [];
    const prospective = { ...config, stations: [...stations.filter(entry => entry.id !== id), saved] };
    for (const assetId of new Set(stationImages(saved))) {
      if (!images[assetId] || useEditor.getState().backgroundFiles[assetId]) continue;
      const issue = await saveBackground(assetId, images[assetId].bytes, prospective);
      if (issue) { setError(issue); setBusy(false); return; }
    }
    const from = (role: Role) => items.flatMap(item => item.role === role ? [item.from] : []);
    const moves = { inputs: from("input"), outputs: from("output"), tanks: items.flatMap(item => item.role === "tank" ? [item.from] : []) };
    saveStation(saved, moves, {
      ...Object.fromEntries(Object.entries(names).filter(([id, text]) => text && id !== locale).map(([id, text]) => [id, { [titleKey]: text }])),
      ...(name.trim() || !fallbackName ? { [locale]: { [titleKey]: name.trim() } } : {}) } as LangPack);
    onSaved(saved, moves);
  };
  const label = (item: Item) => {
    if (isPart(item)) return uiText("ui.station.part." + item.part.kind);
    if (!isSlot(item)) return tankLabel(items.filter(entry => entry.role === "tank").indexOf(item), !!item.tank.output);
    const n = items.filter(entry => entry.role === item.role).indexOf(item) + 1;
    return uiText(item.role === "input" ? "ui.recipe.input" : "ui.recipe.moreOutput").replace("{n}", String(n));
  };
  const number = (field: "x" | "y", item: Item) => <label className="station-number">{field.toUpperCase()}
    <input type="number" inputMode="numeric" data-station-field={field} value={at(item)[field]}
      onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value)) move(item.key, entry => ({ x: at(entry).x, y: at(entry).y, [field]: value })); }} /></label>;
  const resize = (width: number) => setPart(part => {
    if (part.kind !== "image" || !Number.isFinite(width)) return part;
    const [w, h] = images[part.assetId] ? pngSize(images[part.assetId].bytes) : useEditor.getState().backgroundSizes[part.assetId] ?? [part.width, part.height];
    const ratio = (part.turn ?? 0) % 2 ? h / w : w / h;
    const next = Math.max(1, Math.min(STATION_SIZE[0], Math.floor(STATION_SIZE[1] * ratio), Math.round(width)));
    return { ...part, width: next, height: Math.max(1, Math.min(STATION_SIZE[1], Math.round(next / ratio))) };
  });

  return <><Modal title={uiText(station ? "ui.station.edit" : "ui.station.new")} busy={busy} onClose={onClose} onSubmit={() => void submit()}
    footer={<button className="primary" disabled={busy}>{uiText("ui.confirm")}</button>}>
    <div className="recipe-dialog station-dialog" data-station-dialog={id}>
      <div className="station-title">
        <button type="button" className="station-icon" data-station-icon aria-label={uiText("ui.station.icon")} title={uiText("ui.station.icon")} onClick={() => pick(true)}>
          {icon ? <ResourceArt icon={describe(icon).icon} label={describe(icon).name} /> : <span aria-hidden="true">+</span>}</button>
        <label className="field">{uiText("ui.station.name")}
          <input data-station-name value={name} maxLength={40} placeholder={fallbackName || uiText("ui.station.namePlaceholder")} onChange={event => { setName(event.target.value); setError(""); }} /></label>
      </div>
      {!station && <button type="button" className="recipe-from-list" data-station-import onClick={() => source(true)}>{uiText("ui.station.source")}</button>}
      {notice && <small className="field-hint" role="status" data-station-notice>{notice}</small>}
      {!station && <label className="field">{uiText("ui.station.startFrom")}
        <MiddleSelect data-station-start defaultValue="" onChange={event => { select(undefined); setNotice(""); if (event.target.value) void startFrom(event.target.value); else setItems([]); }}>
          <option value="">{uiText("ui.station.startEmpty")}</option>
          {recipeStations.map(entry => <option key={entry} value={entry}>{uiText("ui.recipe.station." + entry)}</option>)}
          {config.stations?.map(entry => <option key={entry.id} value={entry.id}>{resolveProjectText(lang, locale, entry.titleKey).value || entry.id}</option>)}
        </MiddleSelect></label>}
      {users.length > 0 && <small className="field-hint" data-station-users>{uiText("ui.station.users").replace("{count}", String(users.length))}</small>}
      <div className="station-palette" role="group" aria-label={uiText("ui.station.parts")}>
        {(["slot", "large"] as const).map(frame => <button key={frame} type="button" data-station-add={frame} disabled={!room("input") && !room("output")} onClick={() => addSlot(frame)}>
          <img alt="" src={partUrl(frame === "large" ? "slot_large" : "slot")} /><span>{uiText("ui.station.part." + frame)}</span></button>)}
        <button type="button" data-station-add="tank" disabled={!room("tank")} onClick={addTank}><img alt="" src={partUrl("tank")} /><span>{uiText("ui.station.part.tank")}</span></button>
        {(["arrow", "plus", "flame", "energy"] as const).map(kind => <button key={kind} type="button" data-station-add={kind} disabled={!room("part")} onClick={() => addPart(kind)}>
          <img alt="" src={partUrl(kind)} /><span>{uiText("ui.station.part." + kind)}</span></button>)}
        <button type="button" data-station-add="image" disabled={!room("part")} onClick={() => upload(true)}><span className="station-plus" aria-hidden="true">+</span><span>{uiText("ui.station.part.image")}</span></button>
        <button type="button" data-station-add="picture" disabled={!room("part")} onClick={() => browse("new")}><span className="station-plus" aria-hidden="true">+</span><span>{uiText("ui.station.pictures")}</span></button>
      </div>
      <div ref={boardPlace} className="recipe-board station-frame" onPointerDown={event => { if (event.target === event.currentTarget) select(undefined); }}>
        <div ref={board} className="station-board recipe-picture" style={{ width: STATION_SIZE[0] * scale, height: STATION_SIZE[1] * scale }}
          onPointerDown={event => { if (!(event.target as Element).closest("button")) select(undefined); }}>
          <LayeredPicture width={STATION_SIZE[0]} height={STATION_SIZE[1]} scale={scale} layers={stationPicture(draft, urls)} />
          {reachable(items).map(item => {
            const { x, y, width, height } = boxOf(item);
            return <button key={item.key} type="button" className="station-item" data-station-item={item.role} aria-pressed={item.key === selected} aria-label={label(item)} title={label(item)}
              style={{ left: x * scale, top: y * scale, width: width * scale, height: height * scale }}
              onPointerDown={event => press(event, item)} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}
              onFocus={() => select(item.key)} onKeyDown={event => nudge(event, item)}>
              {isSlot(item) && <span>{item.role === "output" ? "→" : ""}{items.filter(entry => entry.role === item.role).indexOf(item) + 1}</span>}
              {item.role === "tank" && <span>{item.tank.output ? "→" : ""}{items.filter(entry => entry.role === "tank").indexOf(item) + 1}</span>}
            </button>;
          })}
          {moving && guidesOf(items, selected).map(({ axis, at }) => <i key={axis + at} className="station-guide" data-station-guide={axis} style={axis === "x" ? { left: at * scale } : { top: at * scale }} />)}
        </div>
      </div>
      <small className="field-hint">{uiText("ui.station.hint").replace("{width}", String(STATION_SIZE[0])).replace("{height}", String(STATION_SIZE[1]))}</small>
      {current && <div className="station-tools" data-station-tools>
        <strong>{label(current)}</strong>
        <div className="station-row">
          {isPart(current) && (current.part.kind === "arrow" || current.part.kind === "image") && <button type="button" data-station-rotate onClick={() => setPart(part => {
            if (part.kind !== "arrow" && part.kind !== "image") return part;
            const { turn: old = 0, ...rest } = part;
            const turn = (old + 1) % 4 as 0 | 1 | 2 | 3;
            const box = partBox(part);
            const next: StationPart = { ...rest, ...(rest.kind === "image" ? { width: rest.height, height: rest.width } : {}), ...(turn ? { turn } : {}) };
            const size = partBox(next);
            // Turns around its middle.
            return { ...next, x: Math.round(box.x + (box.width - size.width) / 2), y: Math.round(box.y + (box.height - size.height) / 2) };
          })}>⟳ {uiText("ui.station.rotate")}</button>}
          {isPart(current) && current.part.kind !== "plus" && <button type="button" data-station-replace onClick={() => browse("replace")}>{uiText("ui.station.pictures.replace")}</button>}
          {isPart(current) && <>
            <button type="button" onClick={() => order(current.key, 1)}>{uiText("ui.station.forward")}</button>
            <button type="button" onClick={() => order(current.key, -1)}>{uiText("ui.station.back")}</button></>}
          <button type="button" data-station-copy disabled={!room(current.role)} onClick={() => {
            const { key: _key, ...rest } = current;
            const copy = { ...rest, key: newKey() } as Item;
            if (!isPart(copy)) delete copy.from;
            const next = moved(copy, at(copy).x + boxOf(copy).width, at(copy).y);
            const along = attached(items, current).slice(0, STATION_PART_LIMIT - count("part") - (isPart(copy) ? 1 : 0))
              .map((item): Item => ({ ...place(item, at(item).x + at(next).x - at(current).x, at(item).y + at(next).y - at(current).y), key: newKey() }));
            setItems([...items, next, ...along]);
            select(copy.key);
            stir();
          }}>{uiText("ui.station.copy")}</button>
          <button type="button" className="ghost" data-station-remove onClick={() => remove(current.key)}>{uiText("ui.delete")}</button>
        </div>
        <div className="station-row">{number("x", current)}{number("y", current)}
          {isPart(current) && current.part.kind === "image" && <label className="station-number">{uiText("ui.width")}
            <input type="number" inputMode="numeric" min={1} max={STATION_SIZE[0]} data-station-field="width" value={current.part.width} onChange={event => resize(event.target.valueAsNumber)} /></label>}
        </div>
        {current.role === "tank" && <>
          <div className="station-row" role="group" aria-label={uiText("ui.station.use")}>
            {([false, true] as const).map(output => <button key={String(output)} type="button" data-station-role={output ? "output" : "input"} aria-pressed={!!current.tank.output === output}
              onClick={() => setTank(({ output: _output, required, ...tank }) => output ? { ...tank, output: true } : { ...tank, ...(required ? { required } : {}) })}>{uiText(output ? "ui.station.useOutput" : "ui.station.useInput")}</button>)}
            {!current.tank.output && <label className="modal-check"><input type="checkbox" data-station-required checked={!!current.tank.required}
              onChange={event => setTank(({ required: _required, ...tank }) => event.target.checked ? { ...tank, required: true } : tank)} />{uiText("ui.station.required")}</label>}
          </div>
          <div className="station-row">
            {(["width", "height"] as const).map((side, i) => <label key={side} className="station-number">{uiText("ui." + side)}
              <input type="number" inputMode="numeric" min={4} max={STATION_SIZE[i]} data-station-field={side} value={current.tank[side]} onChange={event => {
                const value = Math.round(event.target.valueAsNumber);
                if (Number.isFinite(value)) setTank(tank => ({ ...tank, [side]: Math.max(4, Math.min(STATION_SIZE[i] - 2, value)) }));
              }} /></label>)}
            <label className="modal-check"><input type="checkbox" data-station-tank-frame checked={!!current.tank.frame}
              onChange={event => setTank(({ frame: _frame, ...tank }) => event.target.checked ? { ...tank, frame: true } : tank)} />{uiText("ui.station.tankFrame")}</label>
          </div>
        </>}
        {isSlot(current) && <>
          <div className="station-row" role="group" aria-label={uiText("ui.station.use")}>
            {(["input", "output"] as const).map(role => <button key={role} type="button" data-station-role={role} aria-pressed={current.role === role} disabled={current.role !== role && !room(role)}
              onClick={() => current.role !== role && edit(current.key, item => {
                if (!isSlot(item)) return item;
                const { required: _required, ...slot } = item.slot;
                return { key: item.key, role, slot };
              })}>{uiText(role === "input" ? "ui.station.useInput" : "ui.station.useOutput")}</button>)}
            {current.role === "input" && <label className="modal-check"><input type="checkbox" data-station-required checked={!!current.slot.required}
              onChange={event => setSlot(({ required: _required, ...slot }) => event.target.checked ? { ...slot, required: true } : slot)} />{uiText("ui.station.required")}</label>}
          </div>
          <div className="station-row" role="group" aria-label={uiText("ui.station.frame")}><span>{uiText("ui.station.frame")}</span>
            {(["none", "slot", "large"] as const).map(frame => <button key={frame} type="button" data-station-frame={frame} aria-pressed={current.slot.frame === frame}
              onClick={() => setSlot(slot => ({ ...slot, frame }))}>{uiText("ui.station.frame." + frame)}</button>)}</div>
        </>}
      </div>}
      {slotsOverlap(draft) && <small className="field-hint" data-station-overlap>{uiText("ui.station.overlap")}</small>}
      {error && <small role="alert" className="error">{error}</small>}
      {station && (users.length
        ? <small className="field-hint">{uiText("ui.station.inUse").replace("{names}", () => users.slice(0, 5).map(user => resolveProjectText(lang, locale, user.titleKey).value || user.id).join(uiText("validation.separator")) + (users.length > 5 ? "…" : ""))}</small>
        : <button type="button" className="ghost station-delete" data-station-delete onClick={() => { deleteStation(station.id); onDeleted(station.id); }}>{uiText("ui.station.delete")}</button>)}
    </div>
  </Modal>
  {picking && <ResourcePicker target={{ kind: "item", id: icon ?? "" }} onClose={() => pick(false)} onCommit={id => setIcon(id)} />}
  {sourcing && <StationSourceDialog onClose={() => source(false)} onPick={(page, art) => void importPage(page, art)} />}
  {browsing && <PackPictureDialog like={browsing === "replace" && current && isPart(current) && current.part.kind in likeState ? likeState[current.part.kind as keyof typeof likeState] : undefined}
    onClose={() => browse(undefined)} onPick={picture => void pickPicture(picture)} />}
  {uploading && <StationImageDialog onClose={() => upload(false)} onDone={image => void addImage(image)} />}
  </>;
}
