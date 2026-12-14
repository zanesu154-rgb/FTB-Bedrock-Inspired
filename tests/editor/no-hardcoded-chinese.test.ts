import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { expect, it } from "vitest";

// Exact data files only. JSON dictionaries and locale registration live outside the TS scan.
const exemptions = new Map([
  ["skin/vanilla-icons.generated.ts", "Generated Mojang names and texture IDs"],
  ["schema/sample.ts", "Bilingual parity fixture shared with the sample project"],
]);

function violations(path: string, source: string) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true);
  const errors: string[] = [];
  function visit(node: ts.Node) {
    if ((ts.isStringLiteralLike(node) || ts.isTemplateLiteralToken(node) || ts.isJsxText(node)) &&
        /\p{Script=Han}/u.test(node.text)) {
      errors.push(`src/${path}:${file.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.text.slice(0, 40)}`);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  return errors;
}

it("keeps localized strings out of TypeScript, including JSX and template fragments", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" }).map(path => path.replaceAll("\\", "/")).filter(path => /\.tsx?$/.test(path));
  for (const path of exemptions.keys()) expect(files).toContain(path);
  expect(files.filter(path => !exemptions.has(path)).flatMap(path => violations(path, readFileSync("src/" + path, "utf8")))).toEqual([]);
  expect(violations("fixture.tsx", '// 中文\nconst x=<b title="中文">文本{`\${n}项`}</b>; const y="\\u4e2d";')).toHaveLength(4);
});
