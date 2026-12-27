import { uiText } from "../i18n/messages";
import type { UiControl } from "./jsonUi";

type Group = Record<string, UiControl>;
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
const namespace = "chest";
const prefix = "tzgq_tpl_";
const size = (value: unknown) => JSON.stringify(value).length;

/** Factor compatible detail controls. Instance names and occurrence order are retained. */
export function factorChestDetails(groups: Group[]): Group {
  const templates: Group = {};
  for (const [category, names] of [
    ["boardRow", /^offer_\d+$/],
    ["journalRow", /^journal_row_\d+$/],
    ["tooltip", /^(?:highlight)$/],
    ["button", /^(?:press|hint_target)$/],
    ["condition", /^condition_target_\d+$/],
    ["reward", /^reward_target_\d+$/],
    ["desc", /^description_scroll$/],
    ["confirmation", /^confirmation$/],
    ["related", /^related_\d+$/],
    ["nav", /^nav_(?:prev|next)(?:_none)?$/],
  ] as const) {
    const candidates = new Map<string, { group: Group; name: string; control: UiControl }[]>();
    const signature = (value: Json): string => {
      if (Array.isArray(value)) return value.every(item => item === null || typeof item !== "object")
        ? "tuple" : "[" + value.map(signature).join(",") + "]";
      if (value !== null && typeof value === "object") {
        return JSON.stringify(Object.entries(value).map(([key, field]) => [key, signature(field)]));
      }
      return typeof value;
    };
    function visit(group: Group) {
      for (const [name, control] of Object.entries(group)) {
        control.controls?.forEach(visit);
        // Each quest with recipes scrolls content of its own, which must stay a plain control name.
        if (!names.test(name) || category === "desc" && JSON.stringify(control).includes("chest.detail_recipes_")) continue;
        const key = signature(control as Json);
        const matches = candidates.get(key) ?? [];
        matches.push({ group, name, control });
        candidates.set(key, matches);
      }
    }
    groups.forEach(visit);
    for (const occurrences of candidates.values()) {
      if (occurrences.length < 2) continue;
      const templateName = `${prefix}${category}_${Object.keys(templates).length}`;
      const argumentsByOccurrence: Record<string, Json>[] = occurrences.map(() => ({}));
      const variables = new Map<string, string>();
      function merge(values: Json[]): Json {
        const first = values[0];
        const key = JSON.stringify(values);
        if (values.every(value => JSON.stringify(value) === JSON.stringify(first))) return first;
        if (Array.isArray(first) && first.some(item => item !== null && typeof item === "object")) {
          return first.map((_, i) => merge(values.map(value => (value as Json[])[i])));
        }
        if (first !== null && !Array.isArray(first) && typeof first === "object") {
          return Object.fromEntries(Object.keys(first).map(field =>
            [field, merge(values.map(value => (value as Record<string, Json>)[field]))]));
        }
        let variable = variables.get(key);
        if (!variable) {
          variable = `$q${Object.keys(templates).length}_${variables.size}`;
          variables.set(key, variable);
          values.forEach((value, i) => { argumentsByOccurrence[i][variable!] = value; });
        }
        return variable;
      }
      const template = merge(occurrences.map(({ control }) => control as Json)) as UiControl;
      const instances = occurrences.map(({ name }, i) => ({
        [`${name}@${namespace}.${templateName}`]: argumentsByOccurrence[i],
      }));
      if (size({ [templateName]: template }) + size(instances) >= size(occurrences.map(({ name, control }) => ({ [name]: control })))) continue;
      templates[templateName] = template;
      occurrences.forEach(({ group, name }, i) => {
        delete group[name];
        Object.assign(group, instances[i]);
      });
    }
  }
  return templates;
}

/** Resolve the exported templates for diagnostics, tests and the web renderer. */
export function expandChestTemplates<T extends Record<string, unknown>>(document: T): T {
  const root = Object.fromEntries(Object.entries(document).filter(([key]) => !key.startsWith(prefix) && key !== "detail_desc_content"));
  return expandWith(document, root) as T;
}

