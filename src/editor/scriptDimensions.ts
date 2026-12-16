import { parse, type AnyNode, type Program } from "acorn";
import { ancestor } from "acorn-walk";
import { isResourceId } from "../schema/quest";

function literal(node?: AnyNode | null) {
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && !node.expressions.length) return node.quasis[0].value.cooked;
}

function relativeModule(path: string, source: string) {
  if (!source.startsWith("./") && !source.startsWith("../")) return;
  const parts = path.split("/").slice(0, -1);
  for (const part of source.split("/")) {
    if (part === "..") {
      if (parts.length <= 1) return;
      parts.pop();
    } else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/") + (source.endsWith(".js") ? "" : ".js");
}

// Resolve only literal data. Never load a module through the browser or evaluate pack code.
export function scriptDimensions(files: Map<string, string>) {
  const ids = new Set<string>();
  const programs = new Map<string, Program | undefined>();
  function program(path: string) {
    if (!programs.has(path)) {
      const source = files.get(path);
      try {
        programs.set(path, source ? parse(source, { ecmaVersion: "latest", sourceType: "module" }) : undefined);
      } catch { programs.set(path, undefined); }
    }
    return programs.get(path);
  }

  function resolve(path: string, scopes: AnyNode[], node?: AnyNode, collection = false): AnyNode | undefined {
    function data(value?: AnyNode | null) {
      if (value?.type === "ArrayExpression" || value?.type === "ObjectExpression") return collection ? value : undefined;
      return value ?? undefined;
    }
    if (node?.type !== "Identifier") return data(node);
    const name = node.name;
    for (const scope of scopes) {
      if (scope.type === "FunctionDeclaration" || scope.type === "FunctionExpression" || scope.type === "ArrowFunctionExpression") {
        if (scope.params.some(p => p.type === "Identifier" && p.name === name)) return;
      }
      if (scope.type === "ForOfStatement" && scope.left.type === "VariableDeclaration") {
        const binding = scope.left.declarations[0].id;
        const source = scope.right;
        const key = binding.type === "ArrayPattern" ? binding.elements[0] : binding;
        if (key?.type !== "Identifier" || key.name !== name) continue;
        const outer = scopes.slice(scopes.indexOf(scope) + 1);
        if (source.type === "CallExpression" && source.callee.type === "MemberExpression") {
          const { object, property, computed } = source.callee;
          if (computed || object.type !== "Identifier" || object.name !== "Object" || property.type !== "Identifier" ||
              property.name !== (binding.type === "ArrayPattern" ? "entries" : "keys")) return;
          const obj = resolve(path, outer, source.arguments[0], true);
          return obj?.type === "ObjectExpression" ? obj : undefined;
        }
        const array = resolve(path, outer, source, true);
        return binding.type === "Identifier" && array?.type === "ArrayExpression" ? array : undefined;
      }
      if (scope.type !== "Program" && scope.type !== "BlockStatement") continue;
      for (const statement of scope.body) {
        const decl = statement.type === "ExportNamedDeclaration" ? statement.declaration : statement;
        if (decl?.type === "VariableDeclaration") {
          const match = decl.declarations.find(d => d.id.type === "Identifier" && d.id.name === name);
          if (match) return decl.kind === "const" ? data(match.init) : undefined;
        }
        if (decl?.type !== "ImportDeclaration") continue;
        const spec = decl.specifiers.find(s => s.local.name === name);
        if (spec?.type !== "ImportSpecifier" || spec.imported.type !== "Identifier") continue;
        const target = relativeModule(path, String(decl.source.value));
        const remote = spec.imported.name;
        if (!target) return;
        for (const item of program(target)?.body ?? []) {
          if (item.type !== "ExportNamedDeclaration" || item.declaration?.type !== "VariableDeclaration" || item.declaration.kind !== "const") continue;
          const match = item.declaration.declarations.find(d => d.id.type === "Identifier" && d.id.name === remote);
          if (match) return data(match.init);
        }
        return;
      }
    }
  }

  for (const [path, source] of files) {
    if (!source.includes("registerCustomDimension")) continue;
    const tree = program(path);
    if (!tree) continue;
    ancestor(tree, {
      CallExpression(call, _, ancestors) {
        const fn = call.callee;
        if (fn.type !== "MemberExpression" || fn.computed || fn.property.type !== "Identifier" ||
            fn.property.name !== "registerCustomDimension") return;
        const value = resolve(path, [...ancestors].reverse() as AnyNode[], call.arguments[0]);
        const values = value?.type === "ArrayExpression" ? value.elements :
          value?.type === "ObjectExpression" ? value.properties.map(p => p.type === "Property" ? p.key : undefined) : [value];
        for (const entry of values) {
          const id = literal(entry);
          if (id && isResourceId(id)) ids.add(id);
        }
      },
    });
  }
  return ids;
}
