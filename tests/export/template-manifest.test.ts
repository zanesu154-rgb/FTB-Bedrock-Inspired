import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadTemplate } from "../helpers";

const ROOT = path.resolve("public/template");
// build.json is the Vite build stamp, fetched by verifyBuild and rewritten on every dev/build start.
// manifest.json is the list itself. Neither is a pack file, and the exporter ignores paths outside Quests_BP/ and Quests_RP/.
const LOADER_FILES = new Set(["build.json", "manifest.json"]);

function filesOnDisk(): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const name of fs.readdirSync(dir)) {
      const abs = path.join(dir, name);
      if (fs.statSync(abs).isDirectory()) walk(abs);
      else found.push(path.relative(ROOT, abs).split(path.sep).join("/"));
    }
  };
  walk(ROOT);
  return found.sort();
}

describe("template manifest", () => {
  it("lists every pack file under public/template, and every listed file exists", () => {
    const listed = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8")) as string[];
    const onDisk = filesOnDisk().filter(file => !LOADER_FILES.has(file));
    expect(listed.filter(file => !onDisk.includes(file))).toEqual([]);
    expect(onDisk.filter(file => !listed.includes(file))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
    const loaded = [...loadTemplate().keys()].sort();
    expect(loaded).toEqual([...listed].sort());
  });
});
