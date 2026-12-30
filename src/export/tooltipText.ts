export const TOOLTIP_MAX_WIDTH = 220;

// Bedrock bitmap font advances in GUI units, including inter-glyph spacing.
function glyphWidth(char: string) {
  if (char === " " || char === "\t") return 4;
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff01-\uff60]/u.test(char)) return 9;
  return /[iIl.,'!|:;]/.test(char) ? 3 : 6;
}

// Keep the quantity and first item word together, including any Bedrock color codes.
const parts = /\d+[ \t]+×[ \t]+(?:§.)*[^\s§]+(?:§.)*|§.|[［（(「『【〈《“‘]*(?:\d+(?:[.,]\d+)*(?:[ \t]*(?:声望|经验|分钟|小时|秒|级|点|[%％]|[个块只件组枚][\p{Script=Han}]{0,2}))?|[\p{Script=Latin}\p{Script=Cyrillic}\p{M}]+(?:['’-][\p{Script=Latin}\p{Script=Cyrillic}\p{M}]+)*|[^\s§])(?:[，。！？、；：）》」』】〉〕］）”’.,!?;:%）]*)|[ \t]+|./gu;
const styleCodes = /§./g;

export function textWidth(text: string) {
  return [...text.replace(styleCodes, "")].reduce((width, char) => width + glyphWidth(char), 0);
}

const bracketGroups = /([（(「『【〈《][^（(「『【〈《）)」』】〉》]*[）)」』】〉》][，。！？、；：,.!?;:]*)/;

/** Bracketed text that fits on one line stays in one piece; everything else breaks as usual. */
function groupParts(text: string, limit: number) {
  return text.split(bracketGroups).flatMap((piece, index) =>
    index % 2 && textWidth(piece) <= limit ? [piece] : piece.match(parts) ?? []);
}

function wrapParagraph(text: string, limit: number, keepGroups = false, breakWords = false) {
  const lines: string[] = [];
  let line = "", width = 0, gap = "", style = "";
  const pieces = keepGroups ? groupParts(text, limit) : text.match(parts) ?? [];
  // A word that is longer than a line starts on a line of its own and goes on in the next.
  const all = pieces.flatMap(part => breakWords && textWidth(part) > limit
    ? part.match(/§.|./gu)!.map((piece, i) => ({ piece, start: !i })) : [{ piece: part, start: false }]);
  for (const { piece: part, start } of all) {
    if (/^[ \t]+$/.test(part)) {
      gap += part;
      continue;
    }
    const advance = textWidth(part);
    const space = textWidth(gap);
    if (width && (start || advance && width + space + advance > limit)) {
      lines.push(line);
      line = style;
      width = 0;
      gap = "";
    }
    line += gap + part;
    width += (gap ? space : 0) + advance;
    gap = "";
    for (const code of part.match(styleCodes) ?? []) {
      style = /^§r$/i.test(code) ? "" : style.replace(code, "") + code;
    }
  }
  lines.push(line);
  return lines.join("\n");
}

/** Wrap localized tooltip text without changing the source description or splitting quantities. */
export function wrapTooltipText(text: string, columnWidth: number, keepGroups = false, breakWords = false) {
  return text.split(/\r\n|\n|\r/).map(line => wrapParagraph(line, Math.max(8, columnWidth - 4), keepGroups, breakWords)).join("\n");
}
