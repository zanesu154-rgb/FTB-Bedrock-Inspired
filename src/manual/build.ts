// Turns docs/manual into plain web pages (docs/spec/user-manual.md). Runs in Node only.
import fs from "node:fs";
import path from "node:path";
import MarkdownIt from "markdown-it";
import type { Plugin } from "vite";
import groups from "../../docs/manual/index.json";
import technical from "../i18n/technical.json";
import zh from "../i18n/messages/zh_CN.json";
import en from "../i18n/messages/en_US.json";
import { DISCORD, ISSUES, LANGUAGES, type Locale } from "./languages";
import texts from "./texts.json";

const ROOT = path.resolve("docs/manual");
const SITE = "https://beatthebedrock.com/";
const messages: Record<Locale, Record<string, string>> = { zh_CN: zh, en_US: en };
const names: Record<string, string> = technical;
export const order = groups.flatMap(group => group.articles);
export const sourceOf = (locale: Locale, id: string) => path.join(ROOT, locale, id + ".md");

export interface Section { heading: string; slug: string; text: string }
export interface Article { id: string; title: string; summary: string; html: string; sections: Section[]; links: { article?: string; slug?: string }[]; images: string[] }

/** Button names come from the editor itself: {ui.new} becomes what the button says. */
export function withButtons(source: string, locale: Locale) {
  return source.replace(/\{([a-z]\w*(?:\.\w+)+)\}/g, (_, key: string) => {
    const text = messages[locale][key];
    if (text === undefined) throw Error(`Unknown text {${key}} in the manual`);
    return text.replace(/\{(\w+)\}/g, (token, name: string) => names[name] ?? token).replace(/[\\`*_[\]<>]/g, "\\$&");
  });
}

/** The same anchors as on GitHub, so that links work there too. */
export const slugOf = (heading: string) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");

/** Width and height of a PNG, so that the page does not jump while it loads. */
export function pngSize(file: string) {
  const bytes = fs.readFileSync(file);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

export function readArticle(id: string, locale: Locale): Article {
  const md = new MarkdownIt({ html: false, linkify: false });
  const source = withButtons(fs.readFileSync(sourceOf(locale, id), "utf8"), locale);
  const tokens = md.parse(source, {}), links: Article["links"] = [], images: string[] = [];
  const plain = (i: number) => tokens[i].children?.map(child => child.type === "softbreak" ? " " : child.content).join("") ?? tokens[i].content;
  if (tokens[0]?.tag !== "h1" || tokens[3]?.type !== "paragraph_open") throw Error(`${locale}/${id}.md must begin with a title and a summary`);
  const title = plain(1), summary = plain(4);
  const sections: Section[] = [{ heading: "", slug: "", text: "" }], used = new Map<string, number>();
  tokens.forEach((token, i) => {
    if (token.type === "heading_open" && token.tag !== "h1") {
      const heading = plain(i + 1), base = slugOf(heading), count = used.get(base) ?? 0;
      used.set(base, count + 1);
      const slug = count ? `${base}-${count}` : base;
      token.attrSet("id", slug);
      sections.push({ heading, slug, text: "" });
    } else if (token.type === "inline" && tokens[i - 1].type !== "heading_open") {
      sections.at(-1)!.text += plain(i) + " ";
    } else if (token.type === "fence") sections.at(-1)!.text += token.content + " ";
    for (const child of token.children ?? []) {
      if (child.type === "link_open") {
        const href = String(child.attrGet("href"));
        const inside = href.match(/^(?:([\w-]+)\.md)?(?:#(.+))?$/);
        if (inside) {
          const slug = inside[2] && decodeURIComponent(inside[2]);
          links.push({ article: inside[1], slug });
          child.attrSet("href", (inside[1] ? `../${inside[1]}/` : "") + (slug ? "#" + encodeURIComponent(slug) : ""));
        } else if (/^https:\/\//.test(href)) {
          child.attrSet("target", "_blank");
          child.attrSet("rel", "noopener");
        } else throw Error(`Link ${href} in ${locale}/${id}.md is not allowed`);
      }
      if (child.type === "image") {
        const name = String(child.attrGet("src")).match(/^\.\.\/images\/(.+\.png)$/)?.[1];
        if (!name || !child.content) throw Error(`Picture ${child.attrGet("src")} in ${locale}/${id}.md needs a description and a file in docs/manual/images`);
        images.push(name);
        const size = pngSize(path.join(ROOT, "images", name));
        child.attrSet("src", `../../images/${name}`);
        child.attrSet("width", String(size.width));
        child.attrSet("height", String(size.height));
        child.attrSet("loading", "lazy");
        // Screenshots of phones and of single windows should not fill the page.
        if (size.width < 1000) child.attrSet("class", size.height > size.width * 1.5 ? "phone" : "window");
      }
    }
  });
  return { id, title, summary, html: md.renderer.render(tokens, md.options, {}), sections: sections.map(part => ({ ...part, text: part.text.trim() })), links, images };
}

const escape = (text: string) => text.replace(/[&<>"]/g, sign => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" })[sign]!);
// Before anything is drawn, so that the page does not flash in the wrong colours.
const THEME = `try{var t=JSON.parse(localStorage.getItem("btb.editorTheme")||"{}").theme}catch(e){}document.documentElement.dataset.theme=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"`;

interface Assets { script: string; styles: string[]; base: string }
function shell({ locale, title, description, address, body, assets, page }: { locale: Locale; title: string; description: string; address: string; body: string; assets: Assets; page: string }) {
  const { base } = assets, own = LANGUAGES[locale];
  return `<!doctype html>
<html lang="${own.html}" data-locale="${locale}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:type" content="article">
<meta property="og:url" content="${SITE}manual/${own.path}/${address}">
<link rel="canonical" href="${SITE}manual/${own.path}/${address}">
${Object.values(LANGUAGES).map(row => `<link rel="alternate" hreflang="${row.html}" href="${SITE}manual/${row.path}/${address}">`).join("\n")}
<link rel="icon" href="${base}favicon.svg">
<script>${THEME}</script>
${assets.styles.map(href => `<link rel="stylesheet" href="${href}">`).join("\n")}
<script type="module" src="${assets.script}"></script>
</head>
<body data-page="${page}" data-base="${base}">
${body}
</body>
</html>
`;
}

function contents(articles: Map<string, Article>, locale: Locale, root: string, current?: string) {
  return groups.map(group => `<p>${escape(group[locale])}</p><ul>${group.articles.map(id =>
    `<li><a href="${root}${id}/"${id === current ? " aria-current=\"page\"" : ""}>${escape(articles.get(id)!.title)}</a></li>`).join("")}</ul>`).join("");
}

function frame(locale: Locale, root: string, address: string, toc: string, main: string, aside: string, assets: Assets) {
  const t = texts[locale];
  return `<a class="skip" href="#content">${t.skip}</a>
<header><a class="brand" href="${root}"><img src="${assets.base}favicon.svg" width="22" height="22" alt="">${t.name}</a>
<div class="search" role="search" hidden><input type="search" aria-label="${t.search}" placeholder="${t.search}" autocomplete="off"><div class="results" role="region" aria-label="${t.results}" hidden></div></div>
<nav class="languages">${(Object.keys(LANGUAGES) as Locale[]).map(id => `<a href="${root}../${LANGUAGES[id].path}/${address}" lang="${LANGUAGES[id].html}"${id === locale ? " aria-current=\"true\"" : ""}>${texts[id].language}</a>`).join("")}</nav>
<a class="editor" href="${assets.base}">${t.editor}</a></header>
<div class="page">
<nav class="contents" aria-label="${t.contents}">${toc}</nav>
<main id="content"><p class="untranslated" hidden></p>
<details class="contents-small"><summary>${t.contents}</summary>${toc}</details>
${main}</main>
<aside>${aside}</aside>
</div>`;
}

/** All files below manual/, without the shared script and style. */
export function manualFiles(assets: Assets): Map<string, string | Uint8Array> {
  const files = new Map<string, string | Uint8Array>();
  for (const locale of Object.keys(LANGUAGES) as Locale[]) {
    const t = texts[locale], { path: folder } = LANGUAGES[locale];
    const articles = new Map(order.map(id => [id, readArticle(id, locale)]));
    for (const [i, id] of order.entries()) {
      const article = articles.get(id)!, around = [order[i - 1], order[i + 1]].map(other => other && articles.get(other)!);
      const step = (other: Article | "" | undefined, label: string, rel: string) => other ? `<a rel="${rel}" href="../${other.id}/"><small>${label}</small>${escape(other.title)}</a>` : "<span></span>";
      const report = `${ISSUES}?title=${encodeURIComponent(`${t.name}: ${article.title}`)}`;
      const main = `<article>${article.html}</article>
<nav class="steps">${step(around[0], t.previous, "prev")}${step(around[1], t.next, "next")}</nav>
<p class="feedback">${t.feedback} <a href="${report}" target="_blank" rel="noopener">${t.github}</a> · <a href="${DISCORD}" target="_blank" rel="noopener">${t.discord}</a></p>`;
      const aside = article.sections.length > 2 ? `<p>${t.onPage}</p><ul>${article.sections.slice(1).map(part => `<li><a href="#${encodeURIComponent(part.slug)}">${escape(part.heading)}</a></li>`).join("")}</ul>` : "";
      files.set(`manual/${folder}/${id}/index.html`, shell({ locale, title: `${article.title} · ${t.name}`, description: article.summary, address: id + "/", page: id, assets,
        body: frame(locale, "../", id + "/", contents(articles, locale, "../", id), main, aside, assets) }));
    }
    const cards = groups.map(group => `<h2>${escape(group[locale])}</h2><ul class="cards">${group.articles.map(id => {
      const { title, summary } = articles.get(id)!;
      return `<li><a href="${id}/"><strong>${escape(title)}</strong><span>${escape(summary)}</span></a></li>`;
    }).join("")}</ul>`).join("");
    files.set(`manual/${folder}/index.html`, shell({ locale, title: t.name, description: t.intro, address: "", page: "", assets,
      body: frame(locale, "./", "", contents(articles, locale, ""), `<article><h1>${t.name}</h1><p>${t.intro}</p>${cards}</article>`, "", assets) }));
    files.set(`manual/${folder}/search.json`, JSON.stringify([...articles.values()].map(({ id, title, sections }) => ({ id, title, sections }))));
  }
  // The address without a language: the script goes on to the language of the site.
  files.set("manual/index.html", shell({ locale: "en_US", title: texts.en_US.name, description: texts.en_US.intro, address: "", page: "choose", assets,
    body: `<main class="choose">${(Object.keys(LANGUAGES) as Locale[]).map(id => `<a href="${LANGUAGES[id].path}/" lang="${LANGUAGES[id].html}">${texts[id].name}</a>`).join("")}</main>` }));
  for (const locale of Object.keys(LANGUAGES)) for (const name of fs.readdirSync(path.join(ROOT, "images", locale)).filter(file => file.endsWith(".png"))) {
    files.set(`manual/images/${locale}/${name}`, fs.readFileSync(path.join(ROOT, "images", locale, name)));
  }
  return files;
}

export const MANUAL_INPUT = path.resolve("src/manual/client.ts");

export function manualPages(): Plugin {
  let base = "/";
  return {
    name: "manual-pages",
    enforce: "post",
    configResolved(config) { base = config.base; },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const name = decodeURIComponent((request.url ?? "").split("?")[0]).slice(base.length);
        if (!/^manual(\/|$)/.test(name)) return next();
        try {
          const file = manualFiles({ base, script: base + "src/manual/client.ts", styles: [] }).get(/\.\w+$/.test(name) ? name : name.replace(/\/?$/, "/index.html"));
          if (file === undefined) return next();
          response.setHeader("Content-Type", name.endsWith(".png") ? "image/png" : name.endsWith(".json") ? "application/json" : "text/html; charset=utf-8");
          response.end(file);
        } catch (error) { next(error); }
      });
    },
    generateBundle(_, bundle) {
      const chunk = Object.values(bundle).find(file => file.type === "chunk" && file.facadeModuleId === MANUAL_INPUT);
      if (chunk?.type !== "chunk") throw Error("The script of the manual is missing");
      const styles = [...(chunk as { viteMetadata?: { importedCss: Set<string> } }).viteMetadata?.importedCss ?? []];
      for (const [fileName, source] of manualFiles({ base, script: base + chunk.fileName, styles: styles.map(file => base + file) })) this.emitFile({ type: "asset", fileName, source });
    },
  };
}
