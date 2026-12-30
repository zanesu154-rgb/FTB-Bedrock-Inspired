import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { addCategory, addEntry, addPart, addText, changeParts, copyOfCategory, dropText, moveEntry, moveOverflow, newGuide, removeCategory, sendEntry, setHeading } from "../../src/guide/edit";
import { guideIssues } from "../../src/guide/issues";
import { contentsPages, cutAt, GUIDE_BOOK, guideLines, pageFit, wideTitle } from "../../src/guide/layout";
import { guideKeys, guideSchema, type Guide } from "../../src/guide/schema";
import { buildGuideUi } from "../../src/guide/ui";
import { applyProjectCsv, exportProjectCsv, previewProjectCsv } from "../../src/editor/projectCsv";
import { languageCaption } from "../../src/editor/languageCaption";
import { projectKeys, multilineKeys } from "../../src/schema/projectText";
import { parseConfig } from "../../src/schema/quest";
import { useEditor } from "../../src/store/editorStore";
import { sampleGuide, sampleTexts } from "./sample";

const guide = () => useEditor.getState().config.guide!;
const sentences = (n: number, make: (i: number) => string) => Array.from({ length: n }, (_, i) => make(i + 1)).join("");

/** The sample with one page that holds these texts. */
function withPage(texts: Record<string, string>[]) {
  const lang: Record<string, Record<string, string>> = structuredClone(sampleTexts());
  const book: Guide = changeParts(sampleGuide(), "wire", 0, () => texts.map((_, i) => ({ kind: "text", textKey: "g.p" + i })));
  texts.forEach((text, i) => { for (const [locale, value] of Object.entries(text)) (lang[locale] ??= {})["g.p" + i] = value; });
  return { guide: book, lang };
}
const pagesOf = (book: Guide) => book.entries.find(entry => entry.id === "wire")!.pages;

describe("guide layout", () => {
  it("measures with the numbers of the exported window", () => {
    const ui = JSON.stringify(buildGuideUi("root", "title", { pieces: [], holders: [], folder: "" }));
    expect(ui).toContain(`"offset":[${GUIDE_BOOK.left},${GUIDE_BOOK.top}],"size":[${GUIDE_BOOK.page},`);
    expect(ui).toContain(`"offset":[${GUIDE_BOOK.right},${GUIDE_BOOK.top}],"size":[${GUIDE_BOOK.page},`);
    expect(ui).toContain(`"size":[${GUIDE_BOOK.width},${GUIDE_BOOK.height}]`);
    expect(ui).toContain(`"size":["100%",${GUIDE_BOOK.heading}]`);
  });

  it("counts lines, the heading of the first page and what is too much", () => {
    const { guide: book, lang } = withPage([{ zh_CN: sentences(20, i => `${i}\n`).trimEnd() }]);
    const entry = book.entries.find(item => item.id === "wire")!;
    expect(pageFit(entry, 0, lang, "zh_CN")).toEqual({ height: 28 + 200, from: 0, over: 7 });
    expect(contentsPages([1, 2, 3, 4, 5, 6, 7], { style: "icons", rows: [3, 1] })).toEqual([[[1, 2, 3], [4], [5, 6, 7]]]);
    expect(contentsPages(Array(10).fill(0), { style: "list" }).map(page => page.length)).toEqual([9, 1]);
    expect(wideTitle({ en_US: { a: "Generators and cables" } }, ["en_US"], "a")).toBe(true);
    expect(wideTitle({ en_US: { a: "Cables" } }, ["en_US"], "a")).toBe(false);
  });

  it("cuts between words, never before a mark or inside a colour code", () => {
    const words = sentences(40, () => "generator ");
    const at = cutAt(words, 2);
    expect(guideLines(words.slice(0, at).trimEnd()).length).toBe(2);
    expect(words.slice(at).trimStart()).toMatch(/^generator /);
    expect(cutAt("generator", 0)).toBe(0);
    const chinese = sentences(30, () => "电§l机§r，");
    for (let lines = 1; lines < 8; lines++) expect(chinese.slice(cutAt(chinese, lines))).toMatch(/^(?:电|机|§)/);
  });
});

