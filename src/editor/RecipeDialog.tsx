import { useState } from "react";
import { recipeMaterialsText } from "../export/recipeText";
import type { LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import { recipeStations, type Quest, type Recipe, type RecipeCell, type Station } from "../schema/quest";
import { moveCells, STATION_LIMIT, type SlotMoves } from "../schema/station";
import { isPotion, potionTypes } from "../schema/potions";
import { blankRecipe, cellAt, itemKey, isOutput, layoutOf, sameStation, type StationRef, RECIPE_CELL_LIMIT, RECIPE_LIMIT, RECIPE_WAY_LIMIT, recipeCells, recipeWays, singleWay, stationLayouts, withCell, withStation, withWays, type CellSlot } from "../schema/recipe";
import { MiddleSelect } from "../ui/MiddleSelect";
import { useEditor } from "../store/editorStore";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { CellArt, RecipePicture, useCellName, useItemDescription } from "./RecipePicture";
import { fromSources, type SourceRecipe } from "./recipeSource";
import { RecipeSourceDialog } from "./RecipeSourceDialog";
import { StationDialog } from "./StationDialog";
import { ResourceArt, ResourcePicker } from "./ResourcePicker";

export type SaveRecipes = (recipes: Recipe[], strings: LangPack) => void;
/** What the recipe window edits: a quest or a bounty. New texts go under the namespace. */
export type RecipeOwner = { quest: Quest; namespace: string; save: SaveRecipes };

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

function pictureScale(width: number) {
  return Math.min(3, Math.floor((Math.min(window.innerWidth, 540) - 52) / width * 2) / 2);
}

/** All recipes of one quest. Nothing is saved until it is confirmed, so the whole edit is one step to undo. */
export function RecipeDialog({ owner: { quest, namespace, save }, start, onClose }: { owner: RecipeOwner; start: number | "new"; onClose: () => void }) {
  const { lang, locale, config: { stations } } = useEditor();
  const stationName = useStationName();
  const cellName = useCellName();
  const describe = useItemDescription();
  const [recipes, setRecipes] = useState<Recipe[]>(() => {
    const current = quest.recipes ?? [];
    return !current.length || start === "new" && current.length < RECIPE_LIMIT ? [...current, blankRecipe(newId())] : current;
  });
  const [index, setIndex] = useState(start === "new" ? recipes.length - 1 : Math.min(start, recipes.length - 1));
  const [selected, select] = useState<CellSlot>();
  const [picking, pick] = useState<CellSlot>();
  /** The item that goes into the next empty slots. */
  const [brush, setBrush] = useState<RecipeCell>();
  const [names, setNames] = useState<Record<string, string>>({});
  const [listed, setListed] = useState(false);
  /** The station window: a new one, or the one of this recipe. */
  const [building, build] = useState<"new" | Station>();
  /** The 3×3 grids left behind by a station change, so that trying other stations loses nothing. */
  const [grids, setGrids] = useState<Record<string, Recipe["inputs"][]>>({});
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
  const changeStation = (station: StationRef, known: readonly Station[] | undefined = stations, list = recipes) => {
    if (recipe.station === "crafting") setGrids({ ...grids, [recipe.id]: ways });
    const current = list[index];
    const next = withStation(current, station, known);
    const changed = station.station === "crafting" && grids[recipe.id] && current.station !== "crafting" ? withWays(next, grids[recipe.id]) : next;
    setRecipes(list.map((entry, i) => i === index ? changed : entry));
    select(undefined);
  };
  const stationSaved = (station: Station, moves: SlotMoves) => {
    const list = recipes.map(entry => moveCells(entry, station.id, moves));
    changeStation({ station: "custom", stationId: station.id }, [...(stations ?? []).filter(entry => entry.id !== station.id), station], list);
    build(undefined);
  };
  const stationDeleted = (id: string) => {
    setRecipes(recipes.map(entry => entry.stationId === id ? withStation(entry, "crafting") : entry));
    select(undefined);
    build(undefined);
  };
  const layout = layoutOf(recipe, stations);
  const cell = selected === undefined || !recipe ? null : cellAt(shown, selected);
  const text = recipe.textKey && (names[recipe.textKey] ?? resolveProjectText(lang, locale, recipe.textKey).value);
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
    setGrids(({ [recipe.id]: _old, ...rest }) => rest);
    showWay(0);
  };
  const submit = () => {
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
    save(recipes.filter(entry => recipeCells(entry).length)
      .map(settle).map(entry => withWays({ ...entry, output: settle(entry.output), ...(entry.moreOutputs ? { moreOutputs: entry.moreOutputs.map(settle) } : {}) }, recipeWays(entry).map(inputs => inputs.map(settle)))), strings as LangPack);
    onClose();
  };
  const target = picking === undefined ? null : cellAt(shown, picking);
  const targetItems = target ? [...new Set(target.items.map(item => item.itemId))] : [];
  return <><Modal title={uiText("ui.recipes")} onClose={onClose} onSubmit={submit} footer={<button className="primary">{uiText("ui.confirm")}</button>}>
    <div className="recipe-dialog" data-recipe-dialog={quest.id}>
      <small className="field-hint">{uiText("ui.recipe.displayOnly")}</small>
      <div className="recipe-tabs">
        {recipes.map((entry, i) => <button key={entry.id} type="button" aria-pressed={i === index} onClick={() => open(i)}>
          {uiText("ui.recipe.number").replace("{n}", String(i + 1))}</button>)}
        {recipes.length < RECIPE_LIMIT && <button type="button" data-recipe-add aria-label={uiText("ui.recipe.add")} title={uiText("ui.recipe.add")} onClick={add}>+</button>}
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
      <div className="recipe-board">
        <RecipePicture recipe={shown} scale={pictureScale(layout.size[0])}>
          {(slot, entry, style, place, frames) => <button key={`${slot}_${place}`} type="button" className="recipe-slot" style={style}
            data-recipe-slot={place ? undefined : slot} aria-pressed={selected === slot && !!entry}
            aria-label={entry ? `${slotLabel(slot)} · ${cellName(entry, names)}` : slotLabel(slot)} title={entry ? cellName(entry, names) : slotLabel(slot)}
            onContextMenu={event => { event.preventDefault(); if (entry) { select(slot); pick(slot); } }}
            onClick={() => press(slot)}>
            {entry ? <CellArt cell={entry} frames={frames} /> : null}
          </button>}
        </RecipePicture>
        <p className="recipe-materials">{recipeMaterialsText(shown, locale, entry => cellName(entry, names), text)}</p>
      </div>
      <label className="field">{uiText("ui.recipe.text")}
        <input data-recipe-text key={recipe.id} value={recipe.textKey ? names[recipe.textKey] ?? lang[locale]?.[recipe.textKey] ?? "" : ""}
          placeholder={recipe.textKey && names[recipe.textKey] === undefined && text || recipeMaterialsText(shown, locale, entry => cellName(entry, names))}
          onChange={event => {
            const textKey = recipe.textKey ?? newKey();
            setNames({ ...names, [textKey]: event.target.value });
            if (!recipe.textKey) change({ ...recipe, textKey });
          }} />
        <small className="field-hint">{uiText("ui.recipe.textHint")}</small></label>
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
  const [open, setOpen] = useState<number | "new">();
  const cellName = useCellName();
  const stationName = useStationName();
  const { lang, locale } = useEditor();
  const save = (next: Recipe[]) => owner.save(next, {});
  const move = (index: number, by: number) => {
    const list = [...recipes];
    const [moved] = list.splice(index, 1);
    list.splice(index + by, 0, moved);
    save(list);
  };
  return <div className="recipe-list">
    {recipes.map((recipe, i) => <div key={recipe.id} className="recipe-row" data-recipe-row={i}>
      <button type="button" className="recipe-open" onClick={() => setOpen(i)}>
        <span className="recipe-row-art"><CellArt cell={recipe.output} /></span>
        <span><strong>{recipe.output ? cellName(recipe.output) : uiText("ui.recipe.number").replace("{n}", String(i + 1))}</strong>
          <small>{stationName(recipe)}{" · "}{recipeMaterialsText(recipe, locale, cell => cellName(cell), recipe.textKey && resolveProjectText(lang, locale, recipe.textKey).value)}</small></span>
      </button>
      <button type="button" className="ghost" disabled={!i} aria-label={uiText("ui.moveUp")} title={uiText("ui.moveUp")} onClick={() => move(i, -1)}>↑</button>
      <button type="button" className="ghost" disabled={i === recipes.length - 1} aria-label={uiText("ui.moveDown")} title={uiText("ui.moveDown")} onClick={() => move(i, 1)}>↓</button>
      <button type="button" className="ghost" aria-label={uiText("ui.delete")} title={uiText("ui.delete")} onClick={() => save(recipes.filter(entry => entry !== recipe))}>×</button>
    </div>)}
    {recipes.length < RECIPE_LIMIT && <button type="button" data-recipe-new onClick={() => setOpen("new")}>+ {uiText("ui.recipe.add")}</button>}
    {open !== undefined && <RecipeDialog owner={owner} start={open} onClose={() => setOpen(undefined)} />}
  </div>;
}
