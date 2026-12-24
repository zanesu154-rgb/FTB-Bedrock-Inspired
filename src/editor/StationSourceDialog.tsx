import { useState } from "react";
import { STATION_SIZE } from "../schema/station";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { LayeredPicture, stationPicture } from "./RecipePicture";
import type { ImportedStation, PackUi } from "./stationSource";
import { pngUrl, usePackUi } from "./usePackUi";

const picture = (station: ImportedStation, art: PackUi["art"]) => stationPicture({
  ...station, parts: station.parts.map(part => { if (part.kind !== "image") return part; const { art: assetId, ...rest } = part; return { ...rest, assetId }; }),
}, Object.fromEntries(station.parts.flatMap(part => part.kind === "image" ? [[part.art, pngUrl(art[part.art])]] : [])));

export function PackUiNotice({ missing, none }: { missing: string[]; none: boolean }) {
  return <>
    {none && <p className="field-hint">{uiText("ui.station.source.noPacks")}</p>}
    {missing.length > 0 && <p className="field-hint" data-station-reimport>{uiText("ui.station.source.reimport").replace("{packs}", () => missing.join(uiText("validation.separator")))}</p>}
  </>;
}

/** Machine pages found in the imported packs. */
export function StationSourceDialog({ onClose, onPick }: { onClose: () => void; onPick: (station: ImportedStation, art: PackUi["art"]) => void }) {
  const { locale } = useEditor();
  const { loaded, missing, none } = usePackUi();
  const [query, setQuery] = useState("");
  const nameOf = ({ names }: ImportedStation) => (locale.startsWith("zh") ? names.zh_CN : names.en_US) || names.en_US || names.zh_CN || "";
  const wanted = query.trim().toLowerCase();
  const packs = (loaded ?? []).map(({ id, name, ui }) => ({ id, name, art: ui.art,
    stations: ui.stations.filter(station => !wanted || [station.id, station.names.zh_CN, station.names.en_US].some(text => text?.toLowerCase().includes(wanted))) })).filter(pack => pack.stations.length);
  return <Modal title={uiText("ui.station.source")} onClose={onClose} onSubmit={() => undefined} footer={null}>
    <div className="recipe-dialog" data-station-sources>
      <small className="field-hint">{uiText("ui.station.source.hint")}</small>
      <input type="search" data-station-search value={query} placeholder={uiText("ui.station.source.search")} aria-label={uiText("ui.station.source.search")} onChange={event => setQuery(event.target.value)} />
      <PackUiNotice missing={missing} none={none} />
      {loaded && !none && !packs.length && <p>{uiText("ui.station.source.none")}</p>}
      <div className="recipe-sources">
        {packs.map(pack => <div key={pack.id}>
          <h3>{pack.name}</h3>
          <div className="station-sources">{pack.stations.map(station => {
            const scale = Math.min(1, 150 / station.size[0], 80 / STATION_SIZE[1] * 1.2);
            return <button key={station.id} type="button" data-station-source={station.id} onClick={() => onPick(station, pack.art)}>
              <span className="station-thumb"><LayeredPicture width={station.size[0]} height={station.size[1]} scale={scale} layers={picture(station, pack.art)} /></span>
              <span>{nameOf(station)}</span></button>;
          })}</div>
        </div>)}
      </div>
    </div>
  </Modal>;
}
