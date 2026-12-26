// The public review text. The fenced JSON is what the review script reads.
const escape = (text) => text.replace(/[^\p{L}\p{N} ]/gu, (c) => "&#" + c.codePointAt(0) + ";");
export function issueBody(id, meta) {
  return [
    meta.type + " · " + escape(meta.title),
    escape(meta.description),
    escape(meta.author) + " · " + escape(meta.language) + " · " + escape(meta.license),
    meta.hasScripts ? "含脚本" : "无脚本",
    "附属包 " + escape(meta.requiredAddons.map((a) => a.name).join("、")),
    "```json\n" +
      JSON.stringify({ id, ...meta }).replace(
        /[`<>]/g,
        (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
      ) +
      "\n```",
  ].join("\n\n");
}
export function issueMeta(body) {
  const match = body?.match(/^```json\r?\n(.*?)\r?\n```$/m);
  if (!match) throw Error("Missing submission metadata");
  return JSON.parse(match[1]);
}
