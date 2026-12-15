import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { diagnosticLines, ensureVercount, issueLink, sponsorOrder, vercountEnabled, visitLabel } from "../../src/site/siteLinks";

function templateFields(path: string) {
  const text = readFileSync(path, "utf8");
  const ids = [...text.matchAll(/^\s{4}id: (\S+)/gm)].map(match => match[1]);
  const target = text.split("id: target")[1]?.split(/\n {2}- type:/)[0] ?? "";
  const options = [...target.matchAll(/\n {8}- (.+)/g)].map(match => match[1].trim());
  return { ids, options };
}

it("loads one Vercount script for the page, even if the feedback dialog asks again", () => {
  const scripts: { src: string; dataset: { vercount?: string } }[] = [];
  const doc = {
    querySelector: (selector: string) => selector === "script[data-vercount]" ? scripts[0] ?? null : null,
    createElement: () => ({ src: "", defer: false, dataset: {} }),
    body: { append: (node: { src: string; dataset: { vercount?: string } }) => { scripts.push(node); } },
  };
  for (let i = 0; i < 5; i++) ensureVercount(doc, true);
  expect(scripts).toHaveLength(1);
  expect(scripts[0].src).toBe("https://cn.vercount.one/js");
  expect(scripts[0].dataset.vercount).toBe("1");
  ensureVercount(doc, false);
  expect(scripts).toHaveLength(1);
});

it("hides visit counts until both numbers load", () => {
  expect(visitLabel(undefined, "3")).toBe("");
  expect(visitLabel("0", "4")).toBe("");
  expect(visitLabel("12", "4")).toContain("12");
  expect(visitLabel("12", "4")).toContain("4");
});

it("picks the sponsor code for the site language and hides a missing image", () => {
  expect(sponsorOrder("zh_CN", { wechat: true, alipay: true })).toEqual(["wechat"]);
  expect(sponsorOrder("en_US", { wechat: true, alipay: true })).toEqual(["alipay"]);
  expect(sponsorOrder("vi_VN", { wechat: true, alipay: true })).toEqual(["alipay"]);
  expect(sponsorOrder("zh_CN", { wechat: false, alipay: true })).toEqual([]);
  expect(sponsorOrder("en_US", { wechat: true, alipay: false })).toEqual([]);
});

it("prefills the bug report and keeps diagnostics free of project text", () => {
  const link = issueLink("bug.yml", { version: "1.0.0", browser: "Chrome", language: "zh_CN", target: "desktop" });
  expect(link).toContain("template=bug.yml");
  const url = new URL(link);
  const { ids, options } = templateFields(".github/ISSUE_TEMPLATE/bug.yml");
  for (const [key, value] of url.searchParams) {
    if (key === "template") continue;
    expect(ids).toContain(key);
    if (key === "target") expect(options).toContain(value);
  }
  expect(options).toEqual(["desktop", "phone", "custom", "not exported"]);
  const lines = diagnosticLines({ version: "1.0.0", browser: "Chrome", language: "zh_CN", target: "desktop" });
  expect(lines).toContain("1.0.0");
  expect(lines).not.toContain("tzgq.campaign");
  expect(vercountEnabled("1")).toBe(true);
  expect(vercountEnabled(undefined)).toBe(false);
});
