const words = ["admin", "btb", "official", "moderator", "beatthebedrock"];
const phrases = ["beatthebedrock", "官方", "管理员", "管理員", "站长", "站長"];

/** Returns the cleaned name, or null when it is not allowed. docs/spec/accounts.md §5.7 */
export function displayName(value) {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFKC").replace(/\s+/gu, " ").trim();
  const length = [...name].length;
  if (length < 2 || length > 24 || /[\p{C}<>]/u.test(name) || !/[\p{L}\p{N}]/u.test(name)) return null;
  const lower = name.toLowerCase();
  if (lower.split(/[^\p{L}\p{N}]+/u).some((word) => words.some((w) => word.replace(/\d+$/, "") === w || (w !== "btb" && word.startsWith(w)))))
    return null;
  const compact = lower.replace(/[^\p{L}\p{N}]/gu, "");
  return phrases.some((phrase) => compact.includes(phrase)) ? null : name;
}

export function biography(value) {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n?/g, "\n").trim();
  return [...text].length > 200 || /[^\P{C}\n]/u.test(text) ? null : text;
}
