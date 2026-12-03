import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("production build", () => {
  it("does not copy public/assets into dist", () => {
    const markerDir = path.resolve("public/assets/quests");
    const marker = path.join(markerDir, "ci-marker.txt");
    fs.mkdirSync(markerDir, { recursive: true });
    fs.writeFileSync(marker, "do-not-ship");
    try {
      execFileSync("npx", ["vite", "build"], { stdio: "inherit", env: { ...process.env, COPY_PUBLIC_ASSETS: "" } });
      const index = fs.readFileSync(path.resolve("dist/index.html"), "utf8");
      expect(index).toContain("/FTB-Bedrock-Inspired/assets/");
      expect(fs.readFileSync(path.resolve("dist/404.html"), "utf8")).toBe(index);
      expect(fs.existsSync(path.resolve("dist/assets/quests/ci-marker.txt"))).toBe(false);
      expect(fs.existsSync(path.resolve("dist/assets/ci-marker.txt"))).toBe(false);
      const css = index.match(/href="(\/FTB-Bedrock-Inspired\/assets\/index-[^"]+\.css)"/);
      const js = index.match(/src="(\/FTB-Bedrock-Inspired\/assets\/index-[^"]+\.js)"/);
      expect(css?.[1]).toBeTruthy();
      expect(js?.[1]).toBeTruthy();
      expect(fs.existsSync(path.resolve("dist", css![1].replace("/FTB-Bedrock-Inspired/", "")))).toBe(true);
      expect(fs.existsSync(path.resolve("dist", js![1].replace("/FTB-Bedrock-Inspired/", "")))).toBe(true);
      const bundle = fs.readFileSync(path.resolve("dist", js![1].replace("/FTB-Bedrock-Inspired/", "")), "utf8");
      expect(bundle).not.toContain("assets/quests/uncollected");
      expect(bundle).not.toContain("minecraft:book_active");
    } finally {
      fs.rmSync(marker, { force: true });
    }
  });
});
