import { createElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect } from "vitest";
import { contrastRatio } from "../../src/ui/contrast";
import { Markdown, summary } from "../../src/community/Markdown";
import { item, metadata, validAddonUrl } from "../../src/community/api";

it.each(["light", "dark"])("checks %s theme text on allowed surfaces", (mode) => {
  const css = readFileSync("src/ui/tokens.css", "utf8");
  const body = css.split('data-theme="' + mode + '"]')[1].split("}")[0];
  const colors = Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*(#[a-fA-F0-9]{6})/g)].map((m) => [m[1], m[2]]),
  );
  expect(Object.keys(colors)).toHaveLength(20);
  function check(fg: string, bg: string) {
    expect(contrastRatio(colors[fg], colors[bg]), mode + " " + fg + " on " + bg).toBeGreaterThanOrEqual(4.5);
  }
  for (const bg of ["bg", "surface", "subtle"]) {
    for (const fg of ["default-text", "text-2", "muted", "success", "danger", "info", "warning"]) check(fg, bg);
    if (bg !== "subtle") for (const fg of ["faint", "default-accent", "accent-hover"]) check(fg, bg);
  }
  for (const bg of ["default-accent", "accent-hover"]) check("on-accent", bg);
  check("bg", "default-text");
});
it("renders only safe markdown and makes plain summaries", () => {
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      text: "# Heading\n\n#### Small\n\n<script>alert(1)</script>\n\n![alt](https://imgs.test/x) [no](javascript:alert(1)) [no](http://evil.org) [yes](https://ok.test)\n\n A | B\n---|---\na | b",
    }),
  );
  expect(html).not.toMatch(/<(?:script|img|table)\b|href="(?!https:)/i);
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("<h3>Heading</h3>");
  expect(html).toContain("<h4>Small</h4>");
  expect(html).toContain('href="https://ok.test"');
  expect(html).toContain('rel="nofollow noopener noreferrer"');
  expect(html).toContain('target="_blank"');
  expect(html).not.toContain("imgs.test");
  expect(summary("**bold** and [a](https://ok.test)")).toBe("bold and a");
});
it("normalizes legacy add-ons and rejects spoofed domains", () => {
  const base = {
    type: "work",
    title: "test",
    author: "Name",
    description: "<x>" + "😀".repeat(1997),
    license: "CC0",
    language: "en_US",
    requiredAddons: [{ name: "A", url: "https://github.com/a/b" }],
    hasScripts: true,
  };
  expect(metadata.parse(base).description).toBe(base.description);
  expect(metadata.safeParse({ ...base, description: base.description + "!" }).success).toBe(false);
  for (const host of [
    "curseforge.com",
    "www.curseforge.com",
    "mcpedl.com",
    "www.mcpedl.com",
    "github.com",
    "modrinth.com",
  ])
    expect(validAddonUrl("https://" + host + "/a")).toBe(true);
  for (const url of [
    "http://github.com",
    "https://github.com.evil.org",
    "https://evil.org@github.com",
    "javascript:alert(1)",
  ])
    expect(metadata.safeParse({ ...base, requiredAddons: [{ name: "B", url }] }).success).toBe(false);
  expect(
    item.parse({
      ...base,
      id: "a",
      approvedAt: "2026",
      screenshots: [],
      downloads: {},
      requiredAddons: ["A", { name: "B", url: "javascript:bad" }],
    }).requiredAddons,
  ).toEqual([{ name: "A" }, { name: "B" }]);
});
