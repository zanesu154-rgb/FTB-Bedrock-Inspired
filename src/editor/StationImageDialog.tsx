import { useEffect, useRef, useState, type PointerEvent } from "react";
import { STATION_DETAIL, STATION_SIZE } from "../schema/station";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";

export type CroppedImage = { bytes: Uint8Array; width: number; height: number };
type Rect = { x: number; y: number; width: number; height: number };

/** The size on the page, in units: as asked, unless it does not fit. */
function fit(crop: Rect, wanted: number) {
  const width = Math.max(1, Math.min(STATION_SIZE[0], Math.floor(STATION_SIZE[1] * crop.width / crop.height), Math.round(wanted)));
  return { width, height: Math.max(1, Math.min(STATION_SIZE[1], Math.round(width * crop.height / crop.width))) };
}

/** Picks a picture, such as a screenshot, and cuts out the part to show. */
export function StationImageDialog({ onClose, onDone }: { onClose: () => void; onDone: (image: CroppedImage) => void }) {
  const file = useRef<HTMLInputElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<{ image: HTMLImageElement; url: string }>();
  const [crop, setCrop] = useState<Rect>();
  /** Empty until the author types a width. */
  const [wanted, setWanted] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ pointer: number; mode: "move" | "size"; anchor: { x: number; y: number }; grab: { x: number; y: number }; from: Rect }>(undefined);
  const url = picture?.url;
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
  };
  const point = (event: PointerEvent) => {
    const box = view.current!.getBoundingClientRect();
    const { naturalWidth, naturalHeight } = picture!.image;
    const clamp = (value: number, limit: number) => Math.max(0, Math.min(limit, value));
    return { x: clamp((event.clientX - box.x) / box.width * naturalWidth, naturalWidth), y: clamp((event.clientY - box.y) / box.height * naturalHeight, naturalHeight), unit: naturalWidth / box.width };
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (!crop || event.button) return;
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
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const pull = (event: PointerEvent) => {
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
  const drop = () => { drag.current = undefined; };
  const asked = wanted.trim() ? Number(wanted) : crop?.width ?? 1;
  const size = crop && fit(crop, Number.isFinite(asked) && asked > 0 ? asked : 1);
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
      <small className="field-hint">{uiText("ui.station.crop.hint")}</small>
      {picture && crop && size && <>
        <div ref={view} className="station-crop" onPointerDown={press} onPointerMove={pull} onPointerUp={drop} onPointerCancel={drop}>
          <img alt="" draggable={false} src={picture.url} />
          <span className="station-crop-box" style={{ left: percent(crop.x, picture.image.naturalWidth), top: percent(crop.y, picture.image.naturalHeight),
            width: percent(crop.width, picture.image.naturalWidth), height: percent(crop.height, picture.image.naturalHeight) }}><i /><i /><i /><i /></span>
        </div>
        <label className="field">{uiText("ui.station.crop.width").replace("{max}", String(STATION_SIZE[0]))}
          <input type="number" inputMode="numeric" min={1} max={STATION_SIZE[0]} data-crop-width value={wanted} placeholder={String(size.width)} onChange={event => setWanted(event.target.value)} />
          <small className="field-hint" data-crop-size>{uiText("ui.station.crop.size").replace("{width}", String(size.width)).replace("{height}", String(size.height))}</small></label>
      </>}
      {error && <small role="alert" className="error">{error}</small>}
    </div>
  </Modal>;
}
