import type { Section } from "./build";
import texts from "./texts.json";
import "./manual.css";

const { page, base = "/" } = document.body.dataset;
const own = document.documentElement.dataset.locale === "zh_CN" ? "zh_CN" : "en_US";
let site = navigator.language.replace("-", "_");
try { site = localStorage.getItem("tzgq.siteLocale") || site; } catch { /* Private browsing can deny access. */ }

if (page === "choose") location.replace(`${base}manual/${site.startsWith("zh") ? "zh" : "en"}/`);

const note = document.querySelector<HTMLElement>(".untranslated");
const untranslated = Object.entries(texts.untranslated).find(([id]) => id.slice(0, 2) === site.slice(0, 2));
if (note && untranslated && own === "en_US") {
  [note.lang, note.textContent] = [untranslated[0].slice(0, 2), untranslated[1]];
  note.hidden = false;
}

interface Row { id: string; title: string; sections: Section[] }
const box = document.querySelector<HTMLElement>(".search"), input = box?.querySelector("input"), list = box?.querySelector<HTMLElement>(".results");
if (box && input && list) {
  const t = texts[own], root = `${base}manual/${own === "zh_CN" ? "zh" : "en"}/`;
  let rows: Promise<Row[]> | undefined;
  box.hidden = false;
  const load = () => rows ??= fetch(root + "search.json").then(answer => {
    if (!answer.ok) throw Error(String(answer.status));
    return answer.json() as Promise<Row[]>;
  }).catch(error => { rows = undefined; throw error; });
  const say = (text: string) => { list.replaceChildren(Object.assign(document.createElement("p"), { textContent: text })); list.hidden = false; };

  const search = async () => {
    const query = input.value, words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) { list.hidden = true; return; }
    let all: Row[];
    try { all = await load(); } catch { say(t.failed); return; }
    if (input.value !== query) return;
    const found = all.flatMap(({ id, title, sections }) => sections.flatMap(({ heading, slug, text }) => {
      const places = [title, heading, text].map(part => part.toLowerCase());
      if (!words.every(word => places.some(part => part.includes(word)))) return [];
      const score = words.reduce((sum, word) => sum + (places[1].includes(word) ? 4 : 0) + (!slug && places[0].includes(word) ? 6 : 0) + (places[2].includes(word) ? 1 : 0), 0);
      // The title alone should find the article once, not each of its sections.
      return score ? [{ id, title, heading, slug, text, score }] : [];
    })).sort((a, b) => b.score - a.score).slice(0, 12);
    if (!found.length) { say(t.none); return; }
    list.replaceChildren(...found.map(({ id, title, heading, slug, text }) => {
      const link = document.createElement("a"), at = Math.max(0, Math.min(...words.map(word => text.toLowerCase().indexOf(word)).filter(index => index >= 0), text.length) - 20);
      link.href = `${root}${id}/${slug ? "#" + encodeURIComponent(slug) : ""}`;
      link.append(Object.assign(document.createElement("strong"), { textContent: heading ? `${title} › ${heading}` : title }),
        Object.assign(document.createElement("span"), { textContent: (at ? "…" : "") + text.slice(at === text.length - 20 ? 0 : at, at + 90) }));
      return link;
    }));
    list.hidden = false;
  };
  input.addEventListener("focus", () => { void load().catch(() => {}); void search(); });
  input.addEventListener("input", () => void search());
  box.addEventListener("keydown", event => {
    const links = [...list.querySelectorAll("a")], at = links.indexOf(document.activeElement as HTMLAnchorElement);
    if (event.key === "Escape") { list.hidden = true; input.focus(); list.hidden = true; }
    else if (event.key === "Enter" && at < 0) links[0]?.click();
    else if (event.key === "ArrowDown" && links.length) { event.preventDefault(); links[Math.min(at + 1, links.length - 1)].focus(); }
    else if (event.key === "ArrowUp" && at >= 0) { event.preventDefault(); (links[at - 1] ?? input).focus(); }
  });
  list.addEventListener("click", () => { list.hidden = true; });
  document.addEventListener("pointerdown", event => { if (!box.contains(event.target as Node)) list.hidden = true; });
}
