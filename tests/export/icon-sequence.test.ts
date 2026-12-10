import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decode } from "fast-png";
import { expandChestTemplates } from "../../src/export/chestTemplates";
import {
  buildIconStrip,
  flipBookAnimation,
  flipBookAnimName,
  MAX_SEQUENCE_FRAMES,
  resolveIconControl,
  SEQUENCE_FPS,
} from "../../src/export/iconSequence";
import { buildPack, buildPackFiles } from "../../src/export/mcaddon";
import { encodePNG } from "../../src/export/png";
import { ICON_SEQUENCE_INTERVAL_MS } from "../../src/editor/entityArtMotion";
import { parseConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { skinView } from "../../src/skin/vanilla-icons";
import { unwrapModal, loadPublicFrame, loadTemplate, node, withLang } from "../helpers";

function solidPng(size: number, r: number, g: number, b: number): Uint8Array {
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    rgba[i * 4] = r;
    rgba[i * 4 + 1] = g;
    rgba[i * 4 + 2] = b;
    rgba[i * 4 + 3] = 255;
  }
  return encodePNG(rgba, size, size);
}

function villagerProject() {
  const config = parseConfig({
    schemaVersion: 2,
    campaigns: [{
      id: "trail",
      titleKey: "tzgq.campaign.trail.title",
      progressMode: "solo",
      chapters: [{
        id: "ch1",
        titleKey: "tzgq.campaign.trail.ch1",
        icon: "minecraft:villager_v2",
        order: 1,
        pages: [{ id: "p1", width: 260, height: 220, edges: [] }],
      }],
      quests: [
        node("q1", {
          chapterId: "ch1",
          pageId: "p1",
          x: 60,
          y: 80,
          icon: "minecraft:villager_v2",
          conditions: [
            { id: "c_kill", type: "kill", entityId: "minecraft:villager_v2", count: 1 },
            { id: "c_talk", type: "interact_entity", entityId: "minecraft:zombie_villager_v2", count: 1 },
          ],
          rewards: [
            { id: "r_cmd", type: "command", command: "say hi", textKey: "tzgq.campaign.trail.r_cmd", icon: "minecraft:villager_v2" },
            {
              id: "r_choice",
              type: "choice",
              options: [
                { type: "command", command: "say a", textKey: "tzgq.campaign.trail.opt_a", icon: "minecraft:villager_v2" },
                { type: "xp", amount: 5, unit: "points" },
              ],
            },
          ],
        }),
        node("q2", {
          chapterId: "ch1",
          pageId: "p1",
          x: 160,
          y: 80,
          icon: "minecraft:villager_v2",
          deps: ["q1"],
        }),
      ],
    }],
  });
  const lang = withLang(config).lang;
  lang.en_US["tzgq.campaign.trail.r_cmd"] = "Blessing";
  lang.zh_CN["tzgq.campaign.trail.r_cmd"] = "祝福";
  lang.en_US["tzgq.campaign.trail.opt_a"] = "Option A";
  lang.zh_CN["tzgq.campaign.trail.opt_a"] = "选项 A";
  return { config, lang };
}

