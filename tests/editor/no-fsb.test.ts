import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function walk(directory: string, found: string[]) {
  for (const name of readdirSync(directory)) {
    if (name === "node_modules" || name === ".git") continue;
    const path = join(directory, name);
    if (statSync(path).isDirectory()) walk(path, found);
    else if (name.toLowerCase().endsWith(".fsb")) found.push(path);
  }
}

describe("vanilla audio stays out of the repository", () => {
  it("contains no .fsb files", () => {
    const found: string[] = [];
    walk(".", found);
    expect(found).toEqual([]);
  });
});
