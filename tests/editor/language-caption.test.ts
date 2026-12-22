import { expect, it } from "vitest";
import { formatLanguageCaption, languageCaption } from "../../src/editor/languageCaption";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import type { QuestConfig } from "../../src/schema/quest";

const labels: Record<string, string> = {
  "ui.quest": "任务", "ui.bounty": "悬赏", "ui.title": "标题", "ui.description": "说明",
  "ui.conditions": "条件", "ui.rewards": "奖励", "ui.packName": "包名", "ui.chapter": "章节",
  "ui.campaign": "系列", "ui.group": "分组",
};

it("names a quest description without showing the storage key", () => {
  const config = loadSampleConfig();
  const parts = languageCaption(config, sampleLang, "zh_CN", "tzgq.campaign.trail.ready_desc");
  expect(parts).toEqual({ type: "ui.quest", name: "准备出发", field: "ui.description" });
  expect(formatLanguageCaption(parts!, key => labels[key])).toBe("任务 · 准备出发 · 说明");
});

it("names bounty and reward text, and keeps the pack name short", () => {
  const config = loadSampleConfig();
  const quest = config.campaigns[0].quests[0];
  quest.rewards = [{ id: "cmd", type: "command", command: "say hi", textKey: "tzgq.campaign.trail.ready.reward.cmd" }];
  const reward = languageCaption(config, sampleLang, "zh_CN", "tzgq.campaign.trail.ready.reward.cmd");
  expect(formatLanguageCaption(reward!, key => labels[key])).toBe("任务 · 准备出发 · 奖励");
  expect(formatLanguageCaption(languageCaption(config, sampleLang, "zh_CN", "pack.name")!, key => labels[key])).toBe("包名");

  const bounty = {
    id: "bounty",     titleKey: "tzgq.bounty.board", icon: "book", slots: 4, refreshMinutes: 5, cooldownMinutes: 5,
    failedCooldownMinutes: 3, abandonCooldownMinutes: 8,
    pools: [{ id: "wood", weight: 1, bounties: [{
      id: "timber", titleKey: "tzgq.bounty.timber", descriptionKey: "tzgq.bounty.timber_desc", icon: "wood",
      weight: 1, reputation: 1, conditions: [{ id: "logs", type: "collect" as const, itemId: "minecraft:oak_log", count: 8 }],
      rewards: [{ id: "pay", type: "item" as const, itemId: "minecraft:emerald", count: 1 }],
    }] }],
  };
  const withBounty = { ...config, bounties: [bounty] } as QuestConfig;
  const lang = { ...sampleLang, zh_CN: { ...sampleLang.zh_CN, "tzgq.bounty.timber": "营地木材征集" } };
  const parts = languageCaption(withBounty, lang, "zh_CN", "tzgq.bounty.timber_desc");
  expect(formatLanguageCaption(parts!, key => labels[key])).toBe("悬赏 · 营地木材征集 · 说明");
});
