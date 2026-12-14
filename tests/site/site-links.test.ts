import { expect, it } from "vitest";
import { diagnosticLines, issueLink, sponsorOrder, vercountEnabled, visitLabel } from "../../src/site/siteLinks";

it("hides visit counts until both numbers load", () => {
  expect(visitLabel(undefined, "3")).toBe("");
  expect(visitLabel("0", "4")).toBe("");
  expect(visitLabel("12", "4")).toContain("12");
  expect(visitLabel("12", "4")).toContain("4");
});

it("picks the sponsor code for the site language and hides missing images", () => {
  expect(sponsorOrder("zh_CN", { wechat: true, alipay: true })).toEqual(["wechat", "alipay"]);
  expect(sponsorOrder("en_US", { wechat: true, alipay: true })).toEqual(["alipay", "wechat"]);
  expect(sponsorOrder("zh_CN", { wechat: false, alipay: true })).toEqual(["alipay"]);
  expect(sponsorOrder("en_US", { wechat: false, alipay: false })).toEqual([]);
});

it("prefills the bug report and keeps diagnostics free of project text", () => {
  const link = issueLink("bug.yml", { version: "1.0.0", browser: "Chrome", language: "zh_CN", target: "desktop" });
  expect(link).toContain("template=bug.yml");
  expect(link).toContain("version=1.0.0");
  expect(link).toContain("target=desktop");
  const lines = diagnosticLines({ version: "1.0.0", browser: "Chrome", language: "zh_CN", target: "desktop" });
  expect(lines).toContain("1.0.0");
  expect(lines).not.toContain("tzgq.campaign");
  expect(vercountEnabled("1")).toBe(true);
  expect(vercountEnabled(undefined)).toBe(false);
});
