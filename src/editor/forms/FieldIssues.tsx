import { createContext, useContext, useId } from "react";
import type { Issue } from "../../schema/validate";
import { uiText } from "../../ui/siteLanguage";

export const FieldIssues = createContext<Issue[]>([]);

export function useFieldIssues(field?: string) {
  const issues = useContext(FieldIssues).filter(issue => field !== undefined && issue.loc?.field === field);
  const id = useId();
  const attributes = {
    "data-issue-field": field,
    "aria-invalid": issues.some(issue => issue.severity === "error") || undefined,
    "aria-describedby": issues.length ? id : undefined,
  };
  const feedback = issues.length ? <span id={id} className="field-issues">
    {issues.map((issue, index) => <small key={index} data-severity={issue.severity}>{fieldMessage(issue)}</small>)}
  </span> : null;
  return { attributes, feedback };
}

function fieldMessage(issue: Issue) {
  if (issue.code === "id.syntax" && /(^|\.)(item|block|entity|dimension|biome)Ids?$/.test(issue.loc?.field ?? "")) return uiText("ui.enterAValidResourceIdentifier");
  if (issue.code === "id.syntax" && issue.loc?.field === "id") return uiText("ui.enterAValidQuestID");
  if (issue.code === "count.invalid" && issue.loc?.field?.endsWith(".unit")) return uiText("ui.chooseAValidExperienceUnit");
  if (issue.code === "count.invalid") return uiText("ui.enterAPositiveWholeNumber");
  if (issue.code === "detail.name") return uiText("ui.noDisplayNameFoundQuestDetailsWillShow");
  return issue.message;
}
