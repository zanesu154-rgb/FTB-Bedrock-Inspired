import type { UiControl } from "./jsonUi";

// Mojang/bedrock-samples 8f675ac, ui_common.json:4335–4355.
// Both mouse and touch use scroll_background_and_viewport. Its viewport
// and the scrolling_content instance each explicitly add one layer.
const NATIVE_SCROLL_LAYER = 1 + 1;

/** Relative layer of the page panel inside the viewport, including the scrolling template. */
export function pagePanelLayer(scrolling: boolean, native = true) {
  return scrolling ? 2 + (native ? NATIVE_SCROLL_LAYER : 0) : 1;
}

/** Include the native scrolling template's content ancestry when it is available. */
export function cumulativeUiLayer(path: readonly UiControl[], nativeContentPath?: readonly UiControl[]): number {
  return path.reduce((total, control) => total + (control.layer ?? 0) +
    (typeof control.$scrolling_content === "string" ? nativeContentPath?.reduce((sum, node) => sum + (node.layer ?? 0), 0) ?? NATIVE_SCROLL_LAYER : 0), 0);
}

type Group = Record<string, UiControl>;
/** Details and dialogs start here or higher, above all pages. Only one of them is open at a time. */
const WINDOWS = 400;
/** The track and thumb of the native scrolling template, above the control that uses it. */
const NATIVE_SCROLL_TOP = 10;

/**
 * The game does not draw blocks from about layer 100 on (measured on a phone: 59 works, 105 does not), and details
 * stand at 420. The pages below use far fewer layers than that, so number theirs without gaps and put the windows
 * right above. What covers what stays the same.
 */
export function compactLayers(controls: readonly Group[], contents: Readonly<Group>): { controls: Group[]; contents: Group } {
  const layerOf = (control: UiControl) => control.layer ?? 0;
  const contentOf = (control: UiControl) => typeof control.$scrolling_content === "string" ? control.$scrolling_content.replace(/^chest\./, "") : undefined;
  const isWindow = (control: UiControl) => layerOf(control) >= WINDOWS;
  /** Rows of chapter lists take everything but their place from a template. */
  const templateOf = (key: string) => /@chest\.(.+)$/.exec(key)?.[1] ?? "";
  const used = new Set<number>([0]);
  const collect = (key: string, control: UiControl, base: number) => {
    const template = contents[templateOf(key)], content = contents[contentOf(control) ?? ""];
    if (template) collect("", template, base);
    const layer = base + layerOf(template && control.layer === undefined ? template : control);
    used.add(layer);
    if (content) collect("", content, layer + NATIVE_SCROLL_LAYER);
    for (const group of control.controls ?? []) for (const [name, child] of Object.entries(group)) collect(name, child, layer);
  };
  const entries = controls.flatMap(group => Object.entries(group));
  for (const [key, control] of entries) if (!isWindow(control)) collect(key, control, 0);
  const rank = new Map([...used].sort((a, b) => a - b).map((layer, index) => [layer, index]));
  let top = rank.size;
  const moved: Group = {}, from = new Map<string, string>();
  const shared = (name: string, base: number, parent: number) => {
    const place = `${base} ${parent}`;
    if (from.has(name) && from.get(name) !== place) throw Error(`${name}: ${from.get(name)}, ${place}`);
    from.set(name, place);
    moved[name] ??= move("", contents[name], base, parent);
  };
  const move = (key: string, control: UiControl, base: number, parent: number): UiControl => {
    const name = contentOf(control), template = templateOf(key), inherits = !!contents[template] && control.layer === undefined;
    if (contents[template]) shared(template, base, parent);
    const layer = base + layerOf(inherits ? contents[template] : control), next = rank.get(layer)!;
    if (name && contents[name]) {
      top = Math.max(top, next + NATIVE_SCROLL_TOP + 1);
      shared(name, layer + NATIVE_SCROLL_LAYER, next + NATIVE_SCROLL_LAYER);
    }
    return { ...control, ...(inherits || next === parent && control.layer === undefined ? {} : { layer: next - parent }),
      ...(control.controls ? { controls: control.controls.map(group => Object.fromEntries(Object.entries(group).map(([child, value]) => [child, move(child, value, layer, next)]))) } : {}) };
  };
  const each = (change: (control: UiControl, key: string) => UiControl) => (group: Group) => Object.fromEntries(Object.entries(group).map(([key, control]) => [key, change(control, key)]));
  const pages = controls.map(each((control, key) => isWindow(control) ? control : move(key, control, 0, 0)));
  return { controls: pages.map(each(control => isWindow(control) ? { ...control, layer: top } : control)), contents: { ...contents, ...moved } };
}
