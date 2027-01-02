import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { manualFiles, order, readArticle, slugOf, sourceOf, withButtons } from "../../src/manual/build";
import type { Locale } from "../../src/manual/languages";
import { MARK, wikiFiles } from "../../src/manual/wiki";

// docs/spec/user-manual.md, section 3
const locales: Locale[] = ["zh_CN", "en_US"];
const articles = Object.fromEntries(locales.map(locale => [locale, new Map(order.map(id => [id, readArticle(id, locale)]))]));

it("has every article in both languages and no other files", () => {
  expect(new Set(order).size).toBe(order.length);
  for (const locale of locales) {
    expect(fs.readdirSync(path.dirname(sourceOf(locale, "x"))).sort()).toEqual(order.map(id => id + ".md").sort());
    for (const { title, summary } of articles[locale].values()) expect([title, summary].every(Boolean)).toBe(true);
  }
  for (const id of order) {
    const [zh, en] = locales.map(locale => articles[locale].get(id)!);
    expect(en.sections.length, id).toBe(zh.sections.length);
    expect(en.images.length, id).toBe(zh.images.length);
  }
});

it.each(locales)("links only to places that exist in %s, and uses all pictures", locale => {
  const used = new Set<string>();
  for (const [id, article] of articles[locale]) {
    for (const { article: target = id, slug } of article.links) {
      expect(articles[locale].has(target), `${id} -> ${target}`).toBe(true);
      if (slug) expect(articles[locale].get(target)!.sections.map(part => part.slug), `${id} -> ${target}`).toContain(slug);
    }
    for (const image of article.images) { expect(image.startsWith(locale + "/"), image).toBe(true); used.add(image); }
  }
  expect(fs.readdirSync(`docs/manual/images/${locale}`).map(name => `${locale}/${name}`).sort()).toEqual([...used].sort());
});

it("takes button names from the editor", () => {
  expect(withButtons("{ui.new}", "en_US")).toBe("New");
  expect(withButtons("{ui.exportMcaddon}", "en_US")).toBe("Export .mcaddon");
  expect(() => withButtons("{ui.notThere}", "en_US")).toThrow("ui.notThere");
  expect(slugOf("1. Create a project")).toBe("1-create-a-project");
});

it("makes a page for each article that works without scripts, and shows HTML as text", () => {
  const files = manualFiles({ base: "/site/", script: "/site/a.js", styles: ["/site/a.css"] });
  const page = String(files.get("manual/en/install/index.html"));
  expect(page).toContain('<html lang="en"');
  expect(page).toContain("<title>Put it in the game · BTB Manual</title>");
  expect(page).toContain('<meta property="og:description" content="Import the exported');
  expect(page).toContain('href="https://beatthebedrock.com/manual/zh/install/"');
  expect(page).toContain('<a href="../install/" aria-current');
  expect(page).toContain("/give @s tzgq:quest_book");
  expect([...files.keys()].filter(name => name.endsWith("index.html"))).toHaveLength(order.length * 2 + 3);
  const search = JSON.parse(String(files.get("manual/zh/search.json")));
  expect(search.map((row: { id: string }) => row.id)).toEqual(order);
});

it("makes wiki pages in both languages whose links lead to other pages of the wiki", () => {
  const files = wikiFiles(), pages = new Set([...files.keys()].map(name => name.slice(0, -3)));
  expect(files.size).toBe(order.length * 2 + 2);
  for (const [name, text] of files) {
    expect(text.startsWith(MARK), name).toBe(true);
    expect(text, name).not.toMatch(/\]\([\w-]+\.md|\.\.\/images|\{[a-z]+\.\w/);
    for (const [, page] of text.matchAll(/FTB-Bedrock-Inspired\/wiki\/([^)#]+)/g)) expect(pages.has(decodeURIComponent(page)), `${name} -> ${page}`).toBe(true);
  }
  expect([...pages].filter(name => name.startsWith("UtilityCraft"))).toHaveLength(2);
});
