export type LangPack = { en_US: Record<string, string>; zh_CN: Record<string, string> };

export function placeholders(value: string): string[] {
  return value.match(/%\d+/g) ?? [];
}

export function samePlaceholders(left: string, right: string): boolean {
  const a = placeholders(left).slice().sort();
  const b = placeholders(right).slice().sort();
  return a.length === b.length && a.every((item, index) => item === b[index]);
}

export function parseLang(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    if (!line || line.startsWith("#") || !line.includes("=")) continue;
    const index = line.indexOf("=");
    out[line.slice(0, index)] = line.slice(index + 1);
  }
  return out;
}

/** Template ui keys keep file order. Campaign keys are sorted. Overlay wins. */
export function renderLang(templateText: string, overlay: Record<string, string>): string {
  const template = parseLang(templateText);
  const uiKeys: string[] = [];
  for (const line of templateText.split("\n")) {
    if (!line.includes("=")) continue;
    const key = line.slice(0, line.indexOf("="));
    if (key.startsWith("tzgq.ui.") && !uiKeys.includes(key)) uiKeys.push(key);
  }
  const lines = uiKeys.map((key) => `${key}=${overlay[key] ?? template[key] ?? ""}`);
  const rest = Object.keys({ ...template, ...overlay })
    .filter((key) => !key.startsWith("tzgq.ui."))
    .sort((a, b) => a.localeCompare(b));
  for (const key of rest) lines.push(`${key}=${overlay[key] ?? template[key]}`);
  return `${lines.join("\n")}\n`;
}
