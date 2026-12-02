import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { EDGES_DEFINED_CHECK, FRAME_PREFIX, PROGRESS_MODE_MIGRATION, TEMPLATE_CHECKS } from "../../src/export/contract";

describe("template contract", () => {
  it("fails with the drifted literal when the template no longer matches the generator", () => {
    for (const check of TEMPLATE_CHECKS) {
      const text = fs.readFileSync(path.join("public/template", check.file), "utf8");
      for (const snippet of check.snippets) {
        if (!text.includes(snippet)) {
          throw new Error(`模板 ${check.file} 与 contract.ts 不一致，缺少 ${JSON.stringify(snippet)}。请更新生成器，不要在别处复制这份字符串。`);
        }
      }
    }
    const rooted = ["src"];
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir)) {
        const abs = path.join(dir, name);
        if (fs.statSync(abs).isDirectory()) walk(abs);
        else if (abs.endsWith(".ts") || abs.endsWith(".tsx")) files.push(abs);
      }
    };
    for (const root of rooted) walk(root);
    for (const file of files) {
      if (file.endsWith(`${path.sep}contract.ts`)) continue;
      const text = fs.readFileSync(file, "utf8");
      for (const snippet of [FRAME_PREFIX, EDGES_DEFINED_CHECK, PROGRESS_MODE_MIGRATION]) {
        expect(text.includes(snippet), `${file} 复制了合同字面量 ${JSON.stringify(snippet)}。请从 contract.ts 引入。若模板已变更，请更新生成器。`).toBe(false);
      }
    }
  });
});
