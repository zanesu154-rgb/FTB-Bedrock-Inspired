import { describe, expect, it } from "vitest";
import { DETAIL_PROGRESS_START, questDetailUi, rewardCountText } from "../../src/export/detailUi";
import { conditionChoices } from "../../src/editor/forms/EntryCards";
import { validate } from "../../src/schema/validate";
import { prototypeSkin, VANILLA_ICONS } from "../../src/skin/vanilla-icons";
import type { Quest } from "../../src/schema/quest";

function bodyControls(quest: Quest, d = 10) {
  const ui = questDetailUi(quest, quest.id, d);
  const body = ui.controls!.find(c => "body" in c)!.body;
  const map = new Map<string, any>();
  for (const entry of body.controls!) {
    for (const [k, v] of Object.entries(entry)) map.set(k, v);
  }
  return map;
}

function makeQuest(conditions: Quest["conditions"], rewards: Quest["rewards"] = []): Quest {
  return {
    id: "q1",
    chapterId: "ch1",
    pageId: "p1",
    x: 40,
    y: 40,
    titleKey: "tzgq.campaign.c1.q1",
    descriptionKey: "tzgq.campaign.c1.q1_desc",
    icon: "book",
    deps: [],
    conditions,
    rewards,
  };
}

describe("detail count badges and top-right status checkmarks", () => {
  it("hides day and night badges when their own completion checkmark appears", () => {
    const d = 12;
    const conditions = [
      { id: "day", type: "break_block", blockId: "minecraft:oak_log", count: 4, when: { time: "day" } },
      { id: "night", type: "kill", entityId: "minecraft:zombie", count: 5, when: { time: "night" } },
    ] as const;
    const controls = bodyControls(makeQuest([...conditions]), d);
    for (const [index, time] of ["day", "night"].entries()) {
      const slot = d + 5 + index;
      const clock = controls.get(`condition_time_${index}`);
      const checkmark = controls.get(`condition_done_${index}`);
      expect(clock).toMatchObject({ collection_index: slot, texture: `textures/tzgq/time_${time}` });
      expect(clock.bindings).toEqual([
        { binding_type: "collection_details", binding_collection_name: "container_items", binding_condition: "once" },
        { binding_type: "collection", binding_collection_name: "container_items", binding_name: "#hover_text" },
        { binding_type: "view", target_property_name: "#visible", source_property_name: "((#hover_text - '|done|') = #hover_text)" },
      ]);
      expect(checkmark).toMatchObject({ collection_index: slot, texture: "textures/tzgq/start_badge_complete",
        bindings: expect.arrayContaining([{ binding_type: "view", target_property_name: "#visible", source_property_name: "(not ((#hover_text - '|done|') = #hover_text))" }]) });
    }
  });

  it("renders #hover_text count badges for countable conditions without view expressions and omits them for non-countable conditions", () => {
    const d = 12;
    const countable = makeQuest([
      { id: "c0", type: "collect", itemId: "minecraft:oak_planks", count: 4 },
      { id: "c1", type: "kill", entityId: "minecraft:zombie", count: 2 },
      { id: "c2", type: "break_block", blockId: "minecraft:oak_log", count: 3 },
      { id: "c3", type: "place_block", blockId: "minecraft:stone", count: 2 },
      { id: "c4", type: "interact_entity", entityId: "minecraft:villager_v2", count: 1 },
      { id: "c5", type: "scoreboard", objective: "kills", min: 5 },
    ]);
    const controls = bodyControls(countable, d);
    for (let i = 0; i < 6; i++) {
      const panel = controls.get(`condition_count_${i}`);
      expect(panel).toBeDefined();
      expect(panel.type).toBe("collection_panel");
      expect(panel.collection_name).toBe("container_items");
      expect(panel.collection_index).toBeUndefined();
      expect(panel.layer).toBe(5);
      const badge = panel.controls[0].text;
      expect(badge.type).toBe("label");
      expect(badge.text).toBe("#hover_text");
      expect(badge.collection_index).toBe(d + DETAIL_PROGRESS_START + i);
      expect(badge.bindings).toEqual([{
        binding_name: "#hover_text",
        binding_type: "collection",
        binding_collection_name: "container_items",
        binding_condition: "always",
      }]);
      expect(badge.bindings.some((b: any) => b.binding_type === "view")).toBe(false);
      expect(badge.font_scale_factor).toBe(0.5);
      expect(badge.text_alignment).toBe("right");
      expect(badge.shadow).toBe(true);
    }

    const nonCountable = makeQuest([
      { id: "c0", type: "checkmark" },
      { id: "c1", type: "reach_dimension", dimensionId: "minecraft:nether" },
      { id: "c2", type: "reach_height", y: 200, direction: "above" },
      { id: "c3", type: "reach_area", dimensionId: "minecraft:overworld", min: [0, 60, 0], max: [10, 80, 10] },
      { id: "c4", type: "has_tag", tag: "test" },
      { id: "c5", type: "script_event", eventId: "test:hello" },
    ]);
    const ncControls = bodyControls(nonCountable, d);
    for (let i = 0; i < 6; i++) {
      expect(ncControls.has(`condition_count_${i}`)).toBe(false);
    }
  });

  it("renders static reward count badges, shows count=1 items, formats XP levels, and reserves '?' for random rewards", () => {
    const quest = makeQuest(
      [{ id: "c0", type: "checkmark" }],
      [
        { id: "r0", type: "item", itemId: "minecraft:torch", count: 8 },
        { id: "r1", type: "item", itemId: "minecraft:diamond", count: 1 },
        { id: "r2", type: "xp", amount: 50, unit: "points" },
        { id: "r3", type: "xp", amount: 3, unit: "levels" },
      ],
    );
    const controls = bodyControls(quest, 10);

    expect(controls.get("reward_count_0")?.text).toBe("8");
    expect(controls.get("reward_count_0")?.bindings).toBeUndefined();
    // A single item still shows "1", like Java FTB (docs/spec/ftb-parity.md §4).
    expect(controls.get("reward_count_1")?.text).toBe("1");
    expect(controls.get("reward_count_2")?.text).toBe("50");
    expect(controls.get("reward_count_3")?.text).toBe("Lv3");
    expect(rewardCountText({ type: "random" })).toBe("?");
  });

  it("places condition and reward status checkmarks in the top-right corner", () => {
    const quest = makeQuest(
      [{ id: "c0", type: "collect", itemId: "minecraft:oak_planks", count: 4 }],
      [{ id: "r0", type: "item", itemId: "minecraft:torch", count: 8 }],
    );
    const controls = bodyControls(quest, 10);
    // Icon y is 65; top-right badge y is y - 2 = 63.
    expect(controls.get("condition_ready_0").offset[1]).toBe(63);
    expect(controls.get("condition_done_0").offset[1]).toBe(63);
    expect(controls.get("reward_badge_0_available").offset[1]).toBe(63);
    expect(controls.get("reward_badge_0_claimed").offset[1]).toBe(63);
  });

  it("resolves all condition default icons in VANILLA_ICONS without texture.vanilla warnings", () => {
    const required = [
      "minecraft:name_tag",
      "minecraft:oak_sign",
      "minecraft:command_block",
      "minecraft:elytra",
      "minecraft:compass",
      "minecraft:lead",
      "minecraft:ender_pearl",
      "minecraft:iron_pickaxe",
      "minecraft:grass_block",
    ];
    for (const id of required) expect(VANILLA_ICONS[id]).toBeTruthy();
    for (const [, [source]] of Object.entries(conditionChoices)) {
      if (source.startsWith("minecraft:")) expect(VANILLA_ICONS[source]).toBeTruthy();
    }

    const config = {
      schemaVersion: 2 as const,
      campaigns: [{
        id: "c1",
        titleKey: "tzgq.campaign.c1.title",
        progressMode: "solo" as const,
        chapters: [{
          id: "ch1",
          titleKey: "tzgq.campaign.c1.ch1",
          icon: "book",
          order: 1,
          pages: [{ id: "p1", width: 360, height: 240 }],
        }],
        quests: required.map((icon, idx) => ({
          id: `q${idx}`,
          chapterId: "ch1",
          pageId: "p1",
          x: 40 + (idx % 5) * 60,
          y: 50 + Math.floor(idx / 5) * 60,
          titleKey: `tzgq.campaign.c1.q${idx}`,
          descriptionKey: `tzgq.campaign.c1.q${idx}_d`,
          icon,
          deps: [],
          conditions: [{ id: "c1", type: "checkmark" as const }],
          rewards: [],
        })),
      }],
    };
    const lang = {
      en_US: Object.fromEntries([
        ["tzgq.campaign.c1.title", "T"],
        ["tzgq.campaign.c1.ch1", "C"],
        ...required.flatMap((_, i) => [[`tzgq.campaign.c1.q${i}`, `Q${i}`], [`tzgq.campaign.c1.q${i}_d`, `D${i}`]]),
      ]),
      zh_CN: Object.fromEntries([
        ["tzgq.campaign.c1.title", "T"],
        ["tzgq.campaign.c1.ch1", "C"],
        ...required.flatMap((_, i) => [[`tzgq.campaign.c1.q${i}`, `Q${i}`], [`tzgq.campaign.c1.q${i}_d`, `D${i}`]]),
      ]),
    };
    const issues = validate(config, { lang, skin: prototypeSkin() });
    expect(issues.filter(i => i.code === "texture.vanilla")).toEqual([]);
  });
});
