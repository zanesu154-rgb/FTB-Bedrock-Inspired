import MarkdownIt from "markdown-it";

const md = new MarkdownIt({ html: false, linkify: true, typographer: false }).disable([
  "table",
  "strikethrough",
]);
// Consume image syntax as escaped alt text so it cannot turn into a link.
md.renderer.rules.image = (tokens, i) => md.utils.escapeHtml(tokens[i].content);
md.validateLink = (href) => {
  try {
    return /^https:\/\//i.test(href) && new URL(href).protocol === "https:";
  } catch {
    return false;
  }
};
md.renderer.rules.link_open = (tokens, i, options, _env, self) => {
  tokens[i].attrSet("target", "_blank");
  tokens[i].attrSet("rel", "nofollow noopener noreferrer");
  return self.renderToken(tokens, i, options);
};
md.renderer.rules.heading_open = (tokens, i) => (tokens[i].tag === "h1" ? "<h3>" : "<h4>");
md.renderer.rules.heading_close = (tokens, i) => (tokens[i].tag === "h1" ? "</h3>" : "</h4>");

export function summary(source: string) {
  const plain = md
    .parse(source, {})
    .map((token) => token.children?.map((child) => child.content).join("") ?? token.content)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const chars = Array.from(plain);
  return chars.length > 150 ? chars.slice(0, 150).join("") + "…" : plain;
}
export function Markdown({ text }: { text: string }) {
  return <div className="community-prose" dangerouslySetInnerHTML={{ __html: md.render(text) }} />;
}
