import { useState } from "react";
import type { Station } from "../schema/quest";
import { STATION_LIMIT, stationUsers } from "../schema/station";
import { resolveProjectText } from "../schema/projectText";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { LayeredPicture, stationPicture } from "./RecipePicture";
import { StationDialog } from "./StationDialog";

type Opened = { station?: Station; importing?: true };

/** All stations of the project in one place, without going through a recipe. */
export function StationManager({ onClose }: { onClose: () => void }) {
  const { config, lang, locale, backgroundUrls } = useEditor();
  const [opened, open] = useState<Opened>();
  const stations = config.stations ?? [];
  const full = stations.length >= STATION_LIMIT;
  const close = () => open(undefined);
  return <><Modal title={uiText("ui.station.manage")} onClose={onClose} onSubmit={onClose} hideCancel footer={<button className="primary">{uiText("ui.recipe.stop")}</button>}>
    <div className="recipe-dialog" data-station-manager>
      <small className="field-hint">{uiText("ui.station.manageHint")}</small>
      <div className="station-entries">
        <button type="button" className="recipe-from-list" data-station-manage-import disabled={full} onClick={() => open({ importing: true })}>{uiText("ui.station.source")}</button>
        <button type="button" className="recipe-from-list" data-station-manage-new disabled={full} onClick={() => open({})}>+ {uiText("ui.station.new")}</button>
      </div>
      {stations.length > 0 && <div className="station-sources">{stations.map(station => {
        const scale = Math.min(1, 150 / station.size[0], 96 / station.size[1]);
        const name = resolveProjectText(lang, locale, station.titleKey).value || station.id;
        const used = stationUsers(config, station.id).length;
        return <button key={station.id} type="button" data-station-manage={station.id} title={uiText("ui.station.edit")} onClick={() => open({ station })}>
          <span className="station-thumb"><LayeredPicture width={station.size[0]} height={station.size[1]} scale={scale} layers={stationPicture(station, backgroundUrls)} /></span>
          <span>{name}<small>{used ? uiText("ui.station.usedBy").replace("{count}", String(used)) : uiText("ui.station.unused")}</small></span></button>;
      })}</div>}
    </div>
  </Modal>
  {opened && <StationDialog station={opened.station} importing={opened.importing} onClose={close} onSaved={close} onDeleted={close} />}
  </>;
}

export function StationManagerButton({ className }: { className?: string }) {
  const [shown, show] = useState(false);
  return <>
    <button type="button" className={className} data-station-manager-open onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); show(true); }}>{uiText("ui.station.manage")}</button>
    {shown && <StationManager onClose={() => show(false)} />}
  </>;
}
