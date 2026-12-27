import type { CSSProperties, ReactNode } from "react";

/** Bedrock's §-code colours, as the game draws them since 26.50 (minecraft.wiki/w/Formatting_codes). */
export const CODE_COLORS: Record<string, string> = {
  "0": "#000000", "1": "#0000aa", "2": "#00aa00", "3": "#00aaaa", "4": "#aa0000", "5": "#aa00aa",
  "6": "#ffaa00", "7": "#c5c5c5", "8": "#545454", "9": "#447fff", a: "#54ff54", b: "#54ffff",
  c: "#ff5454", d: "#ff54ff", e: "#ffff54", f: "#ffffff", g: "#efce16", h: "#d9ccb8", i: "#a9b4b7",
  j: "#8f727d", m: "#ee222c", n: "#c87363", p: "#ffbf1e", q: "#13a045", s: "#5fecff", t: "#577bff",
  u: "#b66cdd", v: "#ff6a00", w: "#8bb3ff",
};

/** Text without § formatting codes. */
export const stripFormatting = (text: string) => text.replace(/§./g, "");

/**
 * Splits Minecraft text into styled runs. A colour code starts a new colour and keeps bold and italic, §l / §o add them, and §r returns to the label's own colour and style, as in game.
 */
export function formattedRuns(text: string): { text: string; style: CSSProperties }[] {
  const runs: { text: string; style: CSSProperties }[] = [];
  let style: CSSProperties = {};
  for (const [index, part] of text.split(/(§.)/).entries()) {
    if (index % 2 === 1) {
      const code = part[1].toLowerCase();
      if (code === "r") style = {};
      else if (code === "l") style = { ...style, fontWeight: "bold" };
      else if (code === "o") style = { ...style, fontStyle: "italic" };
      else if (CODE_COLORS[code]) style = { ...style, color: CODE_COLORS[code] };
      continue;
    }
    if (part) runs.push({ text: part, style });
  }
  return runs;
}

export function McText({ text }: { text: string }): ReactNode {
  if (!text.includes("§")) return text;
  return formattedRuns(text).map((run, index) => Object.keys(run.style).length
    ? <span key={index} style={run.style}>{run.text}</span>
    : run.text);
}
