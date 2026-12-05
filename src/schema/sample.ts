import { WIDE_PAGE } from "../editor/editGeometry";
import { parseConfig, type QuestConfig, type Quest } from "./quest";
import type { LangPack } from "./lang";

const demoRows = [
  { y: 76, icons: ["wood", "book", "fire", "minecraft:iron_ingot", "minecraft:gold_ingot", "portal", "minecraft:diamond"] },
  { y: 141, icons: ["fire", "minecraft:iron_ingot", "minecraft:gold_ingot", "portal", "minecraft:emerald", "minecraft:obsidian", "wood", "book"] },
  { y: 175, icons: ["sword", "minecraft:iron_ingot", "minecraft:coal", "minecraft:gold_ingot", "minecraft:diamond", "wood"] },
];
const demoPrefix = "tzgq.campaign.trail";
function demoQuest(id: string, x: number, y: number, icon: string, parent?: string): Quest {
  return {
    id, chapterId: "start", pageId: "layout_demo", x, y, icon, shape: "circle",
    titleKey: `${demoPrefix}.${id}`, descriptionKey: `${demoPrefix}.demo_desc`,
    deps: parent ? [parent] : [], conditions: [{ id: "confirm", type: "checkmark" }], rewards: [],
  };
}
const demo = [
  ...demoRows.flatMap(({ y, icons }, row) => icons.map((icon, col) =>
    demoQuest(`demo_${row + 1}_${col + 1}`, (row === 1 ? 32 : 156) + col * 40, y, icon, col ? `demo_${row + 1}_${col}` : undefined))),
  demoQuest("demo_up", 356, 40, "minecraft:obsidian", "demo_1_6"),
  demoQuest("demo_down", 356, 112, "wood", "demo_1_6"),
];

function demoLabels(zh: boolean) {
  return Object.fromEntries([
    [`${demoPrefix}.demo_desc`, zh ? "用于对照节点、依赖连线和任务布局。" : "Compare node artwork, dependency edges and layout."],
    ...demo.map(({ id, titleKey }) => {
      const [, row, col] = id.split("_");
      const title = col ? (zh ? `第 ${row} 排 · ${col}` : `Row ${row} · ${col}`)
        : row === "up" ? (zh ? "上方分支" : "Upper branch") : (zh ? "下方分支" : "Lower branch");
      return [titleKey, title];
    }),
  ]);
}

/** Starter campaigns and a wide visual comparison page. */
export const rawSample = {
  schemaVersion: 1 as const,
  campaigns: [
    {
      id: "trail",
      titleKey: "tzgq.campaign.trail.title",
      progressMode: "solo" as const,
      chapters: [
        { id: "start", titleKey: "tzgq.campaign.trail.start", icon: "book", order: 1, pages: [{ id: "route", width: 158, height: 120 }, { id: "layout_demo", ...WIDE_PAGE }] },
        { id: "beyond", titleKey: "tzgq.campaign.trail.beyond", icon: "portal", order: 2, pages: [{ id: "expedition", width: 158, height: 120 }] },
      ],
      quests: [
        {
          id: "ready", chapterId: "start", pageId: "route", x: 36, y: 60,
          titleKey: "tzgq.campaign.trail.ready", descriptionKey: "tzgq.campaign.trail.ready_desc",
          icon: "book", shape: "normal" as const, deps: [], conditions: [{ id: "confirm", type: "checkmark" as const }],
          rewards: [
            { id: "torch", type: "item" as const, itemId: "minecraft:torch", count: 4 },
            { id: "xp", type: "xp" as const, unit: "levels" as const, amount: 2 },
          ],
        },
        {
          id: "supplies", chapterId: "start", pageId: "route", x: 112, y: 40,
          titleKey: "tzgq.campaign.trail.supplies", descriptionKey: "tzgq.campaign.trail.supplies_desc",
          icon: "wood", shape: "circle" as const, deps: ["ready"],
          conditions: [{ id: "planks", type: "collect" as const, itemId: "minecraft:oak_planks", count: 4, consume: true }],
          rewards: [{ id: "torches", type: "item" as const, itemId: "minecraft:torch", count: 8 }],
        },
        {
          id: "hunter", chapterId: "start", pageId: "route", x: 112, y: 91,
          titleKey: "tzgq.campaign.trail.hunter", descriptionKey: "tzgq.campaign.trail.hunter_desc",
          icon: "sword", shape: "circle" as const, deps: ["ready"],
          conditions: [{ id: "zombies", type: "kill" as const, entityId: "minecraft:zombie", count: 2 }],
          rewards: [{ id: "xp", type: "xp" as const, unit: "points" as const, amount: 12 }],
        },
        {
          id: "nether", chapterId: "beyond", pageId: "expedition", x: 36, y: 60,
          titleKey: "tzgq.campaign.trail.nether", descriptionKey: "tzgq.campaign.trail.nether_desc",
          icon: "portal", shape: "circle" as const, deps: ["supplies", "hunter"], depMode: "any" as const,
          conditions: [{ id: "visit", type: "reach_dimension" as const, dimensionId: "minecraft:nether" }], rewards: [],
        },
        {
          id: "wastes", chapterId: "beyond", pageId: "expedition", x: 112, y: 60,
          titleKey: "tzgq.campaign.trail.wastes", descriptionKey: "tzgq.campaign.trail.wastes_desc",
          icon: "fire", shape: "circle" as const, deps: ["nether"],
          conditions: [
            { id: "visit", type: "reach_biome" as const, dimensionId: "minecraft:nether", biomeId: "minecraft:hell" },
            { id: "stone", type: "collect" as const, itemId: "minecraft:netherrack", count: 4 },
          ],
          rewards: [{ id: "xp", type: "xp" as const, unit: "levels" as const, amount: 1 }],
        },
        ...demo,
      ],
    },
    {
      id: "rangers",
      titleKey: "tzgq.campaign.rangers.title",
      progressMode: "team" as const,
      chapters: [
        { id: "camp", titleKey: "tzgq.campaign.rangers.camp", icon: "book", order: 1, pages: [{ id: "briefing", width: 158, height: 120 }] },
      ],
      quests: [
        {
          id: "brief", chapterId: "camp", pageId: "briefing", x: 36, y: 60,
          titleKey: "tzgq.campaign.rangers.brief", descriptionKey: "tzgq.campaign.rangers.brief_desc",
          icon: "book", shape: "circle" as const, deps: [], conditions: [{ id: "confirm", type: "checkmark" as const }], rewards: [],
        },
        {
          id: "lighting", chapterId: "camp", pageId: "briefing", x: 112, y: 60,
          titleKey: "tzgq.campaign.rangers.lighting", descriptionKey: "tzgq.campaign.rangers.lighting_desc",
          icon: "wood", shape: "circle" as const, deps: ["brief"],
          conditions: [{ id: "coal", type: "collect" as const, itemId: "minecraft:coal", count: 2 }],
          rewards: [{ id: "torches", type: "item" as const, itemId: "minecraft:torch", count: 8 }],
        },
      ],
    },
  ],
};

