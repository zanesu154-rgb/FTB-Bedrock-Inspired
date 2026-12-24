import { useMemo, useState } from "react";
import { encodePNG } from "../export/png";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { cutPixels, groupPictures, opaqueBox, pngBytes } from "./stationSource";
import { PackUiNotice } from "./StationSourceDialog";
import { decodeTexture } from "./textureAsset";
import { pngUrl, usePackUi } from "./usePackUi";

const PAGE = 60;
type Entry = { key: string; name: string; pack: string; frames: string[]; pictures: Record<string, string> };

/** The interface pictures of the imported packs. The states of a bar or an arrow are one entry. */
export function PackPictureDialog({ like, onClose, onPick }: { /** Shown first, such as "energy". */ like?: RegExp; onClose: () => void; onPick: (picture: { bytes: Uint8Array; width: number; height: number }) => void }) {
  const { loaded, missing, none } = usePackUi();
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [opened, open] = useState<Entry>();
  const [index, setIndex] = useState(0);
  const entries = useMemo(() => (loaded ?? []).flatMap(({ id, name, ui }) => groupPictures(Object.keys(ui.pictures)).map((group): Entry =>
    ({ key: `${id} ${group.name}`, name: group.name.replace(/^textures\/(?:ui\/)?/, ""), pack: name, frames: group.frames, pictures: ui.pictures })))
    .sort((a, b) => Number(!!like?.test(b.name)) - Number(!!like?.test(a.name)) || Number(b.frames.length > 1) - Number(a.frames.length > 1)), [loaded, like]);
  const wanted = query.trim().toLowerCase();
  const shown = entries.filter(entry => !wanted || entry.name.toLowerCase().includes(wanted));
  const choose = (entry: Entry, at: number) => {
    // Cut by all states, so that an empty bar and a full one have the same size.
    const frames = entry.frames.map(path => decodeTexture(pngBytes(entry.pictures[path])));
    const box = opaqueBox(frames.filter(frame => frame.width === frames[at].width && frame.height === frames[at].height));
    const cut = box ? cutPixels(frames[at], box) : frames[at];
    onPick({ bytes: encodePNG(cut.rgba, cut.width, cut.height), width: cut.width, height: cut.height });
  };
  const show = (entry: Entry) => { if (entry.frames.length === 1) return choose(entry, 0); open(entry); setIndex(entry.frames.length - 1); };
  return <><Modal title={uiText("ui.station.pictures")} onClose={onClose} onSubmit={() => undefined} footer={null}>
    <div className="recipe-dialog" data-pack-pictures>
      <input type="search" data-picture-search value={query} placeholder={uiText("ui.station.pictures.search")} aria-label={uiText("ui.station.pictures.search")} onChange={event => { setQuery(event.target.value); setLimit(PAGE); }} />
      <PackUiNotice missing={missing} none={none} />
      {loaded && !none && !shown.length && <p>{uiText("ui.station.pictures.none")}</p>}
      <div className="recipe-sources"><div className="station-sources pictures">
        {shown.slice(0, limit).map(entry => <button key={entry.key} type="button" data-pack-picture={entry.name} title={`${entry.name} · ${entry.pack}`} onClick={() => show(entry)}>
          <span className="station-thumb"><img alt="" loading="lazy" src={pngUrl(entry.pictures[entry.frames.at(-1)!])} /></span>
          <span>{entry.name}{entry.frames.length > 1 ? ` (${entry.frames.length})` : ""}</span></button>)}
      </div></div>
      {shown.length > limit && <button type="button" onClick={() => setLimit(limit + PAGE)}>{uiText("ui.station.pictures.more")}</button>}
    </div>
  </Modal>
  {opened && <Modal title={opened.name} onClose={() => open(undefined)} onSubmit={() => choose(opened, index)} footer={<button className="primary">{uiText("ui.station.crop.use")}</button>}>
    <div className="recipe-dialog" data-picture-states>
      <span className="station-state"><img alt="" src={pngUrl(opened.pictures[opened.frames[index]])} /></span>
      <label className="field">{uiText("ui.station.pictures.state").replace("{n}", String(index + 1)).replace("{count}", String(opened.frames.length))}
        <input type="range" min={0} max={opened.frames.length - 1} value={index} data-picture-state onChange={event => setIndex(event.target.valueAsNumber)} /></label>
      <div className="station-states">{opened.frames.map((path, i) => <button key={path} type="button" aria-label={String(i + 1)} aria-pressed={i === index} onClick={() => setIndex(i)}>
        <img alt="" loading="lazy" src={pngUrl(opened.pictures[path])} /></button>)}</div>
    </div>
  </Modal>}
  </>;
}
