/**
 * Characters the Bedrock default pixel font (default8) can draw.
 * Source: 反重力 2026-12-20 default-font coverage survey.
 * One unsupported character makes the whole control or nameTag fall back to the thin Unicode font.
 * Confirmed safe: ASCII, plus · × » « | – — ° ± ² ½ é ü ß and the section sign used by color codes.
 * Confirmed fallbacks include • ¦ ³ ・ … and the fullwidth marks ： ／ ｜.
 */
export const DEFAULT_FONT_SAFE = new Set(
  [...Array.from({ length: 95 }, (_, index) => String.fromCharCode(32 + index)),
    "·", "×", "»", "«", "|", "–", "—", "°", "±", "²", "½", "é", "ü", "ß", "§", "\n", "\r", "\t"],
);

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u30ff\uac00-\ud7af]/u;
const CJK_MARKS = /[\u3000-\u303f\uff00-\uffef]/u;

/** True when every character can stay on the default font, or the string is already CJK text. */
export function defaultFontSafe(text: string) {
  const plain = text.replace(/§./g, "");
  const cjk = CJK.test(plain);
  return [...plain].every(char => DEFAULT_FONT_SAFE.has(char) || CJK.test(char) || (cjk && CJK_MARKS.test(char)));
}

/**
 * Generated copy may use letters the default font lacks (French, Russian, Vietnamese).
 * Those lines already draw with the Unicode font. A banned mark still fails unless the line is CJK.
 */
export function generatedFontSafe(text: string) {
  const plain = text.replace(/§./g, "");
  if (plain.includes("…")) return false;
  // CJK already uses the Unicode font, including kana marks such as ー.
  if (CJK.test(plain)) return true;
  if (defaultFontSafe(text)) return true;
  if (/[•・¦³：／｜]/u.test(plain)) return false;
  return [...plain].every(char => DEFAULT_FONT_SAFE.has(char) || char.charCodeAt(0) > 127);
}

/** Glyphs called out by the survey as forcing the thin fallback in a Latin line. */
export const FONT_FALLBACK_MARKS = /[•・¦³：／｜]/u;
