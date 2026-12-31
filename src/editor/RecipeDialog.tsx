import { useState } from "react";
import { backgroundDigest } from "../export/background";
import { fluidText, recipeMaterialsText } from "../export/recipeText";
import type { LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import { recipeStations, type Quest, type Recipe, type RecipeCell, type RecipeFluid, type Station } from "../schema/quest";
import type { SiteLocale } from "../i18n/registry";
import { isBuiltinFluid, recipeImages, moveCells, STATION_LIMIT, type SlotMoves } from "../schema/station";
import { isPotion, potionTypes } from "../schema/potions";
import { blankRecipe, cellAt, isBlank, recipeFluids, withFluid, itemKey, isOutput, layoutOf, sameStation, type StationRef, RECIPE_CELL_LIMIT, RECIPE_LIMIT, RECIPE_WAY_LIMIT, recipeWays, singleWay, stationLayouts, withCell, withWays, type CellSlot } from "../schema/recipe";
import { allStructures, PICTURE_LIMIT, pictureCount } from "../schema/questStructures";
import { MiddleSelect } from "../ui/MiddleSelect";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { CellArt, fluidUrl, RecipePicture, useCellName, useItemDescription } from "./RecipePicture";
import { pngText } from "./stationSource";
import { fromSources, type SourceRecipe } from "./recipeSource";
import { RecipeSourceDialog } from "./RecipeSourceDialog";
import { FluidDialog, type ChosenFluid } from "./FluidDialog";
import { StationManagerButton } from "./StationManager";
import { StationDialog, tankLabel } from "./StationDialog";
import { useFitScale } from "./useFitScale";
import { ResourceArt, ResourcePicker } from "./ResourcePicker";

export type SaveRecipes = (recipes: Recipe[], strings: LangPack) => void;
/** What the recipe window edits: a quest, a bounty or the page of a guide. New texts go under the namespace. */
export type RecipeOwner = { quest: Pick<Quest, "id" | "recipes" | "structures" | "conditions">; namespace: string; save: SaveRecipes;
  /** A page of a guide: how many recipes fit. The items there tell their names themselves, so materials are not listed. */
  guide?: { limit: number } };

export function useQuestRecipes(quest: Quest): RecipeOwner {
  const { campaignId, setRecipes } = useEditor();
  return { quest, namespace: `tzgq.campaign.${campaignId}.quest.${quest.id}`, save: (recipes, strings) => setRecipes(quest.id, recipes, strings) };
}

export function useStationName() {
  const { lang, locale, config: { stations } } = useEditor();
  return ({ station, stationId }: StationRef) => {
    if (station !== "custom") return uiText("ui.recipe.station." + station);
    const custom = stations?.find(entry => entry.id === stationId);
    return custom ? resolveProjectText(lang, locale, custom.titleKey).value || custom.id : uiText("ui.station.gone");
  };
}

const newId = () => `recipe_${crypto.randomUUID().slice(0, 8)}`;
const blankText = (table?: string) => !table?.trim();

const ownText = (fluid: RecipeFluid, lang: LangPack, locale: string, names: Record<string, string> = {}) =>
  fluid.textKey && (names[fluid.textKey] ?? resolveProjectText(lang, locale, fluid.textKey).value);
export function useFluidTexts() {
  const { lang, locale, config: { stations } } = useEditor();
  return (recipe: Recipe, names?: Record<string, string>) => recipeFluids(recipe, stations).map(fluid => fluidText(fluid, locale as SiteLocale, ownText(fluid, lang, locale, names))).filter(Boolean);
}

/** All recipes of one quest. Nothing is saved until it is confirmed, so the whole edit is one step to undo. */
export function RecipeDialog({ owner: { quest, namespace, save, guide }, start, onClose }: { owner: RecipeOwner; start: number | "new"; onClose: () => void }) {
  const { lang, locale, config: { stations }, backgroundUrls, saveBackground } = useEditor();
  // Block pictures share the column with the recipes.
  const limit = guide?.limit ?? RECIPE_LIMIT - allStructures(quest).length;
  const stationName = useStationName();
  const fluidTexts = useFluidTexts();
  const cellName = useCellName();
  const describe = useItemDescription();
  const [recipes, setRecipes] = useState<Recipe[]>(() => {
    const current = quest.recipes ?? [];
    return !current.length || start === "new" && current.length < limit ? [...current, blankRecipe(newId())] : current;
  });
  const [index, setIndex] = useState(start === "new" ? recipes.length - 1 : Math.min(start, recipes.length - 1));
  const [selected, select] = useState<CellSlot>();
  const [picking, pick] = useState<CellSlot>();
  /** The item that goes into the next empty slots. */
  const [brush, setBrush] = useState<RecipeCell>();
  const [names, setNames] = useState<Record<string, string>>({});
  const [listed, setListed] = useState(false);
  /** The tank whose liquid is being chosen. */
  const [pouring, pour] = useState<number>();
  /** Pictures of liquids that are not in the project yet. */
  const [images, setImages] = useState<Record<string, { bytes: Uint8Array; url: string }>>({});
  const urls = Object.fromEntries(Object.entries(images).map(([id, { url }]) => [id, url]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** The station window: a new one, or the one of this recipe. */
  const [building, build] = useState<"new" | Station>();
  /** What was filled in at the other stations. Each keeps its own items, so trying another one loses nothing. */
  const [drafts, setDrafts] = useState<Recipe[]>([]);
  const recipe = recipes[index];
  /** Which way of the recipe is on the board. */
  const [wayIndex, setWay] = useState(0);
  const ways = recipeWays(recipe);
  const way = Math.min(wayIndex, ways.length - 1);
  const shown = singleWay(recipe, way);
  const change = (next: Recipe) => setRecipes(recipes.map((entry, i) => i === index ? next : entry));
  /** Saves an edit of the way on the board; the result belongs to all of them. */
  const changeShown = (next: Recipe) => change(withWays({ ...next, ways: undefined }, ways.map((inputs, i) => i === way ? next.inputs : inputs)));
  const showWay = (next: number) => { setWay(next); select(undefined); setBrush(undefined); };
  const open = (next: number, list = recipes) => { setRecipes(list); setIndex(next); showWay(0); };
  const add = () => open(recipes.length, [...recipes, blankRecipe(newId(), recipe, stations)]);
  const remove = () => {
    const rest = recipes.filter((_, i) => i !== index);
    open(Math.max(0, Math.min(index, rest.length - 1)), rest.length ? rest : [blankRecipe(newId())]);
  };
  const move = (by: number) => {
    const list = [...recipes];
    const [moved] = list.splice(index, 1);
    list.splice(index + by, 0, moved);
    open(index + by, list);
  };
  const changeStation = (station: StationRef, known: readonly Station[] | undefined = stations, list = recipes, kept = drafts) => {
    const current = list[index];
    if (!sameStation(current, station)) {
      const mine = (entry: Recipe) => entry.id === current.id && sameStation(entry, station);
      setDrafts([...kept.filter(entry => entry.id !== current.id || !sameStation(entry, current) && !mine(entry)), current]);
      setRecipes(list.map((entry, i) => i === index ? kept.find(mine) ?? blankRecipe(current.id, station, known) : entry));
      showWay(0);
    } else {
      setDrafts(kept);
      setRecipes(list);
    }
    select(undefined);
    setBrush(undefined);
  };
  const stationSaved = (station: Station, moves: SlotMoves) => {
    const list = recipes.map(entry => moveCells(entry, station.id, moves));
    changeStation({ station: "custom", stationId: station.id }, [...(stations ?? []).filter(entry => entry.id !== station.id), station], list, drafts.map(entry => moveCells(entry, station.id, moves)));
    build(undefined);
  };
  const stationDeleted = (id: string) => {
    setRecipes(recipes.map(entry => entry.stationId === id ? drafts.find(draft => draft.id === entry.id && draft.station !== "custom") ?? blankRecipe(entry.id) : entry));
    setDrafts(drafts.filter(entry => entry.stationId !== id));
    select(undefined);
    build(undefined);
  };
  const layout = layoutOf(recipe, stations);
  const { place: boardPlace, scale } = useFitScale(layout.size[0]);
  const cell = selected === undefined || !recipe ? null : cellAt(shown, selected);
  const text = recipe.textKey && (names[recipe.textKey] ?? resolveProjectText(lang, locale, recipe.textKey).value);
  const below = (own?: string) => guide ? own || fluidTexts(shown, names).join(uiText("validation.separator"))
    : recipeMaterialsText(shown, locale as SiteLocale, entry => cellName(entry, names), own, fluidTexts(shown, names));
  const slotLabel = (slot: CellSlot) => typeof slot === "number" ? uiText("ui.recipe.input").replace("{n}", String(slot + 1))
    : slot === "output" ? uiText("ui.recipe.output") : uiText("ui.recipe.moreOutput").replace("{n}", String(Number(slot.slice(6)) + 1));
  const press = (slot: CellSlot) => {
    const current = cellAt(shown, slot);
    select(slot);
    if (current) return;
    if (brush && !isOutput(slot)) return changeShown(withCell(shown, slot, brush, stations));
    pick(slot);
  };
  const newKey = () => `${namespace}.recipe.${crypto.randomUUID().slice(0, 8)}`;
  const rename = (value: string) => {
    if (!cell || selected === undefined) return;
    const textKey = cell.textKey ?? newKey();
    setNames({ ...names, [textKey]: value });
    if (!cell.textKey) changeShown(withCell(shown, selected, { ...cell, textKey }, stations));
  };
  const fill = (sources: SourceRecipe[]) => {
    change(fromSources(sources, recipe.id));
    setDrafts(drafts.filter(entry => entry.id !== recipe.id));
    showWay(0);
  };
  const setFluid = async ({ picture, name, amount }: ChosenFluid) => {
    if (pouring === undefined) return;
    let id = typeof picture === "string" ? picture : "";
    if (typeof picture !== "string") {
      id = "img_" + (await backgroundDigest(picture)).slice(0, 28);
      const url = "data:image/png;base64," + pngText(picture);
      setImages(list => ({ ...list, [id]: { bytes: picture, url } }));
    }
    const old = recipe.fluids?.[pouring]?.textKey;
    const builtin = isBuiltinFluid(id) && name === uiText("ui.fluid." + id);
    const textKey = name && !builtin ? old ?? newKey() : undefined;
    if (textKey) setNames({ ...names, [textKey]: name });
    change(withFluid(recipe, pouring, { picture: id, ...(textKey ? { textKey } : {}), ...(amount ? { amount } : {}) }, stations));
    pour(undefined);
  };
  const submit = async () => {
    setBusy(true);
    for (const id of new Set(recipeImages({ recipes }))) {
      if (!images[id] || useEditor.getState().backgroundFiles[id]) continue;
      const issue = await saveBackground(id, images[id].bytes);
      if (issue) { setError(issue); setBusy(false); return; }
    }
    const strings: Record<string, Record<string, string>> = {};
    const settle = <T extends { textKey?: string } | null>(entry: T): T => {
      if (!entry?.textKey) return entry;
      const { textKey, ...rest } = entry;
      const value = names[textKey];
      const elsewhere = Object.entries(lang).some(([id, table]) => (value === undefined || id !== locale) && !blankText(table[textKey]));
      if (blankText(value) && !elsewhere) return rest as T;
      if (value !== undefined) (strings[locale] ??= {})[textKey] = value.trim();
      return entry;
    };
    save(recipes.filter(entry => !isBlank(entry))
      .map(settle).map(entry => withWays({ ...entry, output: settle(entry.output), ...(entry.moreOutputs ? { moreOutputs: entry.moreOutputs.map(settle) } : {}), ...(entry.fluids ? { fluids: entry.fluids.map(settle) } : {}) }, recipeWays(entry).map(inputs => inputs.map(settle)))), strings as LangPack);
    onClose();
  };
  const target = picking === undefined ? null : cellAt(shown, picking);
  const targetItems = target ? [...new Set(target.items.map(item => item.itemId))] : [];
  return <><Modal title={uiText("ui.recipes")} busy={busy} onClose={onClose} onSubmit={() => void submit()} footer={<button data-tour="recipe-confirm" className="primary">{uiText("ui.confirm")}</button>}>
    <div className="recipe-dialog" data-recipe-dialog={quest.id}>
      <small className="field-hint">{uiText("ui.recipe.displayOnly")}</small>
      <div className="recipe-tabs">
        {recipes.map((entry, i) => <button key={entry.id} type="button" aria-pressed={i === index} onClick={() => open(i)}>
          {uiText("ui.recipe.number").replace("{n}", String(i + 1))}</button>)}
        {recipes.length < limit && <button type="button" data-recipe-add aria-label={uiText("ui.recipe.add")} title={uiText("ui.recipe.add")} onClick={add}>+</button>}
        <span className="recipe-tab-actions">
          {recipes.length > 1 && <>
            <button type="button" className="ghost" disabled={!index} aria-label={uiText("ui.moveUp")} title={uiText("ui.moveUp")} onClick={() => move(-1)}>←</button>
            <button type="button" className="ghost" disabled={index === recipes.length - 1} aria-label={uiText("ui.moveDown")} title={uiText("ui.moveDown")} onClick={() => move(1)}>→</button>
          </>}
          <button type="button" className="ghost" data-recipe-delete onClick={remove}>{uiText("ui.delete")}</button>
        </span>
      </div>
      <button type="button" className="recipe-from-list" data-recipe-list onClick={() => setListed(true)}>{uiText("ui.recipe.fromList")}</button>
      <div className="recipe-stations" role="group" aria-label={uiText("ui.recipe.station")}>
        {recipeStations.map(station => <button key={station} type="button" data-station={station} aria-pressed={recipe.station === station}
          onClick={() => changeStation({ station })}>
          <ResourceArt icon={describe(stationLayouts[station].block!).icon} label={uiText("ui.recipe.station." + station)} />
          <span>{uiText("ui.recipe.station." + station)}</span>
        </button>)}
        {stations?.map(station => {
          const ref = { station: "custom", stationId: station.id } as const;
          return <button key={station.id} type="button" data-station={station.id} aria-pressed={sameStation(recipe, ref)} onClick={() => changeStation(ref)}>
            <ResourceArt icon={station.icon ? describe(station.icon).icon : undefined} label={stationName(ref)} />
            <span>{stationName(ref)}</span>
          </button>;
        })}
        {(stations?.length ?? 0) < STATION_LIMIT && <button type="button" data-station-new onClick={() => build("new")}>
          <span className="station-plus" aria-hidden="true">+</span><span>{uiText("ui.station.new")}</span></button>}
      </div>
      {recipe.station === "custom" && (layout.custom
        ? <button type="button" className="recipe-from-list" data-station-edit onClick={() => build(layout.custom)}>{uiText("ui.station.edit")}</button>
        : <small role="alert">{uiText("ui.station.gone")}</small>)}
      <div ref={boardPlace} className="recipe-board">
        <RecipePicture recipe={shown} scale={scale} images={urls} tank={(i, fluid, style, output) => {
          const name = tankLabel(i, output) + (fluid ? " · " + fluidText(fluid, locale as SiteLocale, ownText(fluid, lang, locale, names)) : "");
          return <button key={`tank_${i}`} type="button" className="recipe-slot" style={style} data-recipe-tank={i} aria-label={name} title={name} onClick={() => { select(undefined); pour(i); }} />;
        }}>
          {(slot, entry, style, place, frames) => <button key={`${slot}_${place}`} type="button" className="recipe-slot" style={style}
            data-recipe-slot={place ? undefined : slot} data-tour={place ? undefined : "recipe-" + slot} aria-pressed={selected === slot && !!entry}
            aria-label={entry ? `${slotLabel(slot)} · ${cellName(entry, names)}` : slotLabel(slot)} title={entry ? cellName(entry, names) : slotLabel(slot)}
            onContextMenu={event => { event.preventDefault(); if (entry) { select(slot); pick(slot); } }}
            onClick={() => press(slot)}>
            {entry ? <CellArt cell={entry} frames={frames} /> : null}
          </button>}
        </RecipePicture>
        <p className="recipe-materials">{below(text)}</p>
      </div>
      {error && <small role="alert" className="error">{error}</small>}
      <label className="field">{uiText("ui.recipe.text")}
        <input data-recipe-text key={recipe.id} value={recipe.textKey ? names[recipe.textKey] ?? lang[locale]?.[recipe.textKey] ?? "" : ""}
          placeholder={recipe.textKey && names[recipe.textKey] === undefined && text || below()}
          onChange={event => {
            const textKey = recipe.textKey ?? newKey();
            setNames({ ...names, [textKey]: event.target.value });
            if (!recipe.textKey) change({ ...recipe, textKey });
          }} />
        <small className="field-hint">{uiText(guide ? "ui.guide.captionHint" : "ui.recipe.textHint")}</small></label>
      <div className="recipe-ways" role="group" aria-label={uiText("ui.recipe.ways")}>
        {ways.length > 1 && <>
          <span>{uiText("ui.recipe.ways")}</span>
          {ways.map((_, i) => <button key={i} type="button" data-recipe-way={i} aria-pressed={i === way} onClick={() => showWay(i)}>{i + 1}</button>)}
        </>}
        {ways.length < RECIPE_WAY_LIMIT && <button type="button" data-recipe-add-way onClick={() => { change(withWays(recipe, [...ways, shown.inputs])); showWay(ways.length); }}>
          {ways.length > 1 ? "+" : "+ " + uiText("ui.recipe.addWay")}</button>}
        {ways.length > 1 && <button type="button" data-recipe-remove-way onClick={() => { change(withWays(recipe, ways.filter((_, i) => i !== way))); showWay(Math.max(0, way - 1)); }}>{uiText("ui.recipe.removeWay")}</button>}
      </div>
      {brush && <div className="recipe-brush" role="status">
        <span>{uiText("ui.recipe.brush").replace("{item}", () => cellName(brush))}</span>
        <button type="button" className="ghost" onClick={() => setBrush(undefined)}>{uiText("ui.recipe.stop")}</button>
      </div>}
      {cell && selected !== undefined && <div className="recipe-cell">
        <label className="field">{uiText("ui.recipe.name")}
          <input data-recipe-name key={selected} value={cell.textKey ? names[cell.textKey] ?? lang[locale]?.[cell.textKey] ?? "" : ""}
            placeholder={(cell.textKey && resolveProjectText(lang, locale, cell.textKey).value) || describe(itemKey(cell.items[0])).name}
            maxLength={64} onChange={event => rename(event.target.value)} />
        </label>
        {isPotion(cell.items[0].itemId) && <label className="field">{uiText("ui.recipe.potion")}
          <MiddleSelect data-recipe-potion value={cell.items[0].potion ?? ""} onChange={event => {
            const [{ itemId }, ...others] = cell.items;
            const potion = event.target.value;
            changeShown(withCell(shown, selected, { ...cell, items: [potion ? { itemId, potion } : { itemId }, ...others] }, stations));
          }}>
            <option value="">{describe(cell.items[0].itemId).name}</option>
            {potionTypes.map(type => <option key={type} value={type}>{describe(`${cell.items[0].itemId}@${type}`).name}</option>)}
          </MiddleSelect></label>}
        <button type="button" data-recipe-change onClick={() => pick(selected)}>{uiText("ui.recipe.changeItem")}</button>
        <button type="button" className="ghost" data-recipe-clear onClick={() => { changeShown(withCell(shown, selected, null, stations)); setBrush(undefined); }}>{uiText("ui.clear")}</button>
      </div>}
      {recipe.station === "crafting" && <label className="modal-check"><input type="checkbox" checked={!!recipe.shapeless}
        onChange={event => {
          const { shapeless: _shapeless, ...rest } = recipe;
          change(event.target.checked ? { ...rest, shapeless: true } : rest);
        }} />{uiText("ui.recipe.shapeless")}</label>}
    </div>
  </Modal>
  {building && <StationDialog station={building === "new" ? undefined : building} onClose={() => build(undefined)} onSaved={stationSaved} onDeleted={stationDeleted} />}
  {pouring !== undefined && (() => {
    const fluid = recipe.fluids?.[pouring];
    return <FluidDialog value={fluid ?? undefined} name={fluid ? fluidText({ picture: fluid.picture }, locale as SiteLocale, ownText(fluid, lang, locale, names)) : ""}
      url={fluid ? fluidUrl(fluid.picture, { ...backgroundUrls, ...urls }) : undefined} onSave={next => void setFluid(next)} onClose={() => pour(undefined)}
      onClear={fluid ? () => { change(withFluid(recipe, pouring, null, stations)); pour(undefined); } : undefined} />;
  })()}
  {listed && <RecipeSourceDialog quest={quest} onClose={() => setListed(false)} onPick={fill} />}
  {picking !== undefined && <ResourcePicker onClose={() => pick(undefined)}
    target={{ kind: "item", id: targetItems[0] ?? "", alternatives: targetItems.slice(1), selectionLimit: RECIPE_CELL_LIMIT, count: target?.count ?? 1 }}
    onCommit={(id, amount, alternatives) => {
      const count = Math.min(64, Number(amount) || 1);
      const next: RecipeCell = {
        items: [id, ...(alternatives ?? [])].map(itemId => target?.items.find(item => item.itemId === itemId) ?? { itemId }), ...(count > 1 ? { count } : {}),
        // A name written for one item does not fit another.
        ...(target?.textKey && targetItems[0] === id ? { textKey: target.textKey } : {}),
      };
      changeShown(withCell(shown, picking, next, stations));
      select(picking);
      const { textKey: _textKey, ...plain } = next;
      setBrush(isOutput(picking) ? undefined : plain);
    }} />}
  </>;
}

/** The recipe list in the properties panel, for quests and bounties. */
export function RecipeList({ owner }: { owner: RecipeOwner }) {
  const recipes = owner.quest.recipes ?? [];
  /** Four recipes alone never needed a word about it. */
  const full = allStructures(owner.quest).length > 0 && pictureCount(owner.quest) >= PICTURE_LIMIT;
  const [open, setOpen] = useState<number | "new">();
  const cellName = useCellName();
  const stationName = useStationName();
  const { lang, locale, backgroundUrls, config: { stations } } = useEditor();
  const fluidTexts = useFluidTexts();
  const made = (recipe: Recipe) => recipe.output ? undefined : recipeFluids(recipe, stations, true)[0];
  const save = (next: Recipe[]) => owner.save(next, {});
  const move = (index: number, by: number) => {
    const list = [...recipes];
    const [moved] = list.splice(index, 1);
    list.splice(index + by, 0, moved);
    save(list);
  };
  return <div className="recipe-list" data-tour="recipe-list">
    {recipes.map((recipe, i) => <div key={recipe.id} className="recipe-row" data-recipe-row={i}>
      <button type="button" className="recipe-open" onClick={() => setOpen(i)}>
        <span className="recipe-row-art">{made(recipe) ? <img className="recipe-row-fluid" alt="" src={fluidUrl(made(recipe)!.picture, backgroundUrls)} /> : <CellArt cell={recipe.output} />}</span>
        <span><strong>{recipe.output ? cellName(recipe.output) : made(recipe) && fluidText({ picture: made(recipe)!.picture }, locale as SiteLocale, ownText(made(recipe)!, lang, locale)) || uiText("ui.recipe.number").replace("{n}", String(i + 1))}</strong>
          <small>{stationName(recipe)}{" · "}{recipeMaterialsText(recipe, locale, cell => cellName(cell), recipe.textKey && resolveProjectText(lang, locale, recipe.textKey).value, fluidTexts(recipe))}</small></span>
      </button>
      <button type="button" className="ghost" disabled={!i} aria-label={uiText("ui.moveUp")} title={uiText("ui.moveUp")} onClick={() => move(i, -1)}>↑</button>
      <button type="button" className="ghost" disabled={i === recipes.length - 1} aria-label={uiText("ui.moveDown")} title={uiText("ui.moveDown")} onClick={() => move(i, 1)}>↓</button>
      <button type="button" className="ghost" aria-label={uiText("ui.delete")} title={uiText("ui.delete")} onClick={() => save(recipes.filter(entry => entry !== recipe))}>×</button>
    </div>)}
    {(recipes.length < RECIPE_LIMIT || full) && <button type="button" data-recipe-new data-tour="recipe-new" disabled={full} onClick={() => setOpen("new")}>+ {uiText("ui.recipe.add")}</button>}
    {full && <small className="field-hint">{uiText("ui.structures.full").replace("{max}", String(PICTURE_LIMIT))}</small>}
    <StationManagerButton className="ghost" />
    {open !== undefined && <RecipeDialog owner={owner} start={open} onClose={() => setOpen(undefined)} />}
  </div>;
}
