import { representativeTextures, spawnEggTextures } from "../schema/conditionArt";
import { controlRect } from "../editor/uiLayout";
import { normalizeNineSlice, pngSize } from "../editor/nineSlice";
import { VANILLA_ICONS, LOGICAL_VANILLA } from "../skin/vanilla-icons";
import { DETAIL_TOKEN } from "./contract";
import { slotVisibility, type UiControl } from "./jsonUi";

const LAYOUTS = "Quests_RP/ui/tzgq/layouts.json";
const SERVER_FORM = "Quests_RP/ui/server_form.json";
const UI_DEFS = "Quests_RP/ui/_ui_defs.json";
const VANILLA_CONTROLS = new Set([
  "common.empty_panel", "common_buttons.light_text_button", "common_dialogs.main_panel_no_buttons",
  "common_dialogs.standard_title_label", "server_form.long_form_panel",
]);
const TYPES = new Set(["panel", "collection_panel", "label", "image", "button"]);
const VANILLA_TEXTURES = new Set([...Object.values(representativeTextures), ...Object.values(spawnEggTextures), ...Object.values(VANILLA_ICONS), ...Object.values(LOGICAL_VANILLA)]);

export type LayoutIndex = Record<string, Record<string, Record<string, { token: string; actions: unknown[]; edges: unknown[]; detailStart?: number; details?: Record<string, string> }>>>;

