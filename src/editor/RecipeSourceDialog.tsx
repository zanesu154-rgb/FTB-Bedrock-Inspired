import { useEffect, useMemo, useState } from "react";
import { recipeMaterialsText } from "../export/recipeText";
import { message } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import type { Quest, RecipeCell } from "../schema/quest";
import { conditionTargets } from "../schema/anyOf";
import { useEditor } from "../store/editorStore";
import { loadModule } from "../ui/loadModule";
import { Modal } from "../ui/Modal";
import { uiText } from "../ui/siteLanguage";
import { CellArt, useItemDescription } from "./RecipePicture";
import { potionName, unpackRecipe, type PotionNames, type SourceCell, type SourceRecipe } from "./recipeSource";

type Row = { recipe: SourceRecipe; group: string };
const PAGE = 60;

/** Recipes of the game and of imported packs, found by what they make. Items the quest asks for come first. */
export function RecipeSourceDialog({ quest, onPick, onClose }: { quest: Quest; onPick: (recipe: SourceRecipe, potions: PotionNames) => void; onClose: () => void }) {
  const { packCatalog, locale } = useEditor();
  const describe = useItemDescription();
  const [vanilla, setVanilla] = useState<{ recipes: string[]; potions: PotionNames }>();
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => {
    let active = true;
    loadModule(import("./vanillaRecipes.generated.json")).then(data => { if (active) setVanilla(data.default); }, () => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  const rows = useMemo(() => {
    const wanted = new Set(quest.conditions.flatMap(conditionTargets));
    const all = [...packCatalog.packs.map(pack => ({ group: pack.name, lines: pack.recipes ?? [] })),
      { group: "", lines: vanilla?.recipes ?? [] }].flatMap(({ group, lines }) => lines.flatMap((line): Row[] => {
      const recipe = unpackRecipe(line);
      return recipe ? [{ recipe, group: group || uiText("ui.recipe.vanilla") }] : [];
    }));
    const suggested = all.filter(row => row.recipe.output.items.some(item => wanted.has(item.itemId)));
    return [...suggested.map(row => ({ ...row, group: uiText("ui.recipe.suggested") })), ...all.filter(row => !suggested.includes(row))];
  }, [packCatalog, vanilla, quest]);
  const potions = vanilla?.potions ?? {};
  const names = new Map<string, string>();
  const itemName = (id: string) => {
    let name = names.get(id);
    if (name === undefined) names.set(id, name = describe(id).name);
    return name;
  };
  const cellName = (cell: RecipeCell) => {
    const { potion } = cell as SourceCell;
    return (potion && potionName(potion, potions, locale, text => message(locale as SiteLocale, "ui.recipe.longPotion", { potion: text }))) || itemName(cell.items[0].itemId);
  };
  const needle = query.trim().toLowerCase().replaceAll("_", " ");
  const matches = !needle ? rows : rows.filter(({ recipe: { output } }) =>
    [cellName(output), ...output.items.map(item => item.itemId)].some(text => text.toLowerCase().replaceAll("_", " ").includes(needle)));
  const outdated = packCatalog.packs.filter(pack => !pack.recipes && Object.values(pack.resources).some(entry => entry.kind === "item" || entry.kind === "block"));
  return <Modal title={uiText("ui.recipe.fromList")} onClose={onClose} onSubmit={() => {}} footer={null}>
    <label className="field">{uiText("ui.recipe.search")}
      <input data-recipe-search autoFocus value={query} onChange={event => { setQuery(event.target.value); setLimit(PAGE); }} /></label>
    {failed && <p role="alert">{uiText("ui.recipe.loadFailed")}</p>}
    {outdated.length > 0 && <small className="field-hint">{uiText("ui.recipe.reimport").replace("{packs}", () => outdated.map(pack => pack.name).join(" · "))}</small>}
    <div className="recipe-sources">
      {matches.slice(0, limit).map(({ recipe, group }, i) => {
        const { output } = recipe;
        return <div key={i}>
          {group !== matches[i - 1]?.group && <h3>{group}</h3>}
          <button type="button" className="recipe-open" data-recipe-source={output.items[0].itemId} onClick={() => { onPick(recipe, potions); onClose(); }}>
            <span className="recipe-row-art"><CellArt cell={output} /></span>
            <span><strong>{cellName(output)}</strong>
              <small>{uiText("ui.recipe.station." + recipe.station)}{" · "}{recipeMaterialsText({ ...recipe, id: "" }, locale as SiteLocale, cellName)}</small></span>
          </button>
        </div>;
      })}
      {!matches.length && (vanilla || failed) && <p>{uiText("ui.recipe.none")}</p>}
      {matches.length > limit && <button type="button" className="ghost" onClick={() => setLimit(limit + PAGE)}>{uiText("ui.showMore")}</button>}
    </div>
  </Modal>;
}
