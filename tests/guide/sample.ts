import { guideSchema, type Guide } from "../../src/guide/schema";
import type { ExportIdentity } from "../../src/store/progressMode";

export const guideIdentity = (tail: string, name = "Guide"): ExportIdentity => ({ name, version: [1, 0, 0],
  bpHeader: `a1b2c3${tail}-31a4-4c1e-9a55-0c1f5b7d2e01`, bpData: `a1b2c3${tail}-31a4-4c1e-9a55-0c1f5b7d2e02`, bpScript: `a1b2c3${tail}-31a4-4c1e-9a55-0c1f5b7d2e03`,
  rpHeader: `a1b2c3${tail}-31a4-4c1e-9a55-0c1f5b7d2e04`, rpModule: `a1b2c3${tail}-31a4-4c1e-9a55-0c1f5b7d2e05` });

/** Two categories, the first with an entry of three pages. */
export function sampleGuide(): Guide {
  const page = (...keys: string[]) => ({ parts: keys.map(key => key === "-" ? { kind: "line" } : { kind: "text", textKey: "g." + key }) });
  return guideSchema.parse({ titleKey: "g.title", introKey: "g.intro", contents: { style: "icons", rows: [1, 1] },
    categories: [
      { id: "start", titleKey: "g.start", introKey: "g.start_intro", icon: "minecraft:book", contents: { style: "list" } },
      { id: "power", titleKey: "g.power", introKey: "g.none", icon: "minecraft:redstone", contents: { style: "icons" } },
    ],
    entries: [
      { id: "first", categoryId: "start", titleKey: "g.first", icon: "minecraft:furnace", pages: [page("a", "-", "b"), page("c"), page("d")] },
      { id: "second", categoryId: "start", titleKey: "g.second", icon: "minecraft:coal", pages: [page("a", "none")] },
      { id: "wire", categoryId: "power", titleKey: "g.wire", icon: "other:wire", pages: [page()] },
    ] });
}
export const sampleTexts = () => ({ en_US: Object.fromEntries(["title", "intro", "start", "start_intro", "power", "first", "second", "wire", "a", "b", "c", "d"].map(key => ["g." + key, key])), zh_CN: { "g.title": "指南" } });
