import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import { db } from "../../src/store/db";
import { useEditor } from "../../src/store/editorStore";

it("persists only English and Chinese defaults when creating a project and quests in Japanese UI", async () => {
  useEditor.setState({ siteLocale: "ja_JP", locale: "en_US" });
  const editor = useEditor.getState();
  await editor.createProject(undefined, "blank");
  const id = editor.addQuest(40, 40);
  expect(id).toBeTruthy();
  expect(editor.generateChain(2, "x", undefined, { x: 120, y: 120 })).toBe(true);
  const { name, lang, config, projectId, siteLocale } = useEditor.getState();
  expect(siteLocale).toBe("ja_JP");
  expect(name).toBe("Untitled project");
  const campaign = config.campaigns[0];
  expect(campaign.quests).toHaveLength(3);
  const english: Record<string, string> = { [campaign.titleKey]: "Quest Book", [campaign.chapters[0].titleKey!]: "First Chapter" };
  const chinese: Record<string, string> = { [campaign.titleKey]: "任务书", [campaign.chapters[0].titleKey!]: "第一章" };
  for (const quest of campaign.quests) {
    const n = quest.id.split("_").at(-1);
    english[quest.titleKey] = quest.id === id ? id : "Quest " + n;
    chinese[quest.titleKey] = quest.id === id ? id : "任务 " + n;
    english[quest.descriptionKey!] = "Complete the task conditions.";
    chinese[quest.descriptionKey!] = "完成任务条件。";
  }
  expect(lang).toEqual({ en_US: english, zh_CN: chinese });
  await vi.waitFor(async () => {
    const row = await db.projects.get(projectId!);
    expect(row?.lang).toEqual(lang);
    expect(JSON.stringify(row)).not.toMatch(/[\p{Script=Hiragana}\p{Script=Katakana}]/u);
  }, { timeout: 3000 });
});