/** Expands one value against the templates of `document` (the preview expands only the page it shows). */
export function expandChestControl<T>(document: Record<string, unknown>, value: T): T {
  return expandWith(document, value) as T;
}

function expandWith(document: Record<string, unknown>, value: unknown): unknown {
  function expand(value: unknown, variables: Record<string, unknown>, stack: string[]): unknown {
    if (typeof value === "string" && (/^\$q\d+_\d+$/.test(value) || value === "$desc_text")) {
      if (!Object.hasOwn(variables, value)) throw Error(uiText("error.chestTemplates.71", { p0: value }));
      return variables[value];
    }
    if (Array.isArray(value)) return value.map(item => expand(item, variables, stack));
    if (!value || typeof value !== "object") return value;
    const output: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value)) {
      if (key === "scroll@common.scrolling_panel" || key === "body_scroll@common.scrolling_panel") {
        const target = (child as UiControl).$scrolling_content;
        if (typeof target === "string" && (target.startsWith("chest.board_rows") || target.startsWith("chest.bounty_signs_") || target.startsWith("chest.journal_body_"))) {
          const name = target.slice(6);
          if (!document[name]) throw Error(uiText("error.chestTemplates.72", { p0: target }));
          output[name] = expand(document[name], variables, stack);
          continue;
        }
        if (target === "chest.journal_rows") {
          if (!document.journal_rows) throw Error(uiText("error.chestTemplates.72", { p0: target }));
          output.journal_rows = expand(document.journal_rows, variables, stack);
          continue;
        }
        if (typeof target === "string" && target.startsWith("chest.detail_recipes_")) {
          const content = document[target.slice(6)] as UiControl | undefined;
          if (!content) throw Error(uiText("error.chestTemplates.72", { p0: target }));
          for (const group of content.controls ?? []) Object.assign(output, expand(group, variables, stack));
          continue;
        }
        if (target === "chest.detail_desc_content") {
          const content = document["detail_desc_content"] as UiControl | undefined;
          const desc = content?.controls?.find(group => group.description);
          if (desc) {
            const resolvedDescText = expand((child as UiControl).$desc_text, variables, stack);
            Object.assign(output, expand(desc, { ...variables, $desc_text: resolvedDescText }, stack));
          } else {
            output[key] = expand(child, variables, stack);
          }
          continue;
        }
        const name = typeof target === "string" && /^chest\.((graph|sidebar)_scroll_content|journal_flow)_\w+$/.test(target) ? target.slice(6) : "";
        const parts = name ? (document[name] as UiControl | undefined)?.controls : undefined;
        const layer = parts?.find(group => group.page_layer || group.chapter_rows);
        if (!layer) throw Error(uiText("error.chestTemplates.72", { p0: String(target) }));
        const grid = parts?.find(group => group.canvas_grid);
        if (grid) Object.assign(output, expand(grid, variables, stack));
        Object.assign(output, expand(layer, variables, stack));
        continue;
      }
      const reference = key.match(/^(.*)@chest\.(tzgq_tpl_\w+|journal_progress_(?:one_)?\d+)$/);
      if (!reference) {
        output[key] = expand(child, variables, stack);
        continue;
      }
      const [, name, template] = reference;
      if (stack.includes(template)) throw Error(uiText("error.chestTemplates.73", { p0: template }));
      if (!Object.hasOwn(document, template)) throw Error(uiText("error.chestTemplates.74", { p0: template }));
      const args = Object.fromEntries(Object.entries(child as object).map(([arg, item]) => [arg, expand(item, variables, stack)]));
      // `$name` arguments are template variables; other keys override the template's own properties.
      const vars = Object.fromEntries(Object.entries(args).filter(([arg]) => arg.startsWith("$")));
      const overrides = Object.fromEntries(Object.entries(args).filter(([arg]) => !arg.startsWith("$")));
      output[name] = { ...expand(document[template], { ...variables, ...vars }, [...stack, template]) as object, ...overrides };
    }
    return output;
  }
  return expand(value, {}, []);
}
