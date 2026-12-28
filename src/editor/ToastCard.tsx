import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { message } from "../i18n/messages";
import type { SiteLocale } from "../i18n/registry";
import { TOAST_MAX_VISIBLE_DEFAULT, TOAST_MAX_VISIBLE_MAX, TOAST_MAX_VISIBLE_MIN } from "../export/contract";
import { encodePNG } from "../export/png";
import { TOAST_ICON, TOAST_LINES, TOAST_SIZE } from "../export/toastUi";
import type { LangPack } from "../schema/lang";
import { resolveProjectText } from "../schema/projectText";
import type { Bounty, Quest } from "../schema/quest";
import { TOAST_DEFAULTS, hardToReadToast, toastFrame, type QuestToast, type ToastColor, type ToastStyle } from "../skin/toast";
import { useEditor, type ToastOwner } from "../store/editorStore";
import { MiddleSelect } from "../ui/MiddleSelect";
import { uiText } from "../ui/siteLanguage";
import { ColorField } from "./BookColorsCard";
import { Field, projectField } from "./forms/Field";
import { McText } from "./mcText";
import { editorArtwork, useReleaseArt } from "./releaseArt";

type Line = "heading" | "name";
type Part = Line | "frame";

/** A quest, or one of the two toasts of a bounty. */
type Subject = { id: string; icon: string; titleKey: string; of: ToastOwner; toast?: QuestToast };
const questSubject = (quest: Quest): Subject => ({ ...quest, of: "quest" });
const bountySubject = (offer: Bounty, of: "toast" | "failToast"): Subject => ({ id: offer.id, icon: offer.icon, titleKey: offer.titleKey, of, toast: offer[of] });

const keyOf = { heading: "headingKey", name: "nameKey" } as const;
const headings: Record<ToastOwner, string> = { quest: "tzgq.ui.toast_complete", toast: "tzgq.ui.bounty_complete", failToast: "tzgq.ui.bounty_failed" };
const defaultText = (line: Line, subject: Subject, lang: LangPack, locale: SiteLocale) =>
  line === "heading" ? message(locale, headings[subject.of]) : resolveProjectText(lang, locale, subject.titleKey).value || subject.id;
const lineText = (line: Line, subject: Subject, lang: LangPack, locale: SiteLocale) => {
  const key = subject.toast?.[keyOf[line]];
  return key && resolveProjectText(lang, locale, key).value || defaultText(line, subject, lang, locale);
};

const summary = (subjects: Subject[], lang: LangPack, locale: SiteLocale) => {
  const own = subjects.flatMap(subject => (["heading", "name"] as const).filter(line => subject.toast?.[keyOf[line]])
    .map(line => lineText(line, subject, lang, locale)));
  return own.length ? own.join(" · ") : uiText("ui.toast.default");
};
/** What the closed section says: the quest's own words, if it has any. */
export const toastSummary = (quest: Quest, lang: LangPack, locale: SiteLocale) => summary([questSubject(quest)], lang, locale);
export const bountyToastSummary = (offer: Bounty, lang: LangPack, locale: SiteLocale) =>
  summary([bountySubject(offer, "toast"), bountySubject(offer, "failToast")], lang, locale);

/** The completion toast of a quest, drawn as in the game and edited by clicking on it (docs/spec/toast-editing.md §4). */
export function ToastCard({ quest }: { quest: Quest }) {
  const silent = useEditor(state => state.config.campaigns.find(entry => entry.id === state.campaignId)
    ?.chapters.find(chapter => chapter.id === quest.chapterId)?.completionToast === "off");
  return <div className="toast-card">
    {silent && <p className="field-hint" role="status">{uiText("ui.toast.off")}</p>}
    <ToastTexts subject={questSubject(quest)} />
    <BookToasts />
  </div>;
}

