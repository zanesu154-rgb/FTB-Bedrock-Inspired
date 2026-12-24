import { useState } from "react";
import { encodePNG } from "../export/png";
import { builtinFluids } from "../schema/station";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { partUrl } from "./RecipePicture";
import { cutPixels, groupPictures, opaqueBox, pngBytes } from "./stationSource";
import { PackUiNotice } from "./StationSourceDialog";
import { decodeTexture } from "./textureAsset";
import { pngUrl, usePackUi } from "./usePackUi";

export type ChosenFluid = { picture: string | Uint8Array; name: string; amount?: number };
const title = (path: string) => path.split("/").at(-1)!.replaceAll("_", " ");
/** Sets of states that rise, but are not a liquid. */
const OTHER = /energy|power|progress|arrow|fuel|flame|temperature|button|\bxp\b/i;

/** Says what is in a tank: a liquid the editor brings along or one of an imported pack, its name and how much. */
export function FluidDialog({ value, name: known, url, onSave, onClear, onClose }: {
  value?: { picture: string; amount?: number }; name: string; url?: string; onSave: (fluid: ChosenFluid) => void; onClear?: () => void; onClose: () => void;
}) {
  const { loaded, missing, none } = usePackUi();
  const [chosen, choose] = useState<string | undefined>(value && "now");
  const [name, setName] = useState(known);
  const [amount, setAmount] = useState(value?.amount ? String(value.amount) : "");
  const [query, setQuery] = useState("");
  /** Only a name that was filled in for the author changes with the liquid. */
  const [own, setOwn] = useState(!!known);
  const packs = (loaded ?? []).flatMap(({ id, ui }) => groupPictures(Object.keys(ui.pictures)).filter(group => group.frames.length >= 8 && !OTHER.test(group.name))
    .map(group => ({ key: `${id} ${group.name}`, name: title(group.name), frames: group.frames.map(path => ui.pictures[path]) })));
  const wanted = query.trim().toLowerCase();
  const pick = (key: string, label: string) => { choose(key); if (!own) setName(label); };
  const save = () => {
    if (!chosen) return;
    const count = Math.round(Number(amount));
    const rest = { name: name.trim(), ...(count >= 1 ? { amount: Math.min(1_000_000_000, count) } : {}) };
    if (chosen === "now") return onSave({ picture: value!.picture, ...rest });
    const group = packs.find(entry => entry.key === chosen);
    if (!group) return onSave({ picture: chosen, ...rest });
    const frames = group.frames.map(data => decodeTexture(pngBytes(data)));
    const full = frames.at(-1)!, box = opaqueBox(frames.filter(frame => frame.width === full.width && frame.height === full.height));
    const cut = box ? cutPixels(full, box) : full;
    onSave({ picture: encodePNG(cut.rgba, cut.width, cut.height), ...rest });
  };
  const option = (key: string, label: string, src: string) => <button key={key} type="button" data-fluid={key.split("/").at(-1)} aria-pressed={chosen === key} title={label} onClick={() => pick(key, label)}>
    <span className="station-thumb"><img alt="" loading="lazy" src={src} /></span><span>{label}</span></button>;
  return <Modal title={uiText("ui.fluid")} onClose={onClose} onSubmit={save} footer={<button className="primary" disabled={!chosen}>{uiText("ui.confirm")}</button>}>
    <div className="recipe-dialog" data-fluid-dialog>
      {packs.length > 12 && <input type="search" data-fluid-search value={query} placeholder={uiText("ui.fluid.search")} aria-label={uiText("ui.fluid.search")} onChange={event => setQuery(event.target.value)} />}
      <div className="recipe-sources"><div className="station-sources pictures">
        {value && url && option("now", known || uiText("ui.fluid.current"), url)}
        {builtinFluids.filter(id => !wanted || uiText("ui.fluid." + id).includes(wanted) || id.includes(wanted)).map(id => option(id, uiText("ui.fluid." + id), partUrl(id)))}
        {packs.filter(entry => !wanted || entry.name.toLowerCase().includes(wanted)).map(entry => option(entry.key, entry.name, pngUrl(entry.frames.at(-1)!)))}
      </div></div>
      {!none && <PackUiNotice missing={missing} none={false} />}
      <label className="field">{uiText("ui.recipe.name")}
        <input data-fluid-name value={name} maxLength={64} onChange={event => { setName(event.target.value); setOwn(true); }} /></label>
      <label className="field">{uiText("ui.fluid.amount")}
        <input type="number" inputMode="numeric" min={1} data-fluid-amount value={amount} placeholder="1000" onChange={event => setAmount(event.target.value)} /></label>
      {onClear && <button type="button" className="ghost station-delete" data-fluid-clear onClick={onClear}>{uiText("ui.clear")}</button>}
    </div>
  </Modal>;
}
