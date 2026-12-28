import { useMemo, useState, useEffect } from "react";
import { catalogLocale } from "../i18n/registry";
import { BACKDROP_BLOCKS, DEFAULT_BRIGHTNESS, isBackdrop } from "../skin/backdrop";
import { useEditor } from "../store/editorStore";
import { MiddleText } from "../ui/MiddleText";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import catalog from "./officialCatalog.generated.json";
import { backdropUrl } from "./releaseArt";
import { ResourceArt } from "./ResourcePicker";
import { useResourceNames } from "./useResourceNames";

const items = catalog.items as Record<string, { en_US?: string; zh_CN?: string }>;

function useBlockNames() {
  const locale = useEditor(state => state.locale);
  const lookup = useResourceNames(locale);
  return (texture: string) => {
    const { block, face } = BACKDROP_BLOCKS[texture], id = "minecraft:" + block;
    const name = lookup("item", id, items[id]?.[catalogLocale(locale)] ?? block);
    return face ? `${name} · ${uiText(`ui.backdrop.${face}`)}` : name;
  };
}

/** Chooses the block behind the quests, and how bright it is (docs/spec/block-backdrop.md §4). */
export function BackdropCard() {
  const chosen = useEditor(state => state.config.canvasBlock);
  const choose = useEditor(state => state.setCanvasBlock);
  const show = useEditor(state => state.setPreviewBrightness);
  const nameOf = useBlockNames();
  const [open, setOpen] = useState(false);
  const saved = chosen?.brightness ?? DEFAULT_BRIGHTNESS;
  // The picture follows the slider; one drag is one undo step.
  const [value, setValue] = useState(saved);
  useEffect(() => setValue(saved), [saved]);
  useEffect(() => () => show(undefined), [show]);
  const commit = () => {
    show(undefined);
    if (chosen && value !== saved) choose({ texture: chosen.texture, brightness: value });
  };
  const known = chosen && isBackdrop(chosen.texture);
  return <div className="canvas-glass" data-backdrop="">
    <span className="field-label">{uiText("ui.backdrop.title")}</span>
    <div className="backdrop-row">
      {chosen && <ResourceArt icon={backdropUrl(chosen.texture)} label={chosen.texture} />}
      <span>{chosen ? <MiddleText>{known ? nameOf(chosen.texture) : chosen.texture}</MiddleText> : uiText("ui.backdrop.none")}</span>
      <button type="button" className="ghost" onClick={() => setOpen(true)}>{uiText("ui.choose")}</button>
      {chosen && <button type="button" className="ghost" onClick={() => choose(undefined)}>{uiText("ui.remove")}</button>}
    </div>
    {chosen && <label className="field">{uiText("ui.backdrop.brightness")} {value}%
      <input type="range" data-brightness min={10} max={100} step={5} value={value}
        onChange={event => { setValue(Number(event.target.value)); show(Number(event.target.value)); }}
        onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
    </label>}
    <p className="text-xs text-[var(--muted)]">{uiText("ui.backdrop.help")}</p>
    {open && <BackdropPicker nameOf={nameOf} chosen={chosen?.texture} onClose={() => setOpen(false)}
      onPick={texture => { choose({ texture, brightness: chosen?.brightness }); setOpen(false); }} />}
  </div>;
}

const plain = (text: string) => text.toLowerCase().replaceAll("_", " ");

function BackdropPicker({ nameOf, chosen, onPick, onClose }: { nameOf: (texture: string) => string; chosen?: string; onPick: (texture: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(120);
  const needle = plain(query.trim());
  const matches = useMemo(() => Object.entries(BACKDROP_BLOCKS).filter(([texture, { block }]) => {
    const { en_US = "", zh_CN = "" } = items["minecraft:" + block] ?? {};
    return [texture, block, en_US, zh_CN, nameOf(texture)].some(text => plain(text).includes(needle));
  }).map(([texture]) => texture), [needle, nameOf]);
  return <Modal title={uiText("ui.backdrop.title")} onClose={onClose} onSubmit={event => { event.preventDefault(); if (matches.length === 1) onPick(matches[0]); }}
    footer={null}>
    <label className="field">{uiText("ui.searchChineseNamesEnglishNamesOrIDs")}
      <input autoFocus value={query} onChange={event => { setQuery(event.target.value); setLimit(120); }} />
    </label>
    <div className="resource-options backdrop-options">
      {matches.slice(0, limit).map(texture => <button type="button" key={texture} data-block={texture} aria-pressed={texture === chosen}
        title={nameOf(texture) + "\n" + texture} aria-label={nameOf(texture)} onClick={() => onPick(texture)}>
        <ResourceArt icon={backdropUrl(texture)} label={nameOf(texture)} />
        <span>{nameOf(texture)}</span>
      </button>)}
    </div>
    {!matches.length && <p>{uiText("ui.noMatchingResources")}</p>}
    {matches.length > limit && <button type="button" className="ghost" onClick={() => setLimit(limit + 120)}>{uiText("ui.showMore")}</button>}
  </Modal>;
}