/** The two toasts of a bounty (docs/spec/bounty-toast.md §4). */
export function BountyToastCard({ offer }: { offer: Bounty }) {
  const [of, setOf] = useState<"toast" | "failToast">("toast");
  return <div className="toast-card">
    <div className="segments" role="group" aria-label={uiText("ui.toast.bountyTitle")}>
      {(["toast", "failToast"] as const).map(value => <button type="button" key={value} aria-pressed={of === value} onClick={() => setOf(value)}>
        {uiText(value === "toast" ? "ui.toast.whenComplete" : "ui.toast.whenFailed")}</button>)}
    </div>
    <ToastTexts subject={bountySubject(offer, of)} />
    <BookToasts bounty />
  </div>;
}

function ToastTexts({ subject }: { subject: Subject }) {
  const style = useEditor(state => state.config.toast?.style) ?? "auto";
  // Bounties keep the toast of BTB next to BedrockAdvancements.
  const drawn = style === "auto" || style === "btb" || style === "ba" && subject.of !== "quest";
  const key = `${subject.of}/${subject.id}`;
  if (drawn) return <>
    <ToastEditor key={key} subject={subject} />
    {style === "ba" && <p className="field-hint">{uiText("ui.toast.bountyBa")}</p>}
  </>;
  return <>
    <p className="field-hint">{uiText("ui.toast.other")}</p>
    {style === "wupo" && <LineField key={`${key}/heading`} line="heading" subject={subject} />}
    <LineField key={`${key}/name`} line="name" subject={subject} />
    {style === "ba" && <p className="field-hint">{uiText("ui.toast.ba")}</p>}
  </>;
}

/** What all toasts of the book share. */
function BookToasts({ bounty }: { bounty?: boolean }) {
  const book = useEditor(state => state.config.toast);
  const setToast = useEditor(state => state.setToast);
  const style: ToastStyle = book?.style ?? "auto";
  return <>
    <h3 className="quest-options-title">{uiText("ui.toast.book")}</h3>
    <label className="field">{uiText("ui.completionToastStyle")}
      <MiddleSelect aria-label={uiText("ui.completionToastStyle")} value={style} onChange={event => setToast({ style: event.target.value as ToastStyle })}>
        <option value="auto">{uiText("ui.auto")}</option>
        <option value="btb">{uiText("ui.btbBuiltIn")}</option>
        <option value="wupo">{uiText("ui.mainPackWUPO")}</option>
        <option value="ba">BedrockAdvancements</option>
      </MiddleSelect>
      {style === "auto" && <small className="field-hint">{uiText(bounty ? "ui.toast.bountyAuto" : "ui.toast.auto")}</small>}
    </label>
    <label className="field">{uiText("ui.maxVisibleToasts")}
      <MiddleSelect aria-label={uiText("ui.maxVisibleToasts")} value={book?.maxVisible ?? TOAST_MAX_VISIBLE_DEFAULT}
        onChange={event => setToast({ maxVisible: Number(event.target.value) })}>
        {Array.from({ length: TOAST_MAX_VISIBLE_MAX - TOAST_MAX_VISIBLE_MIN + 1 }, (_, i) => TOAST_MAX_VISIBLE_MIN + i).map(count =>
          <option key={count} value={count}>{count}</option>)}
      </MiddleSelect>
      <small className="field-hint">{uiText("ui.upTo5ExtraToastsWaitInQueue")}</small>
    </label>
  </>;
}

