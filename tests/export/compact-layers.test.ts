import { expect, it } from "vitest";
import type { UiControl } from "../../src/export/jsonUi";
import { compactLayers } from "../../src/export/uiLayers";

type Group = Record<string, UiControl>;
const panel = (layer: number | undefined, controls: Group[] = [], extra: object = {}): UiControl => ({ type: "panel", ...(layer === undefined ? {} : { layer }), controls, ...extra });
/** Every control with its total layer, templates and scrolled content included. */
function totals(controls: Group[], contents: Group, base = 0, out = new Map<string, number>()) {
  for (const group of controls) for (const [key, control] of Object.entries(group)) {
    const template = contents[/@chest\.(.+)$/.exec(key)?.[1] ?? ""], content = contents[String(control.$scrolling_content ?? "").replace("chest.", "")];
    const layer = base + (control.layer ?? template?.layer ?? 0);
    out.set(key, layer);
    totals([...(control.controls ?? []), ...(template?.controls ?? [])], contents, layer, out);
    if (content) totals([{ [`${key}/content`]: content }], contents, layer + 2, out);
  }
  return out;
}

it("closes the gaps between layers and keeps what covers what", () => {
  const contents = { rows: panel(undefined, [{ "row@chest.tpl": { offset: [0, 0] } }]), tpl: panel(3, [{ label: panel(4) }]) };
  const screen: Group[] = [
    { page: panel(2, [{ node: panel(5, [{ frame: panel(undefined) }, { glow: panel(9) }]) }, { tip: panel(80) }]) },
    { drawer: panel(340, [{ list: panel(30, [], { $scrolling_content: "chest.rows" }) }]) },
    { detail: panel(420, [{ dialog: panel(80) }]) }, { modal: panel(400, [{ text: panel(6) }]) },
  ];
  const before = totals(screen, contents), saved = JSON.stringify([screen, contents]);
  const compact = compactLayers(screen, contents), after = totals(compact.controls, compact.contents);
  expect(JSON.stringify([screen, contents])).toBe(saved);
  const pages = [...before].filter(([, layer]) => layer < 400), names = pages.map(([name]) => name);
  expect(names).toHaveLength(10);
  for (const a of names) for (const b of names) expect(Math.sign(after.get(a)! - after.get(b)!), `${a} ${b}`).toBe(Math.sign(before.get(a)! - before.get(b)!));
  const highest = Math.max(...names.map(name => after.get(name)!)), detail = after.get("detail")!;
  // The thumb of the native scrollbar stays below the window as well.
  expect(detail).toBeGreaterThan(Math.max(highest, after.get("list")! + 10));
  expect(detail).toBeLessThan(30);
  expect(after.get("modal")).toBe(detail);
  expect(after.get("dialog")).toBe(detail + 80);
  expect(after.get("text")).toBe(detail + 6);
});