describe("guide changes", () => {
  it("takes whole parts to the next page", () => {
    const draft = withPage([{ zh_CN: "短" }, { zh_CN: sentences(16, () => "长\n").trimEnd() }]);
    const { guide: next, lang } = moveOverflow(draft, "wire", 0, "zh_CN");
    expect(pagesOf(next).map(page => page.parts.map(part => part.kind === "text" && part.textKey))).toEqual([["g.p0"], ["g.p1"]]);
    expect(lang).toBe(draft.lang);
    expect(moveOverflow({ guide: next, lang }, "wire", 0, "zh_CN").guide).toBe(next);
  });

  it("cuts a text that is too long on its own in every language and loses nothing", () => {
    const zh = "§l" + sentences(40, i => `第${i}句说明发电机。`), en = sentences(20, i => `Sentence ${i} is about generators. `).trim();
    const { guide: next, lang } = moveOverflow(withPage([{ zh_CN: zh, en_US: en }]), "wire", 0, "zh_CN");
    const [first, second] = pagesOf(next).map(page => page.parts[0].kind === "text" ? page.parts[0].textKey : "");
    expect(lang.zh_CN[first] + lang.zh_CN[second].replace(/^§l/, "")).toBe(zh);
    expect(lang.zh_CN[second]).toMatch(/^§l第/);
    expect(lang.en_US[first] + " " + lang.en_US[second]).toBe(en);
    expect(pageFit(next.entries.find(entry => entry.id === "wire")!, 0, lang, "zh_CN").over).toBe(0);
    expect(() => guideSchema.parse(next)).not.toThrow();
  });

  it("breaks and cuts a word that is longer than a line or a page", () => {
    expect(guideLines("a " + "h".repeat(50)).map(line => line.length)).toEqual([1, 21, 21, 8]);
    expect(guideLines("generator generator generator")).toEqual(["generator generator", "generator"]);
    expect(guideLines("iiii".repeat(16))).toHaveLength(2);
    expect(guideLines("机".repeat(15) + "。机")).toEqual(["机".repeat(14), "机。机"]);
    expect(guideLines("§l" + "机".repeat(16) + "§r机")).toEqual(["§l" + "机".repeat(15), "§l机§r机"]);
    expect(guideLines("a\n\nb")).toEqual(["a", "", "b"]);
    const word = "h".repeat(500), draft = withPage([{ zh_CN: word }]);
    const { guide: next, lang } = moveOverflow(draft, "wire", 0, "zh_CN");
    expect(pagesOf(next)).toHaveLength(2);
    expect(pagesOf(next).map(page => page.parts[0].kind === "text" ? lang.zh_CN[page.parts[0].textKey] : "").join("")).toBe(word);
  });

  it("makes a page with its first text and takes it away with the last", () => {
    const draft = { guide: sampleGuide(), lang: sampleTexts() }, count = pagesOf(draft.guide).length;
    const { guide: next, lang } = addText(draft, "wire", count + 1, "en_US", "words");
    expect(pagesOf(next).map(page => page.parts.length).slice(count)).toEqual([0, 1]);
    const [part] = pagesOf(next).at(-1)!.parts, key = part.kind === "text" ? part.textKey : "";
    expect(lang.en_US[key]).toBe("words");
    expect(pagesOf(dropText(next, "wire", key))).toEqual(pagesOf(draft.guide));
  });

  it("names the contents, and goes back to the word of the game", () => {
    const named = setHeading({ guide: sampleGuide(), lang: sampleTexts() }, "start", "en_US", "Machines");
    const key = named.guide.categories[0].headingKey!;
    expect(guideKeys(named.guide)).toContain(key);
    expect(copyOfCategory(named, "start").guide.categories[1].headingKey).not.toBe(key);
    expect(setHeading(named, "start", "en_US", "").guide.categories[0].headingKey).toBeUndefined();
  });

  it("copies texts, moves entries between categories and removes a category with its entries", () => {
    const draft = { guide: sampleGuide(), lang: sampleTexts() };
    const copy = copyOfCategory(draft, "start");
    expect(copy.guide.categories.map(item => item.id)).toEqual(["start", copy.id, "power"]);
    const copied = copy.guide.entries.filter(entry => entry.categoryId === copy.id);
    expect(copied).toHaveLength(2);
    expect(copy.lang.en_US[copied[0].titleKey]).toBe("first");
    expect(guideKeys({ ...copy.guide, categories: [], entries: copied }).filter(key => guideKeys(draft.guide).includes(key))).toEqual(["g.title", "g.intro"]);
    const moved = moveEntry(draft.guide, "wire", "first", "after").entries;
    expect(moved.map(entry => entry.id)).toEqual(["first", "wire", "second"]);
    expect(moved[1].categoryId).toBe("start");
    expect(sendEntry(draft.guide, "first", "power").entries.map(entry => entry.id)).toEqual(["second", "wire", "first"]);
    expect(removeCategory(draft.guide, "start").entries.map(entry => entry.id)).toEqual(["wire"]);
    const added = addEntry(addCategory(draft, ["zh_CN", "en_US"]), ["zh_CN", "en_US"], "power", "wire");
    expect(added.guide.entries.at(-1)!.id).toBe(added.id);
  });

  it("warns about a language only for texts of its own", () => {
    const { guide: book, lang } = withPage([{ zh_CN: sentences(20, () => "长\n").trimEnd() }]);
    const issues = guideIssues(book, lang, "zh_CN");
    expect(issues.map(issue => [issue.code, issue.loc?.guide])).toEqual([["guide.page", { kind: "entry", id: "wire", page: 0 }]]);
    expect(guideIssues({ ...book, categories: [] }, lang, "zh_CN").filter(issue => issue.severity === "error").map(issue => issue.code)).toContain("guide.categories");
  });
});

