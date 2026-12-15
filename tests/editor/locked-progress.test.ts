import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { effectiveLockedProgress, lockedProgressSource } from "../../src/schema/lockedProgress";
import { parseLocalDraft } from "../../src/schema/migrate";
import { useEditor } from "../../src/store/editorStore";

it("keeps a missing locked-progress field as complete and writes it only after an edit", async () => {
  await useEditor.getState().createProject();
  const editor = useEditor.getState();
  const campaign = editor.config.campaigns[0];
  const chapter = campaign.chapters[0];
  const quest = campaign.quests[0];
  expect(campaign.lockedProgress).toBeUndefined();
  expect(effectiveLockedProgress(campaign, quest, chapter)).toBe("complete");
  expect(lockedProgressSource(campaign, quest, chapter)).toBe("campaign");
  const opened = JSON.parse(await editor.backupProject());
  expect(JSON.stringify(opened)).not.toContain("lockedProgress");
  const reread = parseLocalDraft(opened.config);
  expect(reread.campaigns[0].lockedProgress).toBeUndefined();
  expect(reread.campaigns[0].chapters[0].lockedProgress).toBeUndefined();
  expect(reread.campaigns[0].quests[0].lockedProgress).toBeUndefined();

  editor.setCampaignLockedProgress("remember");
  editor.updateChapter(chapter.id, { lockedProgress: "afterUnlock" });
  await editor.updateQuest(quest.id, { lockedProgress: "complete" });
  const edited = useEditor.getState().config.campaigns[0];
  expect(effectiveLockedProgress(edited, edited.quests[0], edited.chapters[0])).toBe("complete");
  expect(lockedProgressSource(edited, edited.quests[0], edited.chapters[0])).toBe("quest");
  const text = await useEditor.getState().backupProject();
  await useEditor.getState().restoreProject(text);
  const restored = useEditor.getState().config.campaigns[0];
  expect(restored.lockedProgress).toBe("remember");
  expect(restored.chapters[0].lockedProgress).toBe("afterUnlock");
  expect(restored.quests[0].lockedProgress).toBe("complete");
  const inherited = restored.quests.find(entry => entry.lockedProgress === undefined);
  if (inherited) {
    const owner = restored.chapters.find(entry => entry.id === inherited.chapterId);
    expect(effectiveLockedProgress(restored, inherited, owner)).toBe(owner?.lockedProgress ?? restored.lockedProgress);
  }
});
