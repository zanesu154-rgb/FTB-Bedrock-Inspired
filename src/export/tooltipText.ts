// Conservative GUI widths for the bitmap font, including space for the italic slant.
function glyphWidth(char: string) {
  if (char === " " || char === "\t") return 4;
  if (/[^\u0000-\u00ff]/u.test(char)) return 9;
  return /[iIl.,'!|:;]/.test(char) ? 3 : 6;
}

const parts = /§.|[［（(「『【〈《“‘]*(?:\d+(?:[.,]\d+)*(?:[ \t]*(?:声望|经验|分钟|小时|秒|级|点|[%％]|[个块只件组枚][\p{Script=Han}]{0,2}))?|[A-Za-z]+(?:['’-][A-Za-z]+)*|[^\s§])(?:[，。！？、；：）》」』】〉〕］）”’.,!?;:%）]*)|[ \t]+|./gu;
const styleCodes = /§./g;

function visibleWidth(text: string) {
  return [...text.replace(styleCodes, "")].reduce((width, char) => width + glyphWidth(char), 0);
}

function wrapParagraph(text: string, limit: number) {
  const lines: string[] = [];
  let line = "", width = 0, gap = "", style = "";
  for (const part of text.match(parts) ?? []) {
    if (/^[ \t]+$/.test(part)) {
      gap += part;
      continue;
    }
    const advance = visibleWidth(part);
    if (width && advance && width + visibleWidth(gap) + advance > limit) {
      lines.push(line);
      line = style;
      width = 0;
      gap = "";
    }
    line += gap + part;
    width += visibleWidth(gap) + advance;
    gap = "";
    for (const code of part.match(styleCodes) ?? []) {
      style = /^§r$/i.test(code) ? "" : style.replace(code, "") + code;
    }
  }
  lines.push(line);
  return lines.join("\n");
}

/** Wrap localized tooltip text without changing the source description or splitting quantities. */
export function wrapTooltipText(text: string, columnWidth: number) {
  return text.split(/\r\n|\n|\r/).map(line => wrapParagraph(line, Math.max(8, columnWidth - 4))).join("\n");
}
