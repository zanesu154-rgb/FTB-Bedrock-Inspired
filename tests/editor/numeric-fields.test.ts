// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Conditions, Rewards } from "../../src/editor/forms/EntryCards";
import { loadSampleConfig } from "../helpers";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("restores invalid numeric edits in every condition, filter and reward field before committing", () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
  const quest = loadSampleConfig().campaigns[0].quests[0];
  const area = { dimensionId: "minecraft:overworld", min: [1, 2, 3], max: [11, 12, 13] } as const;
  quest.conditions = [
    { id: "near", type: "nearby_block", blockId: "minecraft:stone", radius: 6, count: 1 },
    { id: "height", type: "reach_height", y: 1, direction: "above" },
    { id: "area", type: "reach_area", ...area, min: [...area.min], max: [...area.max] },
    { id: "score", type: "scoreboard", objective: "score", min: 3 },
    { id: "kill", type: "kill", entityId: "minecraft:zombie", count: 2,
      when: { height: { min: 1, max: 12 }, area: { ...area, min: [...area.min], max: [...area.max] } } },
    { id: "ruin", type: "enter_structure", structureId: "ms:ruin", radius: 32 },
  ];
  quest.rewards = [{ id: "draw", type: "random", pool: [
    { weight: 1, reward: { type: "xp", amount: 5, unit: "levels" } },
    { weight: 2, reward: { type: "item", itemId: "minecraft:stone", count: "2-4" } },
  ] }];
  const onChange = vi.fn();
  const element = document.createElement("div");
  document.body.append(element);
  const root = createRoot(element);
  act(() => root.render(createElement("div", null,
    createElement(Conditions, { quest, advanced: true, onChange }),
    createElement(Rewards, { quest, advanced: true, onChange }))));
  const inputs = [...element.querySelectorAll<HTMLInputElement>("input[data-issue-field]")]
    .filter(input => /\.(radius|count|amount|weight|min|max|y|[012])$/.test(input.dataset.issueField!));
  function edit(input: HTMLInputElement, text: string) {
    act(() => {
      input.value = text;
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    });
  }
  try {
    expect(inputs).toHaveLength(24);
    for (const input of inputs) {
      const field = input.dataset.issueField!;
      const original = input.value;
      const invalid = ["1e20", "99999999999999999999", "-99999999999999999999", "Infinity", "1.5", ""];
      if (/\.(radius|count|amount|weight)$/.test(field)) invalid.push("-1", "0");
      if (field.endsWith(".weight")) invalid.push("1000001");
      if (field.endsWith(".radius")) invalid.push("9");
      if (field.endsWith(".min") && !field.includes("conditions.3")) invalid.push("100");
      for (const text of invalid) {
        edit(input, text);
        expect(onChange, field + ": " + text).not.toHaveBeenCalled();
        expect(input.value).toBe(original);
        expect(input.closest("label")?.querySelector('[role="alert"]')?.textContent).toBeTruthy();
      }
    }
    edit(inputs.find(i => i.dataset.issueField === "conditions.1.y")!, "-64");
    expect(onChange.mock.calls[0][0].conditions[1].y).toBe(-64);
  } finally {
    act(() => root.unmount());
    element.remove();
    vi.unstubAllGlobals();
  }
});
