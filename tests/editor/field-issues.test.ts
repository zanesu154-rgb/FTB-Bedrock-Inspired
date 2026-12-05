import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ResourceField } from "../../src/editor/ResourcePicker";
import { FieldIssues } from "../../src/editor/forms/FieldIssues";
import { validate } from "../../src/schema/validate";
import { context, loadSampleConfig } from "../helpers";

it("locates a missing condition item identifier and renders feedback right under its input", () => {
  const config = loadSampleConfig();
  const quest = config.campaigns[0].quests.find(quest => quest.id === "supplies")!;
  quest.conditions = [{ id: "collect", type: "collect", itemId: "", count: 1 }];
  const issues = validate(config, context()).filter(issue => issue.loc?.questId === quest.id);
  expect(issues).toContainEqual(expect.objectContaining({
    code: "id.syntax", severity: "error", loc: expect.objectContaining({ field: "conditions.0.itemId" }),
  }));
  const html = renderToStaticMarkup(createElement(FieldIssues.Provider, { value: issues },
    createElement(ResourceField, { target: { id: "", kind: "item" }, advanced: true, field: "conditions.0.itemId", onCommit: () => undefined })));
  const describedBy = /aria-describedby="([^"]+)"/.exec(html)?.[1];
  expect(describedBy).toBeTruthy();
  expect(html).toContain('data-issue-field="conditions.0.itemId" aria-invalid="true"');
  expect(html).toContain(`id="${describedBy}" class="field-issues"><small data-severity="error">请输入有效的资源标识符。`);
});
