import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { STATION_DETAIL, STATION_SIZE } from "../schema/station";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";

export type CroppedImage = { bytes: Uint8Array; width: number; height: number };
type Rect = { x: number; y: number; width: number; height: number };

/** The size on the page, in units: as asked, unless it does not fit. */
function fit(crop: Rect, wanted: number, [widest, highest]: readonly [number, number]) {
  const width = Math.max(1, Math.min(widest, Math.floor(highest * crop.width / crop.height), Math.round(wanted)));
  return { width, height: Math.max(1, Math.min(highest, Math.round(width * crop.height / crop.width))) };
}

/** Picks a picture, such as a screenshot, and cuts out the part to show. */
export function StationImageDialog({ onClose, onDone, limit = STATION_SIZE, hint = "ui.station.crop.hint" }: { onClose: () => void; onDone: (image: CroppedImage) => void;
  /** The largest size on the page. */ limit?: readonly [number, number]; hint?: string }) {
  const file = useRef<HTMLInputElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<{ image: HTMLImageElement; url: string }>();
  const [crop, setCrop] = useState<Rect>();
  /** Empty until the author types a width. */
  const [wanted, setWanted] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ pointer: number; mode: "move" | "size"; anchor: { x: number; y: number }; grab: { x: number; y: number }; from: Rect }>(undefined);
  /** 1 shows the whole picture. */
  const [zoom, setZoom] = useState(1);
  const [base, setBase] = useState(1);
  const frame = useRef<HTMLDivElement>(null);
  const scrollTo = useRef<{ left: number; top: number }>(undefined);
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number }>(undefined);
  const url = picture?.url;
  const natural = { width: picture?.image.naturalWidth ?? 1, height: picture?.image.naturalHeight ?? 1 };
  /** Until one pixel of the picture is as large as a fingertip can aim at. */
  const deepest = Math.max(4, 16 / base);
  useLayoutEffect(() => {
    if (picture && frame.current) setBase(Math.min(frame.current.clientWidth / natural.width, window.innerHeight * 0.45 / natural.height));
  }, [picture, natural.width, natural.height]);
  useLayoutEffect(() => {
    if (scrollTo.current && frame.current) Object.assign(frame.current, { scrollLeft: scrollTo.current.left, scrollTop: scrollTo.current.top });
    scrollTo.current = undefined;
  }, [zoom]);
  /** Keeps the given point of the window in place; `pan` moves the picture along with the fingers. */
  const zoomTo = (wanted: number, clientX: number, clientY: number, pan = { x: 0, y: 0 }) => {
    const box = frame.current!, inner = view.current!.getBoundingClientRect(), outer = box.getBoundingClientRect();
    const next = Math.max(1, Math.min(deepest, wanted)), by = next / zoom;
    const [left, top] = [(clientX - inner.x) * by - (clientX - outer.x) - pan.x, (clientY - inner.y) * by - (clientY - outer.y) - pan.y];
    if (next === zoom) { box.scrollLeft = left; box.scrollTop = top; return; }
    scrollTo.current = { left, top };
    setZoom(next);
  };
  const zoomStep = (by: number) => {
    // Toward the chosen part, which is what one wants to see closer.
    const box = view.current!.getBoundingClientRect(), outer = frame.current!.getBoundingClientRect();
    if (!crop) return;
    const [x, y] = [box.x + (crop.x + crop.width / 2) / natural.width * box.width, box.y + (crop.y + crop.height / 2) / natural.height * box.height];
    zoomTo(zoom * by, x, y, { x: outer.x + outer.width / 2 - x, y: outer.y + outer.height / 2 - y });
  };
  // React listens to the wheel passively, so the page would scroll along.
  const wheel = useRef<(event: WheelEvent) => void>(undefined);
  wheel.current = event => {
    event.preventDefault();
    zoomTo(zoom * Math.exp(-event.deltaY / 400), event.clientX, event.clientY);
  };
  useEffect(() => {
    const element = frame.current;
    const listen = (event: WheelEvent) => wheel.current?.(event);
    element?.addEventListener("wheel", listen, { passive: false });
    return () => element?.removeEventListener("wheel", listen);
  }, [picture]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const load = async (chosen?: File) => {
    if (!chosen) return;
    setError("");
    const next = URL.createObjectURL(chosen);
    const image = new Image();
    image.src = next;
    try { await image.decode(); } catch {
      URL.revokeObjectURL(next);
      return setError(uiText("ui.station.crop.unreadable"));
    }
    setPicture({ image, url: next });
    setCrop({ x: 0, y: 0, width: image.naturalWidth, height: image.naturalHeight });
    setWanted("");
    setZoom(1);
  };
  const point = (event: PointerEvent) => {
    const box = view.current!.getBoundingClientRect();
    const { naturalWidth, naturalHeight } = picture!.image;
    const clamp = (value: number, limit: number) => Math.max(0, Math.min(limit, value));
    return { x: clamp((event.clientX - box.x) / box.width * naturalWidth, naturalWidth), y: clamp((event.clientY - box.y) / box.height * naturalHeight, naturalHeight), unit: naturalWidth / box.width };
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (!crop || event.button) return;
    fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
    if (fingers.current.size === 2) {
      // The first finger was not meant to cut anything.
      if (drag.current) setCrop(drag.current.from);
      drag.current = undefined;
      const [a, b] = [...fingers.current.values()];
      pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom };
      return;
    }
    if (fingers.current.size > 2) return;
    const { x, y, unit } = point(event);
    const near = 22 * unit;
    const right = crop.x + crop.width, bottom = crop.y + crop.height;
    const corner = [[crop.x, crop.y, right, bottom], [right, crop.y, crop.x, bottom], [crop.x, bottom, right, crop.y], [right, bottom, crop.x, crop.y]]
      .find(([cx, cy]) => Math.abs(cx - x) < near && Math.abs(cy - y) < near);
    const inside = x > crop.x && x < right && y > crop.y && y < bottom;
    const whole = crop.width === picture!.image.naturalWidth && crop.height === picture!.image.naturalHeight;
    // A corner moves that corner, the inside moves the frame, and anywhere else starts a new one.
    drag.current = { pointer: event.pointerId, mode: corner || !inside || whole ? "size" : "move",
      anchor: corner ? { x: corner[2], y: corner[3] } : { x, y }, grab: { x, y }, from: crop };
  };
  const pull = (event: PointerEvent) => {
    const before = [...fingers.current.values()];
    if (fingers.current.has(event.pointerId)) fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && before.length === 2) {
      const [a, b] = [...fingers.current.values()];
      const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      const pan = { x: x - (before[0].x + before[1].x) / 2, y: y - (before[0].y + before[1].y) / 2 };
      zoomTo(pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.distance, x - pan.x, y - pan.y, pan);
      return;
    }
    const start = drag.current;
    if (!start || start.pointer !== event.pointerId) return;
    const { x, y } = point(event);
    const { naturalWidth, naturalHeight } = picture!.image;
    if (start.mode === "move") {
      const { from, grab } = start;
      return setCrop({ ...from, x: Math.round(Math.max(0, Math.min(naturalWidth - from.width, from.x + x - grab.x))), y: Math.round(Math.max(0, Math.min(naturalHeight - from.height, from.y + y - grab.y))) });
    }
    const left = Math.round(Math.min(x, start.anchor.x)), top = Math.round(Math.min(y, start.anchor.y));
    const width = Math.round(Math.max(x, start.anchor.x)) - left, height = Math.round(Math.max(y, start.anchor.y)) - top;
    // A tap must not leave a frame without an inside.
    if (width >= 4 && height >= 4) setCrop({ x: left, y: top, width, height });
  };
  const drop = (event: PointerEvent) => {
    fingers.current.delete(event.pointerId);
    if (fingers.current.size < 2) pinch.current = undefined;
    if (drag.current?.pointer === event.pointerId) drag.current = undefined;
  };
  const asked = wanted.trim() ? Number(wanted) : crop?.width ?? 1;
  const size = crop && fit(crop, Number.isFinite(asked) && asked > 0 ? asked : 1, limit);
  const submit = async () => {
    if (!picture || !crop || !size) return file.current?.click();
    setBusy(true);
    const canvas = document.createElement("canvas");
    // Keep the pixels that can be seen; more would only make the pack larger.
    canvas.width = Math.min(crop.width, size.width * STATION_DETAIL);
    canvas.height = Math.min(crop.height, size.height * STATION_DETAIL);
    const context = canvas.getContext("2d")!;
    context.imageSmoothingQuality = "high";
    context.drawImage(picture.image, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
    if (!blob) { setBusy(false); return setError(uiText("ui.station.crop.unreadable")); }
    onDone({ bytes: new Uint8Array(await blob.arrayBuffer()), ...size });
  };
  const percent = (value: number, whole: number) => `${value / whole * 100}%`;
  return <Modal title={uiText("ui.station.part.image")} busy={busy} onClose={onClose} onSubmit={() => void submit()}
    footer={<button className="primary" disabled={busy || !picture}>{uiText("ui.station.crop.use")}</button>}>
    <div className="recipe-dialog" data-station-crop>
      <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={event => { void load(event.target.files?.[0]); event.target.value = ""; }} />
      <button type="button" className="recipe-from-list" onClick={() => file.current?.click()}>{uiText("ui.station.crop.choose")}</button>
      <small className="field-hint">{uiText(hint)}</small>
      {picture && crop && size && <>
        <div className="station-row" role="group" aria-label={uiText("ui.station.crop.zoom")}>
          <button type="button" data-crop-zoom="out" disabled={zoom <= 1} aria-label={uiText("ui.station.crop.zoomOut")} title={uiText("ui.station.crop.zoomOut")} onClick={() => zoomStep(1 / 1.6)}>−</button>
          <output data-crop-scale>{Math.round(zoom * 100)}%</output>
          <button type="button" data-crop-zoom="in" disabled={zoom >= deepest} aria-label={uiText("ui.station.crop.zoomIn")} title={uiText("ui.station.crop.zoomIn")} onClick={() => zoomStep(1.6)}>+</button>
          <button type="button" data-crop-zoom="all" disabled={zoom === 1} onClick={() => setZoom(1)}>{uiText("ui.station.crop.showAll")}</button>
        </div>
        <div ref={frame} className="station-crop-frame"><div ref={view} className="station-crop" style={{ width: natural.width * base * zoom, height: natural.height * base * zoom }} onPointerDown={press} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}>
          <img alt="" draggable={false} src={picture.url} />
          <span className="station-crop-box" style={{ left: percent(crop.x, picture.image.naturalWidth), top: percent(crop.y, picture.image.naturalHeight),
            width: percent(crop.width, picture.image.naturalWidth), height: percent(crop.height, picture.image.naturalHeight) }}><i /><i /><i /><i /></span>
        </div></div>
        <div className="station-row">{(["x", "y", "width", "height"] as const).map(field => <label key={field} className="station-number">{field === "x" || field === "y" ? field.toUpperCase() : uiText("ui." + field)}
          <input type="number" inputMode="numeric" data-crop-field={field} value={crop[field]} onChange={event => {
            const value = Math.round(event.target.valueAsNumber);
            if (!Number.isFinite(value)) return;
            const [near, long] = field === "x" || field === "width" ? ["x", "width"] as const : ["y", "height"] as const;
            setCrop(field === near ? { ...crop, [near]: Math.max(0, Math.min(natural[long] - crop[long], value)) } : { ...crop, [long]: Math.max(1, Math.min(natural[long] - crop[near], value)) });
          }} /></label>)}</div>
        <label className="field">{uiText("ui.station.crop.width").replace("{max}", String(limit[0]))}
          <input type="number" inputMode="numeric" min={1} max={limit[0]} data-crop-width value={wanted} placeholder={String(size.width)} onChange={event => setWanted(event.target.value)} />
          <small className="field-hint" data-crop-size>{uiText("ui.station.crop.size").replace("{width}", String(size.width)).replace("{height}", String(size.height))}</small></label>
      </>}
      {error && <small role="alert" className="error">{error}</small>}
    </div>
  </Modal>;
}
