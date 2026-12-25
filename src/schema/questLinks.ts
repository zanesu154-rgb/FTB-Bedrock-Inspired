import { isConfigId } from "./ids";

/**
 * Links in a quest description (docs/spec/related-quests.md §4): [text](quest:id), [text](id) and (quest:id).
 * page: and chapter: links only do something in the journal. A backslash before the bracket keeps it as text.
 */
const LINK = /\\([[(])|\[([^\]\n]+)\]\((?:(quest|page|chapter):)?([a-z0-9_]+)\)|\((quest|page|chapter):([a-z0-9_]+)\)/g;

export type DescriptionLink = { type: "quest" | "page" | "chapter"; id: string; caption?: string; /** Written without "quest:". */ short: boolean };

/** Calls `replace` for every link; undefined keeps what the author wrote. */
export function replaceLinks(source: string, replace: (link: DescriptionLink) => string | undefined, unescape = false) {
  return source.replace(LINK, (raw, escaped, caption, type, id, bareType, bareId) => {
    if (escaped) return unescape ? escaped : raw;
    const link = { type: type ?? bareType ?? "quest", id: id ?? bareId, short: !type && !bareType, ...(caption ? { caption } : {}) } as DescriptionLink;
    return isConfigId(link.id) ? replace(link) ?? raw : raw;
  });
}

export function descriptionLinks(source: string) {
  const links: DescriptionLink[] = [];
  replaceLinks(source, link => { links.push(link); return undefined; });
  return links;
}

/** Follows renamed or copied quests. Other links stay as they are. */
export function remapLinks(source: string, map: (id: string) => string | undefined) {
  return replaceLinks(source, link => {
    const id = link.type === "quest" ? map(link.id) : undefined;
    if (!id || id === link.id) return undefined;
    return `${link.caption ? `[${link.caption}]` : ""}(${link.short ? "" : "quest:"}${id})`;
  });
}
