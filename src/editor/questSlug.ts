import { loadModule } from "../ui/loadModule";
export async function questSlug(title: string) {
  try {
    const text = /\p{Script=Han}/u.test(title)
      ? (await loadModule(import("pinyin-pro"))).pinyin(title, { toneType: "none", separator: "_" })
      : title;
    return text.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 32).replace(/_$/g, "");
  } catch {
    return "";
  }
}

export function uniqueQuestSlug(slug: string, used: ReadonlySet<string>, maxLength = 32) {
  let candidate = slug.slice(0, maxLength).replace(/_+$/, "") || "q";
  for (let suffix = 2; used.has(candidate); suffix++) {
    const ending = `_${suffix}`;
    candidate = slug.slice(0, maxLength - ending.length).replace(/_+$/, "") + ending;
  }
  return candidate;
}
