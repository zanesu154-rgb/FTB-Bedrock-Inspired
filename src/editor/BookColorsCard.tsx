import { useEffect, useRef, useState } from "react";
import { EDGE_COLORS, defaultColor, hardToRead, parseColor, shownTexts, type EdgeColor, type TextColor } from "../skin/colors";
import { useEditor } from "../store/editorStore";
import { uiText } from "../ui/siteLanguage";

/** The colours of lines and texts (docs/spec/book-colors.md §5). */
export function BookColorsCard() {
  const skin = useEditor(state => state.skinId);
  const colors = useEditor(state => state.config.colors);
  const reset = useEditor(state => state.resetBookColors);
  return <details className="icon-assets book-colors" data-book-colors="">
    <summary>{uiText("ui.colors.title")}</summary>
    <p>{uiText("ui.colors.help")}</p>
    <h4>{uiText("ui.colors.edges")}</h4>
    {EDGE_COLORS.map(name => <ColorRow key={name} kind="edges" name={name} />)}
    <h4>{uiText("ui.colors.text")}</h4>
    {shownTexts(skin).map(name => <ColorRow key={name} kind="text" name={name} />)}
    <button type="button" className="book-colors-reset" disabled={!colors} onClick={reset}>{uiText("ui.colors.resetAll")}</button>
  </details>;
}

function ColorRow({ kind, name }: { kind: "edges" | "text"; name: EdgeColor | TextColor }) {
  const skin = useEditor(state => state.skinId);
  const own = useEditor(state => (state.config.colors?.[kind] as Partial<Record<string, string>> | undefined)?.[name]);
  const save = useEditor(state => state.setBookColor);
  const value = own ?? defaultColor(kind, name, skin);
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  // The system picker reports every step of a drag, and saving one redraws the whole book. The row follows at once;
  // the book follows when the pointer rests. All of it until the picker closes or loses the focus is one step to undo.
  const picker = useRef<HTMLInputElement>(null);
  const pick = useRef<{ color?: string; timer?: number; follows: boolean }>({ follows: false });
  const [draft, setDraft] = useState<string>();
  const flush = (done: boolean) => {
    const { color, timer, follows } = pick.current;
    window.clearTimeout(timer);
    pick.current = { follows: !done && (follows || !!color) };
    setDraft(undefined);
    if (color) save(kind, name, color, follows);
  };
  const latest = useRef(flush);
  latest.current = flush;
  const step = (color: string) => {
    window.clearTimeout(pick.current.timer);
    pick.current = { ...pick.current, color, timer: window.setTimeout(() => latest.current(false), 250) };
    setDraft(color);
    setText(color);
  };
  useEffect(() => {
    const input = picker.current!, done = () => latest.current(true);
    // The browser's own change event: the picker has closed.
    input.addEventListener("change", done);
    return () => { input.removeEventListener("change", done); done(); };
  }, []);
  const label = uiText(`ui.colors.${name}`);
  const commit = () => {
    const color = parseColor(text);
    if (color && color !== value) save(kind, name, color);
    else setText(value);
  };
  const faint = kind === "text" && !!own && hardToRead(name as TextColor, own, skin);
  return <div className="book-color" data-color={`${kind}.${name}`}>
    <span>{label}{faint && <small role="status">{uiText("ui.colors.faint")}</small>}</span>
    <input ref={picker} type="color" aria-label={label} value={(draft ?? value).toLowerCase()} onBlur={() => flush(true)}
      onChange={event => step(event.target.value.toUpperCase())} />
    <input type="text" aria-label={`${label} #`} value={text} maxLength={9} spellCheck={false}
      onChange={event => setText(event.target.value)} onBlur={commit} onKeyDown={event => { if (event.key === "Enter") commit(); }} />
    <button type="button" aria-label={`${label}: ${uiText("ui.reset")}`} title={uiText("ui.reset")} disabled={!own} onClick={() => save(kind, name, undefined)}>↺</button>
  </div>;
}
