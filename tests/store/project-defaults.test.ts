import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import { db } from "../../src/store/db";
import { useEditor } from "../../src/store/editorStore";

it("creates independent Japanese defaults alongside English and Chinese and switches the preview", async () => {
  useEditor.setState({ siteLocale: "ja_JP", locale: "en_US" });
  const editor = useEditor.getState();
  await editor.createProject(undefined, "blank");
  const id = editor.addQuest(40, 40);
  expect(id).toBeTruthy();
  expect(editor.generateChain(2, "x", undefined, { x: 120, y: 120 })).toBe(true);
  const { name, lang, config, projectId, siteLocale } = useEditor.getState();
  expect(siteLocale).toBe("ja_JP");
  expect(name).toBe("無題のプロジェクト");
  expect(useEditor.getState().locale).toBe("ja_JP");
  const campaign = config.campaigns[0];
  expect(campaign.quests).toHaveLength(3);
  const english: Record<string, string> = { [campaign.titleKey]: "Quest Book", [campaign.chapters[0].titleKey!]: "First Chapter" };
  const chinese: Record<string, string> = { [campaign.titleKey]: "任务书", [campaign.chapters[0].titleKey!]: "第一章" };
  const japanese: Record<string, string> = { [campaign.titleKey]: "クエストブック", [campaign.chapters[0].titleKey!]: "第1章" };
  for (const quest of campaign.quests) {
    const n = quest.id.split("_").at(-1);
    japanese[quest.titleKey] = quest.id === id ? id : "クエスト" + n;
    japanese[quest.descriptionKey!] = "クエストの条件を達成しましょう。";
    english[quest.titleKey] = quest.id === id ? id : "Quest " + n;
    chinese[quest.titleKey] = quest.id === id ? id : "任务 " + n;
    english[quest.descriptionKey!] = "Complete the task conditions.";
    chinese[quest.descriptionKey!] = "完成任务条件。";
  }
  expect(lang).toEqual({ en_US: english, zh_CN: chinese, ja_JP: japanese });
  await vi.waitFor(async () => {
    const row = await db.projects.get(projectId!);
    expect(row?.lang).toEqual(lang);
    expect(JSON.stringify([row?.lang.en_US, row?.lang.zh_CN])).not.toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}]/u);
  }, { timeout: 3000 });
});

it("tracks sparse translations through copy, rename, deletion and history without filling fallback values", async () => {
  useEditor.setState({ siteLocale: "en_US" });
  const editor = useEditor.getState();
  await editor.createProject("Third locale", "blank");
  const id = editor.addQuest(40, 40)!;
  const current = () => useEditor.getState();
  const original = current().config.campaigns[0].quests[0];
  editor.setLocale("fr_FR");
  expect(current().lang.fr_FR).toBeUndefined();
  editor.setConditionText(id, "confirm", "Vérifier");
  editor.setLocale("ja_JP");
  editor.setConditionText(id, "confirm", "確認");
  editor.setConditionText(id, "confirm", "");
  editor.setLang("ja_JP", original.titleKey, "題名");
  const originalKey = current().config.campaigns[0].quests[0].conditions[0].textKey!;
  editor.copyNodes();
  expect(editor.pasteNodes()).toBe(true);
  const copy = current().config.campaigns[0].quests[1];
  const key = copy.conditions[0].textKey!;
  expect(current().lang.fr_FR).toEqual({ [originalKey]: "Vérifier", [key]: "Vérifier" });
  expect(current().lang.ja_JP[copy.titleKey]).toBe("題名");
  expect(current().lang.ja_JP[key]).toBeUndefined();
  editor.rename("quest", copy.id, "renamed");
  const renamed = current().config.campaigns[0].quests[1];
  expect(renamed.id).toBe("renamed");
  expect(current().lang.fr_FR[key]).toBeUndefined();
  expect(current().lang.fr_FR[renamed.conditions[0].textKey!]).toBe("Vérifier");
  expect(current().lang.ja_JP[renamed.titleKey]).toBe("題名");
  const before = current().lang;
  editor.select({ kind: "quest", id: renamed.id });
  editor.deleteSelection();
  const after = current().lang;
  for (const bucket of Object.values(after)) {
    expect(bucket[renamed.titleKey]).toBeUndefined();
    expect(bucket[renamed.conditions[0].textKey!]).toBeUndefined();
  }
  expect(after.ja_JP[original.titleKey]).toBe("題名");
  editor.undo();
  expect(current().lang).toEqual(before);
  editor.redo();
  expect(current().lang).toEqual(after);
});
