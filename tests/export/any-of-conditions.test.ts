import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decode } from "fast-png";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import { canonicalize } from "../../src/export/configJs";
import { detailLanguage } from "../../src/export/detailUi";
import { buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { carouselReleaseIds } from "../../src/export/releaseIcons";
import { carouselFrames, conditionIcon } from "../../src/editor/releaseArt";
import { conditionSummary } from "../../src/editor/forms/summaries";
import { carouselKey, carouselMembers, conditionTargets, questCarousel, withTargets } from "../../src/schema/anyOf";
import { newIdentity } from "../../src/store/progressMode";
import { parseConfig, questConfigSchema, type Condition } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { ITEM_FAMILIES, itemFamily } from "../../src/skin/itemFamilies";
import { skinView } from "../../src/skin/vanilla-icons";
import { ItemStack, loadRuntime } from "../runtime/chest-harness";
import { loadPublicFrame, loadTemplate, node, withLang } from "../helpers";

const logs = itemFamily("logs")!;

function find(control: unknown, name: string, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (!control || typeof control !== "object") return out;
  for (const [key, child] of Object.entries(control)) {
    if (key === name && child && typeof child === "object") out.push(child as Record<string, unknown>);
    find(child, name, out);
  }
  return out;
}

function project(conditions: unknown[]) {
  const config = parseConfig({
    schemaVersion: 2,
    campaigns: [{
      id: "trail",
      titleKey: "tzgq.campaign.trail.title",
      progressMode: "solo",
      chapters: [{ id: "ch1", titleKey: "tzgq.campaign.trail.ch1", icon: "minecraft:oak_log", order: 1, pages: [{ id: "p1", width: 260, height: 220, edges: [] }] }],
      quests: [node("q1", { chapterId: "ch1", pageId: "p1", x: 60, y: 80, icon: "minecraft:oak_log", conditions: conditions as Condition[] })],
    }],
  });
  return { config, lang: withLang(config).lang };
}

function solidPng(r: number, g: number, b: number) {
  const rgba = new Uint8Array(64 * 64 * 4);
  for (let i = 0; i < 64 * 64; i++) rgba.set([r, g, b, 255], i * 4);
  return encodePNG(rgba, 64, 64);
}

const anyLog = { id: "c1", type: "collect", itemId: "minecraft:oak_log", itemIds: logs.members.slice(1), itemTag: "minecraft:logs", group: "logs", count: 8 };

describe("any-of conditions: schema, config and names", () => {
  it("accepts alternatives on every targeted condition and keeps the primary id first", () => {
    const { config } = project([
      anyLog,
      { id: "c2", type: "break_block", blockId: "minecraft:coal_ore", blockIds: ["minecraft:deepslate_coal_ore"], count: 3 },
      { id: "c3", type: "kill", entityId: "minecraft:zombie", entityIds: ["minecraft:husk", "minecraft:drowned"], count: 2 },
      { id: "c4", type: "use_item", itemId: "minecraft:oak_planks", itemTag: "minecraft:planks", count: 1 },
    ]);
    const [collect, broken, kill] = config.campaigns[0].quests[0].conditions;
    expect(conditionTargets(collect)[0]).toBe("minecraft:oak_log");
    expect(conditionTargets(collect)).toHaveLength(logs.members.length);
    expect(conditionTargets(broken)).toEqual(["minecraft:coal_ore", "minecraft:deepslate_coal_ore"]);
    expect(conditionTargets(kill)).toEqual(["minecraft:zombie", "minecraft:husk", "minecraft:drowned"]);
    expect(validate(config, withLang(config)).filter(issue => issue.severity === "error")).toEqual([]);
  });

  it("rejects alternatives on a kill-by-family condition and malformed ids", () => {
    const base = project([]).config as unknown as { campaigns: { quests: { conditions: unknown[] }[] }[] };
    base.campaigns[0].quests[0].conditions = [{ id: "c1", type: "kill", family: "undead", entityIds: ["minecraft:zombie"], count: 1 }];
    expect(questConfigSchema.safeParse(base).success).toBe(false);
    base.campaigns[0].quests[0].conditions = [{ id: "c1", type: "collect", itemId: "minecraft:oak_log", itemIds: ["Oak Log"], count: 1 }];
    expect(questConfigSchema.safeParse(base).success).toBe(false);
  });

  it("exports ids and itemTag only when the condition really has alternatives", () => {
    const { config } = project([anyLog, { id: "c2", type: "collect", itemId: "minecraft:dirt", count: 1 }]);
    const canon = canonicalize(config) as { campaigns: { quests: { conditions: Record<string, unknown>[] }[] }[] };
    const [first, second] = canon.campaigns[0].quests[0].conditions;
    expect(first).toMatchObject({ itemId: "minecraft:oak_log", ids: [...logs.members], itemTag: "minecraft:logs" });
    expect(first).not.toHaveProperty("group");
    expect(second).not.toHaveProperty("ids");
    expect(second).not.toHaveProperty("itemTag");
  });

  it("names a family by its group and a custom list by its members", () => {
    const { config, lang } = project([
      anyLog,
      { id: "c2", type: "kill", entityId: "minecraft:zombie", entityIds: ["minecraft:husk"], count: 2 },
      { id: "c3", type: "break_block", blockId: "minecraft:stone", blockIds: ["minecraft:granite", "minecraft:diorite", "minecraft:andesite"], count: 4 },
    ]);
    const ui = (file: string) => Object.fromEntries(readFileSync(`public/template/Quests_RP/texts/${file}.lang`, "utf8").split(/\r?\n/)
      .filter(line => line.includes("=") && !line.startsWith("#")).map(line => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
    const strings = detailLanguage([{ id: "q1", quest: config.campaigns[0].quests[0] }],
      { en_US: { ...ui("en_US"), ...lang.en_US }, zh_CN: { ...ui("zh_CN"), ...lang.zh_CN } });
    expect(strings.zh_CN["tzgq.detail.q1.condition.0"]).toContain("任意原木");
    expect(strings.en_US["tzgq.detail.q1.condition.0"]).toContain("Any Log");
    expect(strings.zh_CN["tzgq.detail.q1.condition.1"]).toMatch(/僵尸\/尸壳/);
    expect(strings.zh_CN["tzgq.detail.q1.condition.2"]).toContain("等 4 种");
    const summary = conditionSummary(config.campaigns[0].quests[0].conditions[0], { locale: "zh_CN", lang });
    expect(summary).toContain("任意原木");
  });

  it("editor helper clears the group when alternatives are edited by hand", () => {
    const { config } = project([anyLog]);
    const entry = config.campaigns[0].quests[0].conditions[0] as Extract<Condition, { type: "collect" }>;
    const edited = withTargets(entry, entry.itemId, ["minecraft:spruce_log"]) as Extract<Condition, { type: "collect" }>;
    expect(edited.itemIds).toEqual(["minecraft:spruce_log"]);
    expect(edited.group).toBeUndefined();
    expect(edited.itemTag).toBeUndefined();
    const cleared = withTargets(entry, entry.itemId, []) as Extract<Condition, { type: "collect" }>;
    expect(cleared).not.toHaveProperty("itemIds");
  });

  it("every built-in family lists unique namespaced members", () => {
    for (const family of ITEM_FAMILIES) {
      expect(new Set(family.members).size).toBe(family.members.length);
      for (const id of family.members) expect(id).toMatch(/^minecraft:[a-z0-9_]+$/);
    }
  });
});

describe("any-of conditions: carousel art", () => {
  it("stitches member release art into one strip used by the detail target slot", async () => {
    const { config, lang } = project([
      { id: "c1", type: "break_block", blockId: "minecraft:oak_log", blockIds: ["minecraft:spruce_log", "minecraft:birch_log"], count: 3 },
      { id: "c2", type: "kill", family: "undead", count: 2 },
    ]);
    const [blocks, family] = config.campaigns[0].quests[0].conditions;
    const ids = carouselReleaseIds(config);
    expect(ids).toContain("minecraft:spruce_log");
    expect(ids).toContain("entity:minecraft:zombie");
    const releaseIcons = new Map<string, Uint8Array>([
      ["minecraft:oak_log", solidPng(160, 120, 60)],
      ["minecraft:spruce_log", solidPng(90, 60, 30)],
      ["minecraft:birch_log", solidPng(220, 220, 200)],
      ["entity:minecraft:zombie", solidPng(40, 140, 60)],
      ["minecraft:skeleton_spawn_egg", solidPng(200, 200, 200)],
    ]);
    const { files } = await buildPackFiles({
      config, lang, skin: skinView("btb"), loadFrame: loadPublicFrame, template: loadTemplate(), releaseIcons,
      identity: {
        name: "Any-of", version: [1, 0, 0],
        bpHeader: "68000000-0000-4000-8000-000000000001", bpData: "68000000-0000-4000-8000-000000000002",
        bpScript: "68000000-0000-4000-8000-000000000003", rpHeader: "68000000-0000-4000-8000-000000000004",
        rpModule: "68000000-0000-4000-8000-000000000005",
      },
    });
    const blockMembers = carouselMembers(blocks)!;
    const blockStrip = `textures/tzgq/strips/${carouselKey(blockMembers.kind, blockMembers.ids)}`;
    expect(decode(files.get(`Quests_RP/${blockStrip}.png`)!).width).toBe(3 * 64);
    const familyMembers = carouselMembers(family)!;
    const familyStrip = `textures/tzgq/strips/${carouselKey(familyMembers.kind, familyMembers.ids)}`;
    expect(decode(files.get(`Quests_RP/${familyStrip}.png`)!).width).toBe(2 * 64);

    const ui = expandChestTemplates(JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!)));
    const data = Object.assign({}, ...ui.tzgq_quest_book.controls[0].tzgq_data.controls);
    const detailKey = Object.keys(data).find(key => key.startsWith("tzgq_detail_"))!;
    const body = Object.assign({}, ...Object.assign({}, ...data[detailKey].controls).body.controls);
    expect(body.condition_icon_0).toMatchObject({ texture: blockStrip, uv: "@chest.tzgq_flip_3_64" });
    expect(body.condition_icon_1).toMatchObject({ texture: familyStrip, uv: "@chest.tzgq_flip_2_64" });

    // The quest icon (oak log) is one of the block members, so the node rotates too.
    const pageKey = Object.keys(data).find(key => key.startsWith("tzgq_page_"))!;
    const node = find(data[pageKey], "icon").find(control => control.texture === blockStrip);
    expect(node).toMatchObject({ uv: "@chest.tzgq_flip_3_64" });

    // Ready-to-submit nodes: badge control plus the copied active frame.
    expect(find(data[pageKey], "node_status")[0]).toMatchObject({ texture: "textures/tzgq/status_badge_n" });
    expect(files.get("Quests_RP/textures/tzgq/status_badge_r.png"))
      .toEqual(files.get("Quests_RP/textures/tzgq/start_badge_ready.png"));
    expect(files.has("Quests_RP/textures/tzgq/start_frame_circle_active_ready.png")).toBe(true);

    const configJs = new TextDecoder().decode(files.get("Quests_BP/scripts/config/quests_config.js")!);
    expect(configJs).toContain('"ids"');
  });

  it("rotates the same strips in the journal's detail, heading and flowchart, with entity art before eggs", async () => {
    const { config, lang } = project([
      { id: "c1", type: "kill", entityId: "minecraft:zombie", entityIds: ["minecraft:husk"], count: 2 },
      { id: "c2", type: "interact_entity", entityId: "minecraft:cow", count: 1 },
    ]);
    config.campaigns[0].quests[0].icon = "minecraft:oak_log";
    config.campaigns[0].quests[0].iconIds = ["minecraft:birch_log"];
    const { chestUi } = await buildPackFiles({
      config, lang, skin: skinView("journal"), loadFrame: loadPublicFrame, template: loadTemplate(), identity: newIdentity(),
      releaseIcons: new Map([
        ["minecraft:oak_log", solidPng(160, 120, 60)], ["minecraft:birch_log", solidPng(220, 220, 200)],
        ["entity:minecraft:zombie", solidPng(40, 140, 60)], ["entity:minecraft:husk", solidPng(140, 120, 60)],
        ["entity:minecraft:cow", solidPng(80, 60, 40)], ["minecraft:cow_spawn_egg", solidPng(1, 2, 3)],
      ]),
    });
    const all: Record<string, unknown>[] = [];
    const walk = (value: unknown) => {
      if (!value || typeof value !== "object") return;
      if (typeof (value as Record<string, unknown>).texture === "string") all.push(value as Record<string, unknown>);
      Object.values(value).forEach(walk);
    };
    walk(chestUi);
    const quest = questCarousel(config.campaigns[0].quests[0])!;
    const kill = carouselMembers(config.campaigns[0].quests[0].conditions[0])!;
    const using = (key: string) => all.filter(control => control.texture === `textures/tzgq/strips/${key}`);
    expect(using(carouselKey(kill.kind, kill.ids))).toEqual([expect.objectContaining({ uv: "@chest.tzgq_flip_2_64" })]);
    // The heading on the right page and the flowchart node.
    expect(using(carouselKey(quest.kind, quest.ids)).map(control => control.uv)).toEqual(["@chest.tzgq_flip_2_64", "@chest.tzgq_flip_2_64"]);
    expect(all.some(control => control.texture === "textures/tzgq/icons/entity_cow")).toBe(true);
    expect(all.some(control => String(control.texture).endsWith("cow_spawn_egg"))).toBe(false);
  });

  it("preserves explicit icon alternatives and exports their own ordered node carousel", async () => {
    const { config, lang } = project([{ id: "c1", type: "checkmark" }]);
    const quest = config.campaigns[0].quests[0];
    quest.icon = "custom_first";
    quest.iconIds = ["minecraft:diamond"];
    const parsed = parseConfig(config);
    expect(parsed.campaigns[0].quests[0].iconIds).toEqual(quest.iconIds);
    const { kind, ids } = questCarousel(quest)!;
    const strip = `textures/tzgq/strips/${carouselKey(kind, ids)}`;
    const { files, chestUi } = await buildPackFiles({
      config: parsed, lang, skin: skinView("btb"), loadFrame: loadPublicFrame, template: loadTemplate(), identity: newIdentity(),
      uploads: new Map([["custom_first", solidPng(255, 0, 0)]]),
      releaseIcons: new Map([["minecraft:diamond", solidPng(0, 255, 0)]]),
    });
    const image = decode(files.get(`Quests_RP/${strip}.png`)!);
    expect(image.width).toBe(128);
    expect([...image.data.slice(0, 4)]).toEqual([255, 0, 0, 255]);
    expect([...image.data.slice(64 * 4, 65 * 4)]).toEqual([0, 255, 0, 255]);
    expect(find(expandChestTemplates(chestUi), "icon")).toContainEqual(expect.objectContaining({
      texture: strip, uv: "@chest.tzgq_flip_2_64",
    }));
  });

  it("keeps the static primary art when sequences are turned off", async () => {
    const { config, lang } = project([
      { id: "c1", type: "collect", itemId: "minecraft:oak_log", itemIds: ["minecraft:spruce_log"], count: 1 },
    ]);
    const { files } = await buildPackFiles({
      config, lang, skin: skinView("btb"), loadFrame: loadPublicFrame, template: loadTemplate(), animateIconSequences: false,
      releaseIcons: new Map([["minecraft:oak_log", solidPng(1, 2, 3)], ["minecraft:spruce_log", solidPng(4, 5, 6)]]),
      identity: {
        name: "Any-of", version: [1, 0, 0],
        bpHeader: "68000000-0000-4000-8000-000000000001", bpData: "68000000-0000-4000-8000-000000000002",
        bpScript: "68000000-0000-4000-8000-000000000003", rpHeader: "68000000-0000-4000-8000-000000000004",
        rpModule: "68000000-0000-4000-8000-000000000005",
      },
    });
    expect([...files.keys()].some(path => path.includes("/strips/anyof_"))).toBe(false);
  });
});

describe("any-of conditions: editor node carousel", () => {
  it("lists one editor image per member when the quest icon belongs to an any-of condition", () => {
    const quest = { icon: "minecraft:oak_log", conditions: [{ id: "c", type: "collect", itemId: "minecraft:oak_log", itemIds: ["minecraft:spruce_log"], count: 1 }] as Condition[] };
    const urls = { "minecraft:oak_log": "data:image/png;base64,oak", "minecraft:spruce_log": "data:image/png;base64,spruce" };
    expect(carouselFrames(quest, urls)).toEqual(["data:image/png;base64,oak", "data:image/png;base64,spruce"]);
    expect(carouselFrames({ ...quest, icon: "minecraft:diamond" }, urls)).toBeUndefined();
    expect(carouselFrames(quest, urls, undefined, new Set(["minecraft:oak_log"]))).toBeUndefined();
  });
});

it("shows entity art, not the spawn egg, for a condition target in the editor", () => {
  const art = { blocks: new Set<string>(), items: new Set(["zombie_spawn_egg", "cow_spawn_egg", "allay_spawn_egg"]), entities: new Set(["zombie", "husk", "cow"]) };
  const many = conditionIcon({ id: "a", type: "kill", entityId: "minecraft:zombie", entityIds: ["minecraft:husk"], count: 1 }, {}, art);
  expect(many.sequence?.map(url => url.slice(url.indexOf("entities/")))).toEqual(["entities/zombie.png", "entities/husk.png"]);
  expect(conditionIcon({ id: "b", type: "interact_entity", entityId: "minecraft:cow", count: 1 }, {}, art).icon).toMatch(/entities\/cow\.png$/);
  expect(conditionIcon({ id: "c", type: "tame", entityId: "minecraft:allay", count: 1 }, {}, art).icon).toMatch(/allay_spawn_egg/);
});

describe("any-of conditions: runtime", () => {
  const helpers = loadRuntime<{
    collectCount: (counts: Map<string, number>, condition: unknown) => number;
    itemEventKeys: (id: string, stack: unknown) => string[];
    itemMatches: (condition: unknown, stack: unknown) => boolean;
  }>("conditions/index.js", ["collectCount", "itemEventKeys", "itemMatches"], {});
  const config = loadRuntime<{ indexCampaignEvents: (quests: unknown[]) => { events: Map<string, unknown[]>; kills: Map<string, unknown[]> } }>(
    "config/index.js", ["indexCampaignEvents"], { config: { schemaVersion: 2, campaigns: [] } });

  const tagged = (typeId: string, tags: string[]) => Object.assign(new ItemStack(typeId, 1), {
    hasTag: (tag: string) => tags.includes(tag),
    getTags: () => tags,
  });

  it("sums every member and every tagged stack toward one collect count", () => {
    const counts = new Map([["minecraft:oak_log", 3], ["minecraft:birch_log", 2], ["mod:ebony_log", 4], ["minecraft:dirt", 9]]) as Map<string, number> & { samples?: Map<string, unknown> };
    counts.samples = new Map([["mod:ebony_log", tagged("mod:ebony_log", ["minecraft:logs"])], ["minecraft:dirt", tagged("minecraft:dirt", [])]]);
    const condition = { type: "collect", itemId: "minecraft:oak_log", ids: ["minecraft:oak_log", "minecraft:birch_log"], itemTag: "minecraft:logs", count: 8 };
    expect(helpers.collectCount(counts, condition)).toBe(9);
    expect(helpers.collectCount(counts, { ...condition, sameItem: true })).toBe(4);
    counts.delete("mod:ebony_log");
    expect(helpers.collectCount(counts, { ...condition, sameItem: true })).toBe(3);
    expect(helpers.collectCount(counts, { type: "collect", itemId: "minecraft:oak_log", count: 1 })).toBe(3);
    expect(helpers.itemMatches(condition, tagged("mod:ebony_log", ["minecraft:logs"]))).toBe(true);
    expect(helpers.itemMatches(condition, tagged("minecraft:dirt", []))).toBe(false);
  });

  it("indexes every id and the item tag, and credits a condition once per event", () => {
    const use = { id: "u", type: "use_item", itemId: "minecraft:oak_planks", ids: ["minecraft:oak_planks", "minecraft:spruce_planks"], itemTag: "minecraft:planks", count: 2 };
    const kill = { id: "k", type: "kill", entityId: "minecraft:zombie", ids: ["minecraft:zombie", "minecraft:husk"], count: 1 };
    const brk = { id: "b", type: "break_block", blockId: "minecraft:coal_ore", ids: ["minecraft:coal_ore", "minecraft:deepslate_coal_ore"], count: 1 };
    const quest = { id: "q1", conditions: [use, kill, brk] };
    const { events, kills } = config.indexCampaignEvents([quest]);
    expect([...events.keys()].sort()).toEqual([
      "break_block:minecraft:coal_ore", "break_block:minecraft:deepslate_coal_ore",
      "kill:minecraft:husk", "kill:minecraft:zombie",
      "use_item:#minecraft:planks", "use_item:minecraft:oak_planks", "use_item:minecraft:spruce_planks",
    ]);
    expect([...kills.keys()].sort()).toEqual(["minecraft:husk", "minecraft:zombie"]);
    const keys = helpers.itemEventKeys("minecraft:spruce_planks", tagged("minecraft:spruce_planks", ["minecraft:planks", "minecraft:wooden"]));
    expect(keys).toEqual(["minecraft:spruce_planks", "#minecraft:planks", "#minecraft:wooden"]);
    const matched = new Set(keys.flatMap(key => events.get(`use_item:${key}`) ?? []));
    expect(matched.size).toBe(1);
  });
});

describe("nearby block conditions", () => {
  const entry = { id: "near", type: "nearby_block", blockId: "minecraft:stone" };
  it("defaults to six blocks and one match, and validates limits", () => {
    expect(project([entry]).config.campaigns[0].quests[0].conditions[0]).toMatchObject({ radius: 6, count: 1 });
    for (const invalid of [{ radius: 1 }, { radius: 9 }, { radius: 4.5 }, { count: 0 }, { blockId: "" }]) {
      expect(() => project([{ ...entry, ...invalid }])).toThrow();
    }
  });
  it("exports the optional poller, any-of filter and localized player details", async () => {
    const input = project([{ ...entry, blockIds: ["minecraft:dirt"], dimensionId: "minecraft:overworld", count: 2 }]);
    const { files } = await buildPackFiles({ ...input, skin: skinView("btb"), loadFrame: loadPublicFrame,
      template: loadTemplate(), identity: newIdentity() });
    const read = (name: string) => new TextDecoder().decode(files.get(name));
    expect(read("Quests_BP/scripts/generated/pollers.js")).toContain('registerPoller("nearby_block", startNearby)');
    expect(read("Quests_BP/scripts/conditions/nearbyBlock.js")).toContain("getBlocks");
    const canon = canonicalize(input.config) as { campaigns: { quests: { conditions: unknown[] }[] }[] };
    expect(canon.campaigns[0].quests[0].conditions[0]).toMatchObject({
      ids: ["minecraft:stone", "minecraft:dirt"], radius: 6, count: 2, dimensionId: "minecraft:overworld",
    });
    expect(read("Quests_RP/texts/zh_CN.lang")).toContain("半径 6 格内至少有 2 个");
    expect(read("Quests_RP/texts/en_US.lang")).toContain("within a radius of 6 blocks");
  });
});

it("exports single-type collection only with alternatives and repeats the amount in the summary", async () => {
  const single = { id: "c2", type: "collect", itemId: "minecraft:oak_log", count: 4, sameItem: true };
  const { config, lang } = project([
    { ...single, id: "c1", itemIds: ["minecraft:birch_log"] }, single,
    { ...single, id: "c3", itemTag: "minecraft:logs" },
  ]);
  const quest = config.campaigns[0].quests[0];
  const expected = "收集 4 个 橡木原木 或 4 个 白桦树原木";
  expect(conditionSummary(quest.conditions[0], { locale: "zh_CN" })).toBe(expected);
  expect(detailLanguage([{ id: "q1", quest }], lang).zh_CN["tzgq.detail.q1.condition.0"]).toBe(expected);
  expect(validate(config, withLang(config))).toContainEqual(expect.objectContaining({ code: "collect.noAlternatives", severity: "info" }));
  const { conditions } = canonicalize(config).campaigns[0].quests[0] as { conditions: { sameItem?: true }[] };
  expect(conditions.map(c => c.sameItem)).toEqual([true, undefined, true]);
  const { files } = await buildPackFiles({ config, lang, skin: skinView("btb"), loadFrame: loadPublicFrame,
    template: loadTemplate(), identity: newIdentity("Single") });
  const runtime = new TextDecoder().decode(files.get("Quests_BP/scripts/conditions/index.js"));
  expect(runtime).toContain("function matchingTypes");
  expect(runtime).not.toContain("@same");
});
