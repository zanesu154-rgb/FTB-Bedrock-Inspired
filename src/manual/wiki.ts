// The same articles as pages of the GitHub wiki (docs/spec/user-manual.md). Runs in Node only.
import fs from "node:fs";
import groups from "../../docs/manual/index.json";
import { order, pngSize, readArticle, sourceOf, withButtons } from "./build";
import { LANGUAGES, type Locale } from "./languages";
import texts from "./texts.json";

const SITE = "https://beatthebedrock.com/manual/";
const WIKI = "https://github.com/zanesu154-rgb/FTB-Bedrock-Inspired/wiki/";
/** Pages with this line are replaced or removed by the next run. Other pages of the wiki stay. */
export const MARK = "<!-- Generated from docs/manual. Changes made here are overwritten. -->";
const locales = Object.keys(LANGUAGES) as Locale[];

export function wikiFiles(): Map<string, string> {
  const titles = Object.fromEntries(locales.map(locale => [locale, new Map(order.map(id => [id, readArticle(id, locale).title]))]));
  // GitHub shows the file name as the title, so a title used in both languages needs the language behind it.
  const pageName = (id: string, locale: Locale) => {
    const title = titles[locale].get(id)!, shared = locales.some(other => other !== locale && titles[other].get(id) === title);
    return (title + (shared ? " " + texts[locale].language : "")).replace(/[\\/:*?"<>|]/g, "").trim().replace(/\s+/g, "-");
  };
  const address = (id: string, locale: Locale) => WIKI + encodeURIComponent(pageName(id, locale));
  const files = new Map<string, string>();
  for (const locale of locales) for (const id of order) {
    const t = texts[locale];
    // Without the title: GitHub puts the page name there.
    const lines = withButtons(fs.readFileSync(sourceOf(locale, id), "utf8"), locale).replace(/^# .*\n+/, "").split("\n");
    let code = false;
    const body = lines.map(line => {
      if (line.startsWith("```")) code = !code;
      if (code) return line;
      return line.replace(/!\[([^\]]*)\]\(\.\.\/images\/([^)]+)\)/g, (_, text: string, name: string) => {
        const { width, height } = pngSize(`docs/manual/images/${name}`);
        const shown = width >= 1000 ? "" : ` width="${Math.min(width, height > width * 1.5 ? 300 : 440)}"`;
        return `<img src="${SITE}images/${name}" alt="${text.replace(/"/g, "&quot;")}"${shown}>`;
      }).replace(/\]\((?:([\w-]+)\.md)?(#[^)]+)?\)/g, (_, target: string | undefined, anchor = "") =>
        `](${target ? address(target, locale) : ""}${anchor && "#" + encodeURIComponent(anchor.slice(1))})`);
    }).join("\n").trim();
    files.set(pageName(id, locale) + ".md", `${MARK}\n> ${t.wiki} [${t.wikiRead}](${SITE}${LANGUAGES[locale].path}/${id}/)\n\n${body}\n`);
  }
  const list = (locale: Locale) => groups.map(group => `**${group[locale]}**\n\n${group.articles.map(id =>
    `- [${titles[locale].get(id)}](${address(id, locale)})`).join("\n")}`).join("\n\n");
  files.set("Home.md", `${MARK}\n${locales.map(locale => {
    const t = texts[locale];
    return `## ${t.name}\n\n${t.intro}\n\n> ${t.wiki} [${t.wikiRead}](${SITE}${LANGUAGES[locale].path}/)\n\n${list(locale)}`;
  }).join("\n\n")}\n`);
  files.set("_Sidebar.md", `${MARK}\n${locales.map(locale => `<details${locale === "en_US" ? "" : " open"}><summary>${texts[locale].name}</summary>\n\n${list(locale)}\n\n</details>`).join("\n\n")}\n`);
  return files;
}