export function checkJsonUi(files: Map<string, Uint8Array>, layouts: LayoutIndex | undefined): string[] {
  const errors: string[] = [];
  const read = (path: string) => {
    try {
      const bytes = files.get(path);
      if (!bytes) throw new Error("文件不存在");
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (error) {
      errors.push(`${path}：${error instanceof Error ? error.message : error}`);
      return undefined;
    }
  };
  const definitions = read(UI_DEFS);
  if (!Array.isArray(definitions?.ui_defs) || definitions.ui_defs.filter((name: unknown) => name === "ui/tzgq/layouts.json").length !== 1) {
    errors.push(`${UI_DEFS}：ui/tzgq/layouts.json 必须登记一次`);
  }
  const ui = read(LAYOUTS);
  const server = read(SERVER_FORM);
  if (!ui || !server) return errors;
  if (ui.namespace !== "tzgq_ui") errors.push(`${LAYOUTS}：namespace 必须是 tzgq_ui`);
  if (server.namespace !== "server_form") errors.push(`${SERVER_FORM}：namespace 必须是 server_form`);

  const known = new Map<string, { file: string; control: UiControl }>();
  for (const [file, doc] of [[LAYOUTS, ui], [SERVER_FORM, server]] as const) {
    for (const [key, value] of Object.entries(doc)) {
      if (key !== "namespace" && value && typeof value === "object") {
        known.set(`${doc.namespace}.${key.split("@")[0]}`, { file, control: value as UiControl });
      }
    }
  }
  const visited = new Set<string>();
  const ancestry = new Set<string>();
  const inspectReference = (reference: unknown, at: string) => {
    if (typeof reference !== "string") return;
    const id = reference.replace(/^@/, "");
    if (known.has(id)) visit(id, at);
    else if (!VANILLA_CONTROLS.has(id)) errors.push(`${at}：未定义的控件引用 ${id}`);
  };
  const checkTexture = (value: string, at: string) => {
    const file = `Quests_RP/${value}.png`;
    if (!files.has(file) && !VANILLA_TEXTURES.has(value)) errors.push(`${at}：贴图 ${value} 不存在或大小写不一致`);
  };
  function inspect(key: string, control: UiControl, file: string, ancestor?: ReturnType<typeof controlRect>) {
    const at = `${file} / ${key}`;
    if ("collection_index" in control) errors.push(`${at}：不支持控件属性 collection_index`);
    if ("collection_name" in control && (!control.factory || control.type !== "collection_panel")) {
      errors.push(`${at}：collection_name 必须放在集合工厂控件上`);
    }
    if (control.type && !TYPES.has(control.type)) errors.push(`${at}：不支持的控件类型 ${control.type}`);
    if (key.includes("@")) inspectReference(key.split("@").at(-1), at);
    for (const name of ["$child_control", "$title_panel", "$button_type_panel", "ref"]) inspectReference(control[name], at);
    for (const target of Object.values(control.factory?.control_ids ?? {})) inspectReference(target, at);
    for (const [name, value] of Object.entries(control)) {
      if (typeof value === "string" && (value.startsWith("textures/") || name === "texture" || name.endsWith("_button_texture"))) {
        checkTexture(value, `${at}.${name}`);
      }
    }
    for (const binding of control.bindings ?? []) {
      for (const match of binding.source_property_name?.matchAll(/'(textures\/[^']+)'/g) ?? []) {
        checkTexture(match[1], `${at}.bindings`);
      }
    }
    let rect = ancestor;
    if (ancestor || control.size?.every((value) => typeof value === "number")) {
      try {
        rect = controlRect(ancestor ?? { x: 0, y: 0, width: 0, height: 0 }, control);
        if (!(rect.width > 0 && rect.height > 0)) errors.push(`${at}：控件尺寸必须大于零`);
      } catch (error) {
        errors.push(`${at}：${error instanceof Error ? error.message : error}`);
      }
    }
    const siblings = new Set((control.controls ?? []).flatMap((group) => Object.keys(group).map((name) => name.split("@")[0])));
    for (const group of control.controls ?? []) for (const [name, child] of Object.entries(group)) {
      for (const binding of child.bindings ?? []) {
        if (binding.resolve_sibling_scope && binding.source_control_name && !siblings.has(binding.source_control_name)) {
          errors.push(`${at}/${name}：找不到同级绑定源 ${binding.source_control_name}`);
        }
      }
      inspect(`${key}/${name}`, child, file, rect);
    }
  }
  function visit(id: string, at: string) {
    if (ancestry.has(id)) { errors.push(`${at}：控件循环引用 ${id}`); return; }
    if (visited.has(id)) return;
    ancestry.add(id);
    const entry = known.get(id)!;
    inspect(id, entry.control, entry.file);
    ancestry.delete(id);
    visited.add(id);
  }
  for (const id of known.keys()) visit(id, id);

  for (const path of files.keys()) {
    if (!path.startsWith("Quests_RP/textures/") || !path.endsWith(".json") || path.endsWith("/item_texture.json")) continue;
    const meta = read(path);
    if (!meta || !("nineslice_size" in Object(meta))) {
      if (path.startsWith("Quests_RP/textures/tzgq/")) errors.push(`${path}：缺少 nineslice_size`);
      continue;
    }
    try {
      const png = files.get(path.replace(/\.json$/, ".png"));
      if (!png) throw new Error("缺少同名 PNG");
      normalizeNineSlice(meta, pngSize(png));
    } catch (error) {
      errors.push(`${path}：${error instanceof Error ? error.message : error}`);
    }
  }

  const routes = server.long_form?.controls?.flatMap((group: Record<string, UiControl>) => Object.entries(group)) as [string, UiControl][] | undefined;
  const checkRoute = (id: string, token: string) => {
    const reference = `@tzgq_ui.${id}`;
    const matches = (routes ?? []).filter(([, control]) => control.bindings?.some((binding) =>
      binding.target_property_name === "#visible" && binding.source_property_name === `(#title_text = '${token}')`));
    if (matches.length !== 1 || !matches[0][0].endsWith(reference) ||
        !matches[0][1].bindings?.some((binding) => binding.binding_name === "#title_text")) {
      errors.push(`${SERVER_FORM} / long_form：${token} 缺少唯一的可见控件 ${id}`);
    }
    const fallback = (routes ?? []).find(([key]) => key === "long_form@common_dialogs.main_panel_no_buttons")?.[1];
    if (!fallback?.bindings?.some((binding) => binding.target_property_name === "#visible" &&
      binding.source_property_name?.startsWith("(not ") && binding.source_property_name.includes(`(#title_text = '${token}')`))) {
      errors.push(`${SERVER_FORM} / long_form：${token} 未登记在默认表单排除条件`);
    }
  };
  checkRoute("tzgq_starter_detail", DETAIL_TOKEN);
  if (layouts) for (const chapters of Object.values(layouts)) for (const pages of Object.values(chapters)) {
    for (const page of Object.values(pages)) {
      const hash = page.token.split("/").at(-1);
      const id = `tzgq_layout_${hash}`;
      const at = `${LAYOUTS} / ${id}`;
      checkRoute(id, page.token);
      const panel = known.get(`tzgq_ui.${id}`)?.control;
      const factory = panel?.controls?.flatMap((entry) => Object.values(entry)).find((control) => control.factory);
      if (factory?.type !== "collection_panel" || factory.collection_name !== "form_buttons" ||
          !factory.bindings?.some((binding) => binding.binding_name === "#form_button_contents" && binding.binding_name_override === "#collection_length")) {
        errors.push(`${at}：缺少正确的 form_buttons 集合工厂`);
      }
      const template = known.get(factory?.factory?.control_ids.button ?? "")?.control;
      const rows = template?.controls?.flatMap((entry) => Object.entries(entry)) ?? [];
      const total = page.actions.length + page.edges.length;
      if (rows.length !== total) errors.push(`${at}：工厂模板的槽位数与 layout.js 不一致`);
      for (let index = 0; index < total; index++) {
        const action = index < page.actions.length;
        const key = action ? `tzgq_action_${index}` : `tzgq_edge_${index - page.actions.length}`;
        const matching = rows.filter(([, value]) => value.bindings?.some((binding) =>
          binding.target_property_name === "#visible" && binding.source_property_name === slotVisibility(index)));
        if (matching.length !== 1 || matching[0][0] !== key) {
          errors.push(`${at} / ${key}：槽位 ${index} 与 layout.js 不一一对应`);
          continue;
        }
        const actionContent = matching[0][1].controls?.find((entry) => entry.tzgq_node_content)?.tzgq_node_content ?? matching[0][1];
        if (action && !actionContent.controls?.some((entry) => Object.values(entry).some((control) =>
          control.$pressed_button_name === "button.form_button_click" &&
          control.bindings?.some((binding) => binding.binding_type === "collection_details" && binding.binding_collection_name === "form_buttons")))) {
          errors.push(`${at} / ${key}：按钮没有 form_buttons 的点击绑定`);
        }
      }
    }
  }
  return errors;
}
