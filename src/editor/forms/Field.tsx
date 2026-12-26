import { MiddleText } from "../../ui/MiddleText";
import { resolveProjectText } from "../../schema/projectText";
import type { LangPack } from "../../schema/lang";
import { projectLabels, type SiteLocale } from "../../i18n/registry";
import { inputInteger } from "../../schema/numeric";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { useFieldIssues } from "./FieldIssues";
import { uiText as dictionaryText } from "../../i18n/messages";
import { uiText } from "../../ui/siteLanguage";

const fieldHelp: Record<string, string> = {
  ID: "ui.usedForDependenciesAndSavedProgress", X: "ui.horizontalGUICoordinateOfTheNodeCenter", Y: "ui.verticalGUICoordinateOfTheNodeCenter",
  "ui.item": "ui.enterAnItemIdentifierSuchAsMinecraftTorch",
  "ui.entity": "ui.enterTheIdentifierOfTheEntityToDefeat",
  "ui.dimension": "ui.enterTheTargetDimensionIdentifier",
  "ui.biome": "ui.enterTheTargetBiomeIdentifier",
  "ui.count": "ui.enterTheTargetOrRewardQuantity",
  "ui.pageID": "ui.identifiesThisPageAndItsDependencies",
  "ui.chapterName": "ui.shownInTheInGameChapterList",
  "ui.renameProject": "ui.usedInThisBrowserSProjectList",
};

export function Caption({ text }: { text: string }) {
  return <small className="field-hint">{uiText(text)}</small>;
}

export function projectField(lang: LangPack, locale: SiteLocale, key?: string, defaultPlaceholder?: string) {
  if (!key) return { value: "", placeholder: defaultPlaceholder, fallbackLabel: undefined };
  const { source, value } = resolveProjectText(lang, locale, key);
  return {
    value: lang[locale]?.[key] ?? "",
    placeholder: source && source !== locale ? value : defaultPlaceholder,
    fallbackLabel: source && !resolveProjectText(lang, "en_US", key).source
      ? dictionaryText("project.missingBase") : source && source !== locale ? dictionaryText("project.fallback", { language: projectLabels[source] }) : undefined,
  };
}

export function Field({ tour, label, draftError, liveWarning, list, resetOnCommit, value, onCommit, validate, hint, fallbackLabel, placeholder, field, debounce, autoFocus, multiline, title, labelExtra }: { tour?: string; draftError?: string; liveWarning?: (text: string) => string | undefined; list?: string; resetOnCommit?: boolean; label: string; value: string; validate?: (draft: string) => string | undefined; hint?: string; fallbackLabel?: string; placeholder?: string; field?: string; debounce?: number; autoFocus?: boolean; multiline?: boolean; title?: string; labelExtra?: ReactNode; onCommit: (value: string) => void }) {
  const [typing, setTyping] = useState<string>();
  const [validationError, setError] = useState<string>();
  const error = validationError ?? draftError;
  const { attributes, feedback } = useFieldIssues(field);
  const warning = typing === undefined && feedback ? undefined : liveWarning?.(typing ?? value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const commit = useRef(onCommit);
  commit.current = onCommit;
  useEffect(() => () => clearTimeout(timer.current), [value]);
  const help = Object.keys(fieldHelp).find(key => uiText(key) === label);
  const commonProps = {
    autoFocus,
    ...attributes,
    "aria-invalid": error ? true : attributes["aria-invalid"],
    "data-tour": field?.endsWith(".pool.0.weight") ? "weight" : tour,
    "aria-label": label,
    placeholder,
    defaultValue: value,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      if (liveWarning) setTyping(event.currentTarget.value);
      if (error) setError(undefined);
      if (debounce === undefined) return;
      const next = event.currentTarget.value;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => { if (next !== value) commit.current(next); }, debounce);
    },
    onBlur: (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      clearTimeout(timer.current);
      if (liveWarning) setTyping(undefined);
      const input = event.currentTarget;
      if (input.value === value) return;
      const problem = validate?.(input.value);
      if (problem) {
        input.value = value;
        setError(problem);
        return;
      }
      setError(undefined);
      const draft = input.value;
      if (resetOnCommit) input.value = value;
      onCommit(draft);
    },
  };
  return (
    <label className="field" title={title}>{labelExtra
      ? <span className="field-label"><span className="field-label-text"><MiddleText>{label}</MiddleText></span>{labelExtra}</span>
      : label}
      {multiline ? (
        <textarea key={debounce === undefined ? value : undefined} rows={4} {...commonProps}
          ref={element => { if (element && document.activeElement !== element) element.value = value; }} />
      ) : (
        <input list={list} key={debounce === undefined ? value : undefined} {...commonProps}
          ref={element => { if (element && document.activeElement !== element) element.value = value; }}
          onKeyDown={event => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            event.currentTarget.blur();
          }} />
      )}
      {fallbackLabel && <small className="field-hint" data-project-fallback>{fallbackLabel}</small>}
      {error && <small role="alert" style={{ color: "var(--error)" }}>{error}</small>}
      {warning ? <small role="status" data-severity="warning">{warning}</small> : typing === undefined ? feedback : null}
      {(hint || help) && <small className="field-hint">{hint ?? uiText(fieldHelp[help!])}</small>}
    </label>
  );
}


export function IntegerField({ min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER, onCommit, ...props }:
  Omit<ComponentProps<typeof Field>, "onCommit" | "validate" | "debounce"> &
  { min?: number; max?: number; onCommit: (value: number) => void }) {
  return <Field {...props}
    validate={text => inputInteger(text, min, max) === undefined
      ? dictionaryText("ui.integerBounds", { min, max }) : undefined}
    onCommit={text => onCommit(Number(text))} />;
}
