import type { CSSProperties, ReactNode } from "react";

/** Bedrock's §-code colours (the 0–9, a–f set plus the Bedrock-only material colours). */
const COLORS: Record<string, string> = {
  "0": "#000000", "1": "#0000aa", "2": "#00aa00", "3": "#00aaaa", "4": "#aa0000", "5": "#aa00aa",
  "6": "#ffaa00", "7": "#aaaaaa", "8": "#555555", "9": "#5555ff", a: "#55ff55", b: "#55ffff",
  c: "#ff5555", d: "#ff55ff", e: "#ffff55", f: "#ffffff", g: "#ddd605", h: "#e3d4d1", i: "#cecaca",
  j: "#443a3b", m: "#971607", n: "#b4684d", p: "#deb12d", q: "#47a036", s: "#2cbaa8", t: "#21497b",
  u: "#9a5cc6", v: "#eb7114",
};

/** Text without § formatting codes. */
export const stripFormatting = (text: string) => text.replace(/§./g, "");

/**
 * Splits Minecraft text into styled runs. A colour code starts a new colour, §l / §o add bold and
 * italic, and §r returns to the label's own colour and style, as in game.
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
      else if (COLORS[code]) style = { color: COLORS[code] };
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
