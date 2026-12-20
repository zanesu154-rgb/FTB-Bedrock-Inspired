import { timeArt, useReleaseArt } from "../releaseArt";
import { ResourceField } from "../ResourcePicker";
import { useEditor } from "../../store/editorStore";
import { resourceName } from "./summaries";
import { whenFieldCount, withWhen } from "../../export/whenText";
import { supportsHeld, type EventWhen } from "../../schema/quest";
import { uiText } from "../../ui/siteLanguage";
import { Field, IntegerField } from "./Field";
import { useFieldIssues } from "./FieldIssues";

const EVENT_TYPES = new Set(["kill", "tame", "breed", "break_block", "place_block", "use_item", "interact_entity"]);

export function supportsWhen(type: string) {
  return EVENT_TYPES.has(type);
}

export function WhenFields({ type, when, field, onChange }: { type: string; when: EventWhen | undefined; field: string; onChange: (when: EventWhen | undefined) => void }) {
  const release = useReleaseArt();
  const issues = useFieldIssues(field);
  const locale = useEditor(state => state.siteLocale);
  const itemNames = useEditor(state => state.itemNames);
  const lang = useEditor(state => state.lang);
  const name = (id: string, type = "item") => resourceName(id, type, { locale, itemNames, lang });
  const current = when ?? {};
  const write = (patch: Partial<EventWhen>) => {
    const next: EventWhen = { ...current, ...patch };
    if (!next.dimension) delete next.dimension;
    if (!next.biome?.length) delete next.biome;
    if (!next.height || (next.height.min === undefined && next.height.max === undefined)) delete next.height;
    if (!next.area) delete next.area;
    if (!next.held || (!next.held.itemIds?.length && !next.held.itemTag && !next.held.empty)) delete next.held;
    if (!next.onBlock?.blockIds.length) delete next.onBlock;
    if (!next.time) delete next.time;
    onChange(whenFieldCount(next) ? next : undefined);
  };
  const held = current.held ?? {};
  const updateHeld = (patch: Partial<typeof held>) => write({ held: { ...held, ...patch } });
  const blocks = type === "use_item";
  const ids = (blocks ? current.onBlock?.blockIds : held.itemIds) ?? [];
  const setIds = (list: string[]) => blocks
    ? write({ onBlock: { ...current.onBlock, blockIds: list } })
    : updateHeld({ itemIds: list.length ? list : undefined });
  const { held: tool, onBlock, ...environment } = current;
  const names = ids.map(id => name(id));
  if (tool?.itemTag) names.push("#" + tool.itemTag);
  if (tool?.empty) names.push(uiText("ui.tool.empty"));
  const summary = [
    names.length && uiText(blocks ? "ui.tool.on" : "ui.tool.held") + (locale === "zh_CN" ? "：" : ": ") + names.join(" / "),
    onBlock?.sneaking && uiText("ui.tool.sneak"),
    withWhen("", environment, locale, (id, kind) => name(id, kind === "dimension" ? "reach_dimension" : "reach_biome"))
      .replace(/^ · /, ""),
  ].filter(Boolean).join(" · ");
  return <details className="when-fields" key={type} open={type === "break_block" || (type === "kill" || type === "tame" || type === "breed")}>
    <summary>{uiText("ui.whereAndWhen")}{summary && <small className="muted"> · {summary}</small>}</summary>
    {(blocks || supportsHeld(type)) && <fieldset>
      <legend>{uiText(blocks ? "ui.tool.on" : "ui.tool.held")}</legend>
      <ResourceField advanced={false} field={field + (blocks ? ".onBlock.blockIds" : ".held.itemIds")}
        target={{ kind: "item", id: ids[0] ?? "", alternatives: ids.slice(1), selectionLimit: 8,
          restriction: blocks ? "nearby_block" : undefined }}
        onCommit={(id, _, others) => setIds([id, ...(others ?? [])])} />
      {ids.map(id => <button type="button" className="ghost" key={id}
        onClick={() => setIds(ids.filter(value => value !== id))}>{id} ×</button>)}
      {blocks ? <label className="field-check"><input type="checkbox" disabled={!ids.length}
        checked={!!current.onBlock?.sneaking} onChange={e => write({ onBlock: { blockIds: ids, sneaking: e.target.checked || undefined } })} />
        <span>{uiText("ui.tool.sneak")}</span></label> : <>
        <Field field={field + ".held.itemTag"} label={uiText("ui.tool.tag")} value={held.itemTag ?? ""}
          onCommit={value => updateHeld({ itemTag: value.trim() || undefined })} />
        <label className="field-check"><input type="checkbox" checked={!!held.empty}
          onChange={e => updateHeld({ empty: e.target.checked || undefined })} /><span>{uiText("ui.tool.empty")}</span></label>
        {type === "kill" && <small className="field-hint">{uiText("ui.tool.kill")}</small>}
      </>}
    </fieldset>}
    <small className="field-hint">{uiText("ui.world.limits")}</small>
    <ResourceField advanced={false} field="when.dimension" target={{ kind: "dimension", id: current.dimension ?? "" }}
      onCommit={id => write({ dimension: id || undefined })} />
    <ResourceField advanced={false} field="when.biome" target={{ kind: "biome", id: current.biome?.[0] ?? "" }}
      onCommit={id => write({ biome: [...new Set([...(current.biome ?? []), id])].slice(0, 8) })} />
    {current.biome?.map(id => <button type="button" className="ghost" key={id} onClick={() => write({ biome: current.biome?.filter(entry => entry !== id) })}>{id} ×</button>)}
    <div className="field">
      <span>{uiText("ui.height")}</span>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px" }}>
        {(["min", "max"] as const).map(edge => <div key={edge}>
          <IntegerField field={field + ".height." + edge} label={uiText(edge === "min" ? "ui.minimum" : "ui.maximum")}
            min={edge === "max" ? current.height?.min : undefined} max={edge === "min" ? current.height?.max : undefined}
            value={String(current.height?.[edge] ?? "")}
            onCommit={value => write({ height: { ...current.height, [edge]: value } })} />
          {current.height?.[edge] !== undefined && <button type="button" className="ghost"
            onClick={() => write({ height: { ...current.height, [edge]: undefined } })}>{uiText("ui.clear")}</button>}
        </div>)}
      </div>
    </div>
    <ResourceField advanced={false} field="when.area" target={{ kind: "dimension", id: current.area?.dimensionId ?? "" }}
      onCommit={id => write({
        area: { dimensionId: id, min: current.area?.min ?? [0, 60, 0], max: current.area?.max ?? [10, 80, 10] },
        dimension: current.dimension ?? id,
      })} />
    {current.area && <>
      {(["min", "max"] as const).map(edge => <div className="field" key={edge}>
        <span>{uiText(edge === "min" ? "ui.minCorner" : "ui.maxCorner")}</span>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "6px" }}>
          {(["X", "Y", "Z"] as const).map((axis, index) => <IntegerField key={axis} label={axis}
            field={field + ".area." + edge + "." + index}
            min={edge === "max" ? current.area!.min[index] : undefined}
            max={edge === "min" ? current.area!.max[index] : undefined} value={String(current.area![edge][index])}
            onCommit={value => {
              const coords: [number, number, number] = [...current.area![edge]];
              coords[index] = value;
              write({ area: { ...current.area!, [edge]: coords } });
            }} />)}
        </div>
      </div>)}
      <button type="button" className="ghost" onClick={() => write({ area: undefined })}>{uiText("ui.clearArea")}</button>
    </>}
    {issues.feedback}
    <div className="segments" role="group" aria-label={uiText("ui.time")}>
      {([[undefined, "ui.anyTime"], ["day", "ui.day2"], ["night", "ui.night"]] as const).map(([id, label]) => (
        <button type="button" key={label} aria-pressed={(current.time ?? undefined) === id} onClick={() => write({ time: id })}>
          {id && <TimeMark time={id} src={timeArt(release, id)} />}
          {uiText(label)}
        </button>
      ))}
    </div>
  </details>;
}

function TimeMark({ time, src }: { time: "day" | "night"; src?: string }) {
  return src ? <img src={src} alt="" width={16} height={16} data-time-icon={time} /> : <span data-time-icon={time} />;
}
