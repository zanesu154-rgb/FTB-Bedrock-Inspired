import { readFileSync } from "node:fs";

// Execute the actual exported runtime with Bedrock dependencies supplied by the test.
export function loadRuntime<T>(path: string, exports: string[], dependencies: Record<string, unknown>): T {
  if (path === "ui/chest.js") {
    const helpers = loadRuntime<Record<string, unknown>>("progress/store.js",
      ["chapterForScope", "chapterProgress", "requiredQuest"], { world: dependencies.world });
    dependencies = { ...helpers, ...dependencies };
  }
  const source = readFileSync(new URL(`../../public/template/Quests_BP/scripts/${path}`, import.meta.url), "utf8")
    .replace(/^import .*;$/gm, "").replace(/^export /gm, "");
  return new Function(...Object.keys(dependencies), `${source}\nreturn { ${exports.join(", ")} };`)(
    ...Object.values(dependencies),
  ) as T;
}

export class ItemStack {
  nameTag?: string;
  constructor(public typeId: string, public amount: number) {}
}

export function mockContainer(size: number) {
  const items: (ItemStack | undefined)[] = [];
  return {
    size,
    getItem: (index: number) => items[index],
    setItem: (index: number, item?: ItemStack) => { items[index] = item; },
  };
}