describe("icon sequence & multi-variant entity carousel (§2)", () => {
  it("keeps 1-frame sequences as plain image without strip or uv/uv_size", () => {
    const f1 = solidPng(64, 255, 0, 0);
    expect(buildIconStrip({ key: "single", frames: [{ kind: "png", bytes: f1 }] })).toBeUndefined();
    const ctrl = resolveIconControl(
      { key: "single", frames: [{ kind: "texture", texture: "textures/tzgq/icons/torch" }] },
      { offset: [0, 0], size: [20, 20], layer: 5 },
    );
    expect(ctrl).toEqual({
      offset: [0, 0],
      size: [20, 20],
      layer: 5,
      type: "image",
      texture: "textures/tzgq/icons/torch",
    });
    expect(ctrl.uv).toBeUndefined();
    expect(ctrl.uv_size).toBeUndefined();
    expect(SEQUENCE_FPS).toBe(1);
    expect(ICON_SEQUENCE_INTERVAL_MS).toBe(1000);
  });

  it("stitches multi-frame strips horizontally, truncates >16 frames with validation warning, and emits flip_book animation", () => {
    const frames20 = Array.from({ length: 20 }, (_, i) => solidPng(64, i * 10, 100, 200));
    const strip = buildIconStrip({
      key: "many_frames",
      source: "entity_variants",
      frames: frames20.map(bytes => ({ kind: "png", bytes })),
    });
    expect(strip).toBeDefined();
    expect(strip!.frameCount).toBe(MAX_SEQUENCE_FRAMES);
    expect(strip!.frameSize).toBe(64);
    expect(strip!.truncated).toBe(true);
    expect(strip!.originalCount).toBe(20);
    const decoded = decode(strip!.png);
    expect(decoded.width).toBe(16 * 64);
    expect(decoded.height).toBe(64);

    // Check pixel order of frame 0 vs frame 1.
    expect(decoded.data[0]).toBe(0);
    expect(decoded.data[64 * 4]).toBe(10);

    // Validation warning when sequence exceeds 16 frames.
    const { config, lang } = villagerProject();
    const issues = validate(config, {
      lang,
      skin: skinView("btb"),
      iconSequenceCounts: new Map([["entity_villager_v2", 20]]),
    });
    expect(issues.some(issue => issue.code === "icon.sequenceLimit" && issue.severity === "warning")).toBe(true);

    // Animation definition matches spec.
    expect(flipBookAnimName(7, 64)).toBe("tzgq_flip_7_64");
    expect(flipBookAnimation(7, 64)).toEqual({
      anim_type: "flip_book",
      initial_uv: [0, 0],
      frame_count: 7,
      frame_step: 64,
      fps: 1,
      reversible: false,
      easing: "linear",
    });
  });

  it("routes node, chapter, target, reward, and choice option icons through resolveIconControl and deduplicates strips", async () => {
    const { config, lang } = villagerProject();
    const villagerFrames = Array.from({ length: 7 }, (_, i) => solidPng(64, 20 + i * 30, 80, 140));
    const zombieFrames = Array.from({ length: 7 }, (_, i) => solidPng(64, 40, 120 + i * 15, 60));
    const identity = {
      name: "Villager Carousel",
      version: [1, 0, 0] as [number, number, number],
      bpHeader: "67000000-0000-4000-8000-000000000001",
      bpData: "67000000-0000-4000-8000-000000000002",
      bpScript: "67000000-0000-4000-8000-000000000003",
      rpHeader: "67000000-0000-4000-8000-000000000004",
      rpModule: "67000000-0000-4000-8000-000000000005",
    };

    const baseInput = {
      config,
      lang,
      skin: skinView("btb"),
      identity,
      loadFrame: loadPublicFrame,
      template: loadTemplate(),
      releaseIcons: new Map([
        ["entity:minecraft:villager_v2", villagerFrames[0]],
        ["entity:minecraft:zombie_villager_v2", zombieFrames[0]],
      ]),
    };

    // Animated export (default animateIconSequences = true).
    const animatedInput = {
      ...baseInput,
      releaseIconSequences: new Map([
        ["entity:minecraft:villager_v2", villagerFrames],
        ["entity:minecraft:zombie_villager_v2", zombieFrames],
      ]),
      animateIconSequences: true,
    };
    const { files } = await buildPackFiles(animatedInput);
    const packed = await buildPack(animatedInput);
    expect(packed.bytes.byteLength).toBeGreaterThan(0);

    // Strip PNGs generated once per key with exact 448x64 dimensions.
    const villagerStripBytes = files.get("Quests_RP/textures/tzgq/strips/entity_villager_v2.png");
    const zombieStripBytes = files.get("Quests_RP/textures/tzgq/strips/entity_zombie_villager_v2.png");
    expect(villagerStripBytes).toBeDefined();
    expect(zombieStripBytes).toBeDefined();
    expect(decode(villagerStripBytes!).width).toBe(7 * 64);
    expect(decode(villagerStripBytes!).height).toBe(64);

    // Shared flip_book animation definition exists once in chest_screen.json.
    const rawUi = JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json")!));
    expect(rawUi.tzgq_flip_7_64).toEqual({
      anim_type: "flip_book",
      initial_uv: [0, 0],
      frame_count: 7,
      frame_step: 64,
      fps: 1,
      reversible: false,
      easing: "linear",
    });

    // Check every icon site in expanded chest_screen.json uses the strip & flip_book uv.
    const ui = expandChestTemplates(rawUi);
    const data = Object.assign({}, ...ui.tzgq_quest_book.controls[0].tzgq_data.controls);
    const pageKey = Object.keys(data).find(key => key.startsWith("tzgq_page_"))!;
    const pageGraph = Object.assign({}, ...data[pageKey].controls).graph;
    const pageLayer = Object.assign({}, ...pageGraph.controls).page_layer;
    const pageNodes = Object.assign({}, ...pageLayer.controls);
    const questActionKey = Object.keys(pageNodes).find(key => key.startsWith("action_"))!;
    const questNodeIcon = Object.assign({}, ...pageNodes[questActionKey].controls).icon;
    expect(questNodeIcon).toMatchObject({
      texture: "textures/tzgq/strips/entity_villager_v2",
      uv_size: [64, 64],
      uv: "@chest.tzgq_flip_7_64",
      disable_anim_fast_forward: true,
    });

    const detailKey = Object.keys(data).find(key => key.startsWith("tzgq_detail_"))!;
    const detailBody = Object.assign({}, ...Object.assign({}, ...unwrapModal(data[detailKey]).controls).body.controls);
    expect(detailBody.condition_icon_0).toMatchObject({
      texture: "textures/tzgq/strips/entity_villager_v2",
      uv_size: [64, 64],
      uv: "@chest.tzgq_flip_7_64",
    });
    expect(detailBody.condition_icon_1).toMatchObject({
      texture: "textures/tzgq/strips/entity_zombie_villager_v2",
      uv_size: [64, 64],
      uv: "@chest.tzgq_flip_7_64",
    });
    expect(detailBody.reward_icon_0).toMatchObject({
      texture: "textures/tzgq/strips/entity_villager_v2",
      uv_size: [64, 64],
      uv: "@chest.tzgq_flip_7_64",
    });
    const choiceDialog = Object.assign({}, ...Object.assign({}, ...unwrapModal(detailBody.choice_dialog_1).controls).dialog.controls);
    expect(choiceDialog.option_icon_0).toMatchObject({
      texture: "textures/tzgq/strips/entity_villager_v2",
      uv_size: [64, 64],
      uv: "@chest.tzgq_flip_7_64",
    });

    // When animateIconSequences is false, output is byte-for-byte identical to single-frame baseline.
    const baseline = await buildPack(baseInput);
    const disabled = await buildPack({ ...animatedInput, animateIconSequences: false });
    const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
    expect(hash(disabled.bytes)).toBe(hash(baseline.bytes));

    const { files: disabledFiles } = await buildPackFiles({ ...animatedInput, animateIconSequences: false });
    expect([...disabledFiles.keys()].some(path => path.includes("/strips/"))).toBe(false);
    expect(new TextDecoder().decode(disabledFiles.get("Quests_RP/ui/chest_screen.json")!)).not.toContain("tzgq_flip_");
  });
});