function ToastEditor({ subject }: { subject: Subject }) {
  const saved = useEditor(state => state.config.toast?.colors);
  const save = useEditor(state => state.setToastColor);
  const locale = useEditor(state => state.locale);
  const lang = useEditor(state => state.lang);
  const icons = useEditor(state => state.iconUrls);
  const uploaded = useEditor(state => state.uploadedIconIds);
  const release = useReleaseArt();
  const [open, setOpen] = useState<Part>();
  // While the picker is dragged only this picture follows; the book is saved when the pointer rests.
  const [draft, setDraft] = useState<Partial<Record<ToastColor, string>>>({});
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // A click comes after the blur that saves a text, so nothing typed is lost.
    const close = (event: MouseEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(undefined);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [open]);
  const color = (name: ToastColor) => draft[name] ?? saved?.[name] ?? TOAST_DEFAULTS[name];
  const toggle = (part: Part) => setOpen(current => current === part ? undefined : part);
  const icon = editorArtwork(subject.icon, icons, release, uploaded);
  // The same picture as in the pack, stretched the same way.
  const border = color("border"), background = color("background");
  const frame = useMemo(() => "data:image/png;base64," + btoa(String.fromCharCode(...encodePNG(toastFrame(border, background), 16, 16))), [border, background]);
  const faint = { heading: hardToReadToast(color("heading"), color("background")), name: hardToReadToast(color("name"), color("background")) };
  const row = (name: ToastColor) => <ColorField id={`toast.${name}`} label={uiText(`ui.toast.color.${name}`)} value={saved?.[name] ?? TOAST_DEFAULTS[name]}
    own={!!saved?.[name]} faint={name === "background" ? faint.heading || faint.name : name !== "border" && faint[name]}
    save={(value, follows) => save(name, value, follows)}
    onStep={value => setDraft(old => ({ ...old, [name]: value }))} />;
  return <div className="toast-editor" ref={root}>
    <div className="toast-frame-box">
      <div className="toast-picture" data-toast-preview="" data-border={border} data-background={background}
        style={{ borderImageSource: `url(${frame})` }}>
        {icon && <img src={icon} alt="" style={place(TOAST_ICON.x, (TOAST_SIZE[1] - TOAST_ICON.size) / 2, TOAST_ICON.size, TOAST_ICON.size)} />}
        {(["heading", "name"] as const).map(line => {
          const at = TOAST_LINES[line];
          return <button key={line} type="button" className="toast-line" data-part={line} aria-expanded={open === line}
            aria-label={uiText(`ui.toast.${line}`)} title={uiText(`ui.toast.${line}`)} onClick={() => toggle(line)}
            style={{ ...place(at.x, at.y, at.width, at.height), color: color(line), "--scale": at.scale } as CSSProperties}>
            <span><span><McText text={lineText(line, subject, lang, locale)} /></span></span>
          </button>;
        })}
        <button type="button" className="toast-back" data-part="frame" aria-expanded={open === "frame"}
          aria-label={uiText("ui.toast.frame")} title={uiText("ui.toast.frame")} onClick={() => toggle("frame")} />
      </div>
    </div>
    {!open ? <p className="field-hint">{uiText("ui.toast.pick")}</p> : <div className="toast-options" data-open={open}>
      {open === "frame" ? <>{row("border")}{row("background")}</> : <><LineField key={open} line={open} subject={subject} />{row(open)}</>}
      <small className="field-hint">{uiText("ui.toast.shared")}</small>
    </div>}
  </div>;
}

/** Text of one line. It belongs to this quest or bounty only; an empty one shows the default. */
function LineField({ line, subject }: { line: Line; subject: Subject }) {
  const locale = useEditor(state => state.locale);
  const lang = useEditor(state => state.lang);
  const save = useEditor(state => state.setToastText);
  return <Field key={`${subject.id}/${locale}`} label={uiText(`ui.toast.${line}`)} hint={uiText(subject.of === "quest" ? "ui.toast.quest" : "ui.toast.bounty")} debounce={500}
    {...projectField(lang, locale, subject.toast?.[keyOf[line]], defaultText(line, subject, lang, locale))}
    onCommit={value => save(subject.id, keyOf[line], value, subject.of)} />;
}

const unit = (value: number) => `calc(${value} * var(--unit))`;
const place = (left: number, top: number, width: number, height: number) =>
  ({ left: unit(left), top: unit(top), width: unit(width), height: unit(height) });