export function loadSampleConfig(): QuestConfig {
  return parseConfig(rawSample);
}

export const sampleLang: LangPack = {
  en_US: {
    ...demoLabels(false),
    "tzgq.campaign.trail.title": "The Expedition",
    "tzgq.campaign.trail.start": "Overworld Preparations",
    "tzgq.campaign.trail.beyond": "Through the Portal",
    "tzgq.campaign.trail.ready": "Set Out",
    "tzgq.campaign.trail.ready_desc": "Confirm that you are ready to start the expedition.",
    "tzgq.campaign.trail.supplies": "Field Supplies",
    "tzgq.campaign.trail.supplies_desc": "Submit oak planks to stock the expedition.",
    "tzgq.campaign.trail.hunter": "Night Watch",
    "tzgq.campaign.trail.hunter_desc": "Defeat zombies before setting out.",
    "tzgq.campaign.trail.nether": "Across the Threshold",
    "tzgq.campaign.trail.nether_desc": "Enter the Nether after completing either preparation route.",
    "tzgq.campaign.trail.wastes": "Nether Wastes",
    "tzgq.campaign.trail.wastes_desc": "Open the book in the Nether Wastes and gather netherrack.",
    "tzgq.campaign.rangers.title": "Rangers (Team)",
    "tzgq.campaign.rangers.camp": "Base Camp",
    "tzgq.campaign.rangers.brief": "Briefing",
    "tzgq.campaign.rangers.brief_desc": "Any team member can confirm the briefing.",
    "tzgq.campaign.rangers.lighting": "Light the Camp",
    "tzgq.campaign.rangers.lighting_desc": "Bring coal to light the camp. The first team member to claim the reward receives the torches.",
  },
  zh_CN: {
    ...demoLabels(true),
    "tzgq.campaign.trail.title": "远征",
    "tzgq.campaign.trail.start": "主世界的准备",
    "tzgq.campaign.trail.beyond": "穿过传送门",
    "tzgq.campaign.trail.ready": "准备出发",
    "tzgq.campaign.trail.ready_desc": "确认你已做好远征准备。",
    "tzgq.campaign.trail.supplies": "远征补给",
    "tzgq.campaign.trail.supplies_desc": "提交橡木木板作为远征补给。",
    "tzgq.campaign.trail.hunter": "夜间警戒",
    "tzgq.campaign.trail.hunter_desc": "出发前击败僵尸。",
    "tzgq.campaign.trail.nether": "跨过门槛",
    "tzgq.campaign.trail.nether_desc": "完成任一准备路线后进入下界。",
    "tzgq.campaign.trail.wastes": "下界荒地",
    "tzgq.campaign.trail.wastes_desc": "在下界荒地打开任务书并采集下界岩。",
    "tzgq.campaign.rangers.title": "巡林小队（队伍）",
    "tzgq.campaign.rangers.camp": "营地",
    "tzgq.campaign.rangers.brief": "行动简报",
    "tzgq.campaign.rangers.brief_desc": "任意队员均可确认简报。",
    "tzgq.campaign.rangers.lighting": "点亮营地",
    "tzgq.campaign.rangers.lighting_desc": "带煤来点亮营地。火把由第一位领取奖励的队员获得。",
  },
};
