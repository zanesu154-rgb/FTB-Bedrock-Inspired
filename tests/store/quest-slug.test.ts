import { expect, it } from "vitest";
import { questSlug, uniqueQuestSlug } from "../../src/editor/questSlug";
import { useEditor } from "../../src/store/editorStore";
import { context, loadSampleConfig } from "../helpers";

it("transliterates Chinese, normalizes English and reserves room for collision suffixes", async () => {
  expect(await questSlug("准备出发")).toBe("zhun_bei_chu_fa");
  expect(await questSlug(" My Quest! 42 ")).toBe("my_quest_42");
  expect(await questSlug("!!!")).toBe("");
  const full = "a".repeat(32);
  expect(uniqueQuestSlug(full, new Set([full, `${"a".repeat(30)}_2`]))).toBe(`${"a".repeat(30)}_3`);
});

it("follows a tracked title, migrates references, then respects manual IDs and export", async () => {
  const config = loadSampleConfig();
  const campaign = config.campaigns[0];
  campaign.chapters[0].pages[0].edges = [{ from: "ready", to: "supplies" }];
  const { lang } = context();
  useEditor.setState({ config, lang, campaignId: campaign.id, projectId: null, automaticQuestIds: ["trail/ready", "trail/supplies"], questIdsFrozen: false });
  const state = useEditor.getState();
  await state.setQuestTitle("ready", "zh_CN", "准备出发");
  const read = () => useEditor.getState().config.campaigns[0];
  expect(read().quests[0]).toMatchObject({ id: "zhun_bei_chu_fa", titleKey: "tzgq.campaign.trail.zhun_bei_chu_fa" });
  expect(read().quests[1].deps).toContain("zhun_bei_chu_fa");
  expect(read().chapters[0].pages[0].edges?.[0].from).toBe("zhun_bei_chu_fa");
  await state.setQuestTitle("supplies", "zh_CN", "准备出发");
  expect(read().quests[1].id).toBe("zhun_bei_chu_fa_2");
  state.rename("quest", "zhun_bei_chu_fa", "manual");
  await state.setQuestTitle("manual", "en_US", "Different Title");
  expect(read().quests[0].id).toBe("manual");
  state.noteExported();
  await state.setQuestTitle("zhun_bei_chu_fa_2", "en_US", "Another Title");
  expect(read().quests[1].id).toBe("zhun_bei_chu_fa_2");
});
