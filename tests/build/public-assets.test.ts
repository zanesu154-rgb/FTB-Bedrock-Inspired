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
      expect(fs.existsSync(path.resolve("dist/index.html"))).toBe(true);
      expect(fs.existsSync(path.resolve("dist/assets/quests/ci-marker.txt"))).toBe(false);
      expect(fs.existsSync(path.resolve("dist/assets/ci-marker.txt"))).toBe(false);
    } finally {
      fs.rmSync(marker, { force: true });
    }
  });
});
