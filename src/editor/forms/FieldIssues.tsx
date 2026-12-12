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
  if (issue.code === "id.syntax" && /^(资源 ID 非法：|Invalid resource ID:)/.test(issue.message)) return uiText("请输入有效的资源标识符。");
  if (issue.code === "id.syntax" && issue.loc?.field === "id") return uiText("请输入有效的任务 ID。");
  if (issue.code === "count.invalid" && issue.loc?.field?.endsWith(".unit")) return uiText("请选择有效的经验单位。");
  if (issue.code === "count.invalid") return uiText("数量必须为正整数。");
  if (issue.code === "detail.name") return uiText("缺少名称映射，任务详情会显示标识符。");
  return issue.message;
}