describe("guide projects", () => {
  beforeEach(async () => { await useEditor.getState().boot(); });

  it("has a guide or quests, never both", () => {
    const { guide: book } = newGuide(["zh_CN", "en_US"]);
    expect(parseConfig({ schemaVersion: 2, campaigns: [], guide: book }).guide).toEqual(book);
    expect(() => parseConfig({ schemaVersion: 2, campaigns: [] })).toThrow();
    expect(() => parseConfig({ ...useEditor.getState().config, guide: book })).toThrow();
  });

  it("creates, edits, undoes, saves and restores", async () => {
    await useEditor.getState().createProject("书", "guide", "ja_JP");
    const { projectId, lang } = useEditor.getState();
    expect(useEditor.getState().config.campaigns).toEqual([]);
    expect(Object.keys(lang).sort()).toEqual(["en_US", "ja_JP", "zh_CN"]);
    const [entry] = guide().entries, { guide: next, part } = addPart(guide(), entry.id, 0, "text");
    useEditor.getState().editGuide(next);
    const key = part.kind === "text" ? part.textKey : "";
    useEditor.getState().setLang("zh_CN", key, "一行\n两行");
    // An unfinished guide has a backup like any other.
    useEditor.getState().editGuide({ ...guide(), categories: [], entries: [] });
    expect(useEditor.getState().lang.zh_CN[key]).toBeUndefined();
    await useEditor.getState().restoreProject(await useEditor.getState().backupProject());
    expect(guide().entries).toEqual([]);
    await useEditor.getState().selectProject(projectId!);
    useEditor.getState().undo();
    expect(useEditor.getState().lang.zh_CN[key]).toBe("一行\n两行");
    const text = await useEditor.getState().backupProject();
    await useEditor.getState().restoreProject(text);
    expect(guide()).toEqual(next);
    expect(JSON.parse(text).config.guide).toEqual(next);
  });

  it("has names for its texts and keeps line breaks in the translation table", async () => {
    const config = { schemaVersion: 2 as const, campaigns: [], guide: sampleGuide() }, lang: Record<string, Record<string, string>> = sampleTexts();
    lang.en_US["g.a"] = "one\ntwo";
    expect(projectKeys(config, lang).sort()).toEqual(guideKeys(config.guide).sort());
    expect(multilineKeys(config).has("g.a")).toBe(true);
    for (const key of guideKeys(config.guide)) expect(languageCaption(config, lang, "en_US", key)).toBeTruthy();
    expect(languageCaption(config, lang, "en_US", "g.c")).toEqual({ type: "ui.guide.entry", name: "first 2", field: "ui.guide.text" });
    const { csv } = await exportProjectCsv(config, lang, "en_US", "fr_FR");
    const rows = await previewProjectCsv(config, lang, csv);
    expect(rows.map(row => row.issue).filter(issue => issue !== "csv.empty")).toEqual([]);
    expect(applyProjectCsv(lang, rows).en_US["g.a"]).toBe("one\ntwo");
  });
});
