export async function questSlug(title: string) {
  try {
    const text = /\p{Script=Han}/u.test(title)
      ? (await import("pinyin-pro")).pinyin(title, { toneType: "none", separator: "_" })
      : title;
    return text.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(0, 32).replace(/_$/g, "");
  } catch {
    return "";
  }
}

export function uniqueQuestSlug(slug: string, used: ReadonlySet<string>) {
  let candidate = slug;
  for (let suffix = 2; used.has(candidate); suffix++) {
    const ending = `_${suffix}`;
    candidate = slug.slice(0, 32 - ending.length).replace(/_+$/, "") + ending;
  }
  return candidate;
}
