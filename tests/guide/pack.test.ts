import { describe, expect, it } from "vitest";
import { countControls } from "../../src/export/mcaddon";
import { buildGuidePack, guideId, guideTitle } from "../../src/guide/pack";
import { guideProblems, guideSchema, iconRows } from "../../src/guide/schema";
import { GUIDE_SLOTS } from "../../src/guide/slots";
import { parseLang } from "../../src/schema/lang";
import { loadTemplate } from "../helpers";
import { guideIdentity, sampleGuide, sampleTexts } from "./sample";

const text = (files: ReadonlyMap<string, Uint8Array>, path: string) => new TextDecoder().decode(files.get(path));
const build = (tail = "d4", guide = sampleGuide()) => buildGuidePack({ guide, lang: sampleTexts(), identity: guideIdentity(tail), template: loadTemplate() });

describe("guide packs", () => {
  it("finds what a book cannot be exported with", () => {
    const written = (key: string) => key in sampleTexts().en_US;
    expect(guideProblems(sampleGuide(), written)).toEqual([]);
    const broken = sampleGuide();
    broken.entries[1].id = "first"; broken.entries[2].categoryId = "gone"; broken.categories[1].titleKey = "g.none";
    expect(guideProblems(broken, written)).toEqual([{ code: "duplicate", id: "first" }, { code: "category", id: "wire" }, { code: "text", id: "g.none" }]);
    expect(guideProblems({ ...sampleGuide(), categories: [], entries: [] }, written).map(row => row.code)).toEqual(["categories", "entries"]);
    expect(() => guideSchema.parse({ ...sampleGuide(), contents: { style: "icons", rows: [6] } })).toThrow();
    expect(iconRows(10, [3, 4, 3])).toEqual([3, 4, 3]);
    expect(iconRows(9, [3])).toEqual([3, 4, 2]);
    expect(iconRows(2, [3])).toEqual([2]);
  });

  it("shares no name with a quest book or another guide", async () => {
    const [one, two] = [await build("d4"), await build("e5")];
    expect(guideId(guideIdentity("d4"))).toBe("a1b2c3d4");
    expect(guideTitle("a1")).toBe("§r§a§1§r");
    const names = (files: ReadonlyMap<string, Uint8Array>) => {
      const ui = JSON.parse(text(files, "Guide_RP/ui/chest_screen.json"));
      return [...Object.keys(ui).filter(key => key !== "namespace" && key !== "small_chest_screen"), ui.small_chest_screen.modifications[0].value[0].requires,
        ...["Guide_BP/items/book.json", "Guide_BP/items/button.json"].map(path => JSON.parse(text(files, path))["minecraft:item"].description.identifier),
        JSON.parse(text(files, "Guide_BP/entities/view.json"))["minecraft:entity"].description.identifier,
        JSON.parse(text(files, "Guide_RP/models/entity/view.geo.json"))["minecraft:geometry"][0].description.identifier,
        ...Object.keys(JSON.parse(text(files, "Guide_RP/textures/item_texture.json")).texture_data)];
    };
    const own = (files: ReadonlyMap<string, Uint8Array>) => Object.keys(parseLang(text(files, "Guide_RP/texts/en_US.lang"))).filter(key => !key.startsWith("tzgq.guide."));
    expect(own(one.files).length).toBeGreaterThan(10);
    expect(own(one.files).filter(key => own(two.files).includes(key))).toEqual([]);
    expect(names(one.files).filter(name => names(two.files).includes(name))).toEqual([]);
    for (const [path, bytes] of one.files) if (/\.(json|js|lang)$/.test(path)) expect(new TextDecoder().decode(bytes)).not.toMatch(/quest_book/);
    expect([...one.files.keys()].every(path => /^Guide_[BR]P\//.test(path))).toBe(true);
  });

  it("writes texts for every language and leaves out empty ones", async () => {
    const { files } = await build();
    const zh = parseLang(text(files, "Guide_RP/texts/zh_CN.lang")), ru = parseLang(text(files, "Guide_RP/texts/ru_RU.lang"));
    expect(zh).toMatchObject({ "tzgq.ga1b2c3d4.g.title": "指南", "item.tzgq:guide_a1b2c3d4": "指南", "tzgq.guide.contents": "目录", "tzgq.ga1b2c3d4.g.a": "a" });
    expect(ru).toMatchObject({ "tzgq.ga1b2c3d4.g.title": "title", "tzgq.guide.contents": "Содержание" });
    const data = JSON.parse(text(files, "Guide_BP/scripts/generated/guide.js").replace(/^export const guide = |;\s*$/g, ""));
    expect(data.categories[1]).toEqual({ id: "power", title: "tzgq.ga1b2c3d4.g.power", icon: "minecraft:redstone", contents: { style: "icons" } });
    expect(data.entries[1].pages).toEqual([{ tags: "|0l0|", texts: [[GUIDE_SLOTS.left, "tzgq.ga1b2c3d4.g.a"]], items: [] }]);
  });

  it("keeps the window the same size however long the book is", async () => {
    const long = sampleGuide();
    long.entries = Array.from({ length: 200 }, (_, i) => ({ ...long.entries[0], id: "e" + i }));
    const [small, big] = [await build(), await build("d4", long)];
    const ui = text(small.files, "Guide_RP/ui/chest_screen.json");
    expect(text(big.files, "Guide_RP/ui/chest_screen.json")).toBe(ui);
    expect(countControls(JSON.parse(ui))).toBeLessThan(2750);
    expect(GUIDE_SLOTS.end).toBeLessThanOrEqual(500);
  });
});
