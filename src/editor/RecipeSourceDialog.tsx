import { useEffect, useMemo, useState } from "react";
import { recipeMaterialsText } from "../export/recipeText";
import { message } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import type { Quest } from "../schema/quest";
import { conditionTargets } from "../schema/anyOf";
import { cellItems, RECIPE_WAY_LIMIT } from "../schema/recipe";
import { useEditor } from "../store/editorStore";
import { loadModule } from "../ui/loadModule";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { CellArt, useItemDescription } from "./RecipePicture";
import { unpackRecipe, wayGroup, type SourceRecipe } from "./recipeSource";

type Way = { recipe: SourceRecipe; source: string };
type Entry = { key: string; heading: string; ways: Way[] };
const PAGE = 60;

/** Recipes of the game and of imported packs, one row per result. Items the quest asks for come first. */
export function RecipeSourceDialog({ quest, onPick, onClose }: { quest: Pick<Quest, "conditions">; onPick: (recipes: SourceRecipe[]) => void; onClose: () => void }) {
  const { packCatalog, locale, siteLocale } = useEditor();
  const describe = useItemDescription();
  const [vanilla, setVanilla] = useState<string[]>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [opened, setOpened] = useState<string>();
  const [chosen, setChosen] = useState<SourceRecipe[]>([]);
  useEffect(() => {
    let active = true;
    loadModule(import("./vanillaRecipes.generated.json")).then(data => { if (active) setVanilla(data.default.recipes); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  const entries = useMemo(() => {
    const wanted = new Set(quest.conditions.flatMap(conditionTargets));
    const results = new Map<string, Entry>();
    for (const { source, lines } of [...packCatalog.packs.map(pack => ({ source: pack.name, lines: pack.recipes ?? [] })),
      { source: uiText("ui.recipe.vanilla"), lines: vanilla ?? [] }]) for (const line of lines) {
      const recipe = unpackRecipe(line);
      if (!recipe) continue;
      const key = cellItems(recipe.output).join("|");
      const entry = results.get(key);
      if (entry) entry.ways.push({ recipe, source });
      else results.set(key, { key, ways: [{ recipe, source }],
        heading: recipe.output.items.some(item => wanted.has(item.itemId)) ? uiText("ui.recipe.suggested") : source });
    }
    const suggested = (entry: Entry) => entry.heading === uiText("ui.recipe.suggested");
    return [...results.values()].sort((a, b) => Number(suggested(b)) - Number(suggested(a)));
  }, [packCatalog, vanilla, quest]);
  const names = new Map<string, string>();
  const nameOf = (key: string) => {
    let name = names.get(key);
    if (name === undefined) names.set(key, name = describe(key).name);
    return name;
  };
  const cellName = (cell: { items: SourceRecipe["output"]["items"] }) => nameOf(cellItems(cell)[0]);
  const materials = (recipe: SourceRecipe) => recipeMaterialsText({ ...recipe, id: "" }, locale as SiteLocale, cellName);
  const station = (recipe: SourceRecipe) => uiText("ui.recipe.station." + recipe.station);
  const pick = (recipes: SourceRecipe[]) => { onPick(recipes); onClose(); };

  const entry = entries.find(row => row.key === opened);
  if (entry) {
    const groups = new Map<string, Way[]>();
    for (const way of entry.ways) groups.set(wayGroup(way.recipe), [...groups.get(wayGroup(way.recipe)) ?? [], way]);
    const group = chosen.length ? wayGroup(chosen[0]) : undefined;
    const sources = new Set(entry.ways.map(way => way.source));
    return <Modal title={cellName(entry.ways[0].recipe.output)} onClose={onClose} onSubmit={() => { if (chosen.length) pick(chosen); }} footer={<>
      <button type="button" className="ghost" data-recipe-back onClick={() => setOpened(undefined)}>{uiText("ui.back")}</button>
      <button className="primary" disabled={!chosen.length}>{uiText("ui.confirm")}{chosen.length > 1 ? ` (${chosen.length})` : ""}</button></>}>
      <small className="field-hint">{uiText("ui.recipe.chooseWays").replace("{max}", String(RECIPE_WAY_LIMIT))}</small>
      <div className="recipe-sources" data-recipe-ways>
        {[...groups].map(([id, ways]) => {
          const [{ recipe }] = ways;
          return <div key={id}>
            <h3><span>{station(recipe)}{recipe.shapeless ? " · " + uiText("ui.recipe.shapeless") : ""}{recipe.output.count ? ` · ×${recipe.output.count}` : ""}</span>
              {ways.length > 1 && <button type="button" className="ghost" data-recipe-select-all onClick={() => setChosen(ways.slice(0, RECIPE_WAY_LIMIT).map(way => way.recipe))}>{uiText("ui.recipe.selectAll")}</button>}</h3>
            {ways.map((way, i) => {
              const checked = chosen.includes(way.recipe);
              return <label key={i} className="recipe-way"><input type="checkbox" checked={checked}
                disabled={!checked && group === id && chosen.length >= RECIPE_WAY_LIMIT}
                // A way of another station starts a new choice.
                onChange={() => setChosen(checked ? chosen.filter(other => other !== way.recipe) : group === id ? [...chosen, way.recipe] : [way.recipe])} />
                <span className="recipe-row-art"><CellArt cell={way.recipe.inputs.find(Boolean) ?? null} /></span>
                <span>{materials(way.recipe)}{sources.size > 1 && <small>{way.source}</small>}</span></label>;
            })}
          </div>;
        })}
      </div>
    </Modal>;
  }

  const needle = query.trim().toLowerCase().replaceAll("_", " ");
  const matches = !needle ? entries : entries.filter(({ ways: [{ recipe: { output } }] }) =>
    cellItems(output).some(key => [nameOf(key), key].some(text => text.toLowerCase().replaceAll("_", " ").includes(needle))));
  const outdated = packCatalog.packs.filter(pack => !pack.recipes && Object.values(pack.resources).some(row => row.kind === "item" || row.kind === "block"));
  return <Modal title={uiText("ui.recipe.fromList")} onClose={onClose} onSubmit={() => {}} footer={null}>
    <label className="field">{uiText("ui.recipe.search")}
      <input data-recipe-search autoFocus value={query} onChange={event => { setQuery(event.target.value); setLimit(PAGE); }} /></label>
    {failed && <p role="alert">{uiText("ui.recipe.loadFailed")}</p>}
    {outdated.length > 0 && <small className="field-hint">{uiText("ui.recipe.reimport").replace("{packs}", () => outdated.map(pack => pack.name).join(" · "))}</small>}
    <div className="recipe-sources">
      {matches.slice(0, limit).map(({ key, heading, ways }, i) => {
        const [{ recipe }] = ways;
        return <div key={key}>
          {heading !== matches[i - 1]?.heading && <h3>{heading}</h3>}
          <button type="button" className="recipe-open" data-recipe-source={key} onClick={() => {
            if (ways.length === 1) return pick([recipe]);
            setChosen([]);
            setOpened(key);
          }}>
            <span className="recipe-row-art"><CellArt cell={ways.length > 1 ? { items: recipe.output.items } : recipe.output} /></span>
            <span><strong>{cellName(recipe.output)}</strong>
              <small>{[...new Set(ways.map(way => station(way.recipe)))].join(message(siteLocale, "validation.separator"))}{" · "}
                {ways.length > 1 ? uiText("ui.recipe.wayCount").replace("{n}", String(ways.length)) : materials(recipe)}</small></span>
            {ways.length > 1 && <b aria-hidden="true">›</b>}
          </button>
        </div>;
      })}
      {!matches.length && (vanilla || failed) && <p>{uiText("ui.recipe.none")}</p>}
      {matches.length > limit && <button type="button" className="ghost" onClick={() => setLimit(limit + PAGE)}>{uiText("ui.showMore")}</button>}
    </div>
  </Modal>;
}
