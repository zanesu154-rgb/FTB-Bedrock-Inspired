import glyphs from "./glyphs.json";

/** Letters that are not 6 pixels wide with the gap behind them, in the font of the game (src/fonts/macsMinecraft-Regular.woff2). */
const widths = new Map(Object.entries(glyphs).flatMap(([width, ranges]) => (ranges as (number | number[])[])
  .flatMap(range => typeof range === "number" ? [range] : Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i)).map(code => [code, Number(width)] as const)));
const charWidth = (char: string) => char === " " || char === "\t" ? 4 : widths.get(char.codePointAt(0)!) ?? (/[\u0021-\u052f\u1e00-\u1eff]/.test(char) ? 6 : 8);
/** In GUI pixels, measured in the game: Chinese, Japanese and Korean letters take 8. */
export const guideTextWidth = (text: string) => [...text.replace(/§./gu, "")].reduce((width, char) => width + charWidth(char), 0);

const closes = /[。，、！？；：）」』】》〉’”….,!?;:)\]}%]/, opens = /[（「『【《〈‘“([{]/;
const eastern = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;
/** Like the text field of a browser: between words and beside Chinese letters, but not before a mark that closes. */
const breaks = (before: string, after: string) => !/\s/.test(after) && (/\s/.test(before) || !closes.test(after) && !opens.test(before) &&
  (eastern.test(before) || eastern.test(after) || before === "-" && /\p{L}/u.test(after)));

/** The lines of a text. The pack holds these breaks, so the editor and the game show the same ones. */
export function guideLines(text: string, width = 126) {
  return text ? text.split(/\r\n|\n|\r/).flatMap(paragraph => {
    const chars: { char: string; codes: string }[] = [];
    let codes = "";
    for (const piece of paragraph.match(/§.|./gsu) ?? []) {
      if (piece.length > 1 && piece[0] === "§") codes += piece;
      else { chars.push({ char: piece, codes }); codes = ""; }
    }
    const lines: string[] = [];
    let start = 0, style = "";
    do {
      let end = start, used = 0;
      // Spaces at the end of a line may hang over the edge.
      while (end < chars.length && (used + charWidth(chars[end].char) <= width || /\s/.test(chars[end].char))) used += charWidth(chars[end++].char);
      if (end < chars.length) {
        let cut = end;
        while (cut > start && !breaks(chars[cut - 1].char, chars[cut].char)) cut--;
        if (cut > start) end = cut;
        else if (end === start) end++;
      }
      const line = chars.slice(start, end);
      const last = end === chars.length;
      let shown = style + line.map(({ char, codes: own }) => own + char).join("");
      if (!last) shown = shown.trimEnd();
      lines.push(last ? shown + codes : shown);
      for (const [code] of line.map(item => item.codes).join("").matchAll(/§./gu)) style = /§r/i.test(code) ? "" : style.replace(code, "") + code;
      start = end;
    } while (start < chars.length);
    return lines;
  }) : [];
}
