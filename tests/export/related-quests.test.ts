import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { loadSampleConfig } from "../../src/schema/sample";
import type { QuestConfig } from "../../src/schema/quest";
import { descriptionLinks, remapLinks } from "../../src/schema/questLinks";
import { validate } from "../../src/schema/validate";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadTemplate, withLang } from "../helpers";

const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);
const quest = (config: QuestConfig, id: string) => config.campaigns[0].quests.find(entry => entry.id === id)!;
function book(description?: string) {
  const config = loadSampleConfig();
  Object.assign(quest(config, "nether"), { related: { deps: true, quests: ["supplies"], hidden: "hint" } });
  const checked = withLang(config);
  if (description) for (const strings of [checked.lang.zh_CN, checked.lang.en_US]) strings[quest(config, "nether").descriptionKey] = description;
  return { config, ...checked };
}
const build = ({ config, lang, skin }: ReturnType<typeof book>, id: "adrift" | "btb" | "journal") =>
  buildPackFiles({ config, lang, skin: { ...skin, id }, identity: newIdentity(), template: loadTemplate(), loadFrame: loadPublicFrame });

it.each(["adrift", "btb", "journal"] as const)("exports the section in the %s skin and passes the pack checks", async id => {
  const source = book("去看[准备物资](quest:supplies)吧");
  const pack = await build(source, id);
  const script = text(pack.files.get("Quests_BP/scripts/ui/chest.js"));
  expect(script).toContain("function relatedRows");
  expect(script).not.toContain("@related");
  const ui = text(pack.files.get("Quests_RP/ui/chest_screen.json"));
  expect(ui.match(/"related_name"/g)!.length).toBeGreaterThan(0);
  for (const code of ["l", "a", "q", "c", "n", ""]) expect(pack.files.has(`Quests_RP/textures/tzgq/related_${code}.png`)).toBe(true);
  const strings = text(pack.files.get("Quests_RP/texts/zh_CN.lang"));
  expect(strings).toContain("tzgq.rel.quests=相关任务");
  expect(strings).toContain(id === "journal" ? "§9准备物资§r" : "§b准备物资§r");
  expect(strings).toMatch(/tzgq\.rel\.need\.trail\.\w+=\?\?\? 先完成：/);
  expect(text(pack.files.get("Quests_RP/texts/en_US.lang"))).toContain("tzgq.rel.deps=Required quests");
});

it.each(["adrift", "btb"] as const)("shares one section between all quests without recipes (%s)", async id => {
  const source = book(), names = async () => text((await build(source, id)).files.get("Quests_RP/ui/chest_screen.json")).match(/"related_name"/g)!.length;
  const one = await names();
  for (const entry of source.config.campaigns[0].quests) if (entry.deps.length) entry.related = { deps: true, quests: ["nether"].filter(id => id !== entry.id && !entry.deps.includes(id)), hidden: "hint" };
  for (const entry of source.config.campaigns[0].quests) if (entry.related && !entry.related.quests!.length) delete entry.related.quests;
  expect(await names()).toBeLessThanOrEqual(one + 2);
});

it("adds nothing to books that do not use it", async () => {
  const config = loadSampleConfig();
  const pack = await build({ config, ...withLang(config) }, "adrift");
  expect(text(pack.files.get("Quests_BP/scripts/ui/chest.js"))).not.toMatch(/elated_quest|@related/);
  expect(text(pack.files.get("Quests_RP/ui/chest_screen.json"))).not.toContain("related_");
  expect(text(pack.files.get("Quests_RP/texts/en_US.lang"))).not.toContain("tzgq.rel.");
  expect([...pack.files.keys()].filter(path => path.includes("related"))).toEqual([]);
});

it("reads links in every accepted form", () => {
  expect(descriptionLinks("[A](quest:a) [B](b) (quest:c) \\[D](d) (note) [网址](https://x.y)").map(link => link.id)).toEqual(["a", "b", "c"]);
  expect(remapLinks("[A](quest:a) [B](a) (quest:a) (quest:b)", id => id === "a" ? "z" : undefined)).toBe("[A](quest:z) [B](z) (quest:z) (quest:b)");
});

it("reports missing quests, too many rows and links nobody can tap", () => {
  const codes = (source: ReturnType<typeof book>, id: "adrift" | "journal" = "adrift") =>
    validate(source.config, context({ lang: source.lang, skin: { ...source.skin, id } })).filter(issue => issue.code.startsWith("related.")).map(issue => [issue.code, issue.severity]);
  expect(codes(book())).toEqual([]);
  // Text written before links existed must not stop an export.
  expect(codes(book("[x](quest:gone) [注](备注) [y](note)"))).toEqual([["related.link", "warning"]]);
  const gone = book();
  quest(gone.config, "nether").related!.quests = ["gone"];
  expect(codes(gone)).toEqual([["related.missing", "error"]]);
  const off = book("[x](quest:supplies)");
  delete quest(off.config, "nether").related;
  expect(codes(off)).toEqual([["related.off", "warning"]]);
  expect(codes(off, "journal")).toEqual([]);
  const many = book();
  quest(many.config, "nether").related!.quests = many.config.campaigns[0].quests.filter(entry => entry.id !== "nether").slice(0, 4).map(entry => entry.id);
  many.lang.en_US[quest(many.config, "nether").descriptionKey] = `[x](quest:${many.config.campaigns[0].quests.filter(entry => entry.id !== "nether")[4].id})`;
  expect(codes(many)).toEqual([["related.many", "warning"]]);
  const spoiler = book("(quest:supplies)");
  quest(spoiler.config, "supplies").visibility = "secret";
  expect(codes(spoiler)).toEqual([["related.spoiler", "info"]]);
});
