import type { LangPack } from "../schema/lang";
import type { Page } from "../schema/quest";
import type { BuiltPage } from "./layout";
import { sidebarLine } from "./sidebarText";

export function namedPageKey(page: Page, lang?: LangPack) {
  const key = page.titleKey;
  return key && (!lang || Object.values(lang).some(table => table[key]?.trim())) ? key : undefined;
}

// Only include reachable targets: a page without skipWhenEmpty ends the search.
// Use slot markers rather than putting untrusted author text in a nameTag.
export function pageHints(pages: Page[], index: number, lang?: LangPack) {
  const candidates = (step: number) => {
    const targets: { index: number; key: string }[] = [];
    for (let i = index + step; pages[i]; i += step) {
      const key = namedPageKey(pages[i], lang);
      if (key) targets.push({ index: i, key });
      if (!pages[i].skipWhenEmpty) break;
    }
    return targets;
  };
  return { prev: candidates(-1), next: candidates(1) };
}

export const pageHeadingKey = (layout: string) => `tzgq.nav.page.${layout}.heading`;
export const pageHintKey = (key: string) => `tzgq.nav.page.${key}.hint`;

export function addPageLanguage(language: LangPack, pages: BuiltPage[], width: number) {
  for (const strings of Object.values(language)) {
    for (const page of pages) {
      if (!page.pageTitleKey) continue;
      const title = strings[page.pageTitleKey]?.trim();
      const chapter = strings[page.chapterTitleKey]?.trim() || page.chapterId;
      if (!title) continue;
      strings[pageHeadingKey(page.layoutId)] = sidebarLine(`${chapter} · ${title}`, Math.floor((width - 14) * 0.8 * 9 / 8));
      strings[pageHintKey(page.pageTitleKey)] = sidebarLine(title, 135);
    }
  }
}
