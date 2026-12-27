import { describe, expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import type { UiControl } from "../../src/export/jsonUi";
import { questConfigSchema } from "../../src/schema/quest";
import { loadSampleConfig } from "../../src/schema/sample";
import { bytesOf, defaultColor, hardToRead, parseColor, uiColor, withColor, EDGE_COLORS, TEXT_COLORS, type BookColors, type TextColor } from "../../src/skin/colors";
import { skinIds, type SkinId } from "../../src/skin/frames";
import { decodeTexture } from "../../src/editor/textureAsset";
import { newIdentity } from "../../src/store/progressMode";
import { loadPublicFrame, loadTemplate, withLang } from "../helpers";

const identity = newIdentity();
async function pack(skin: SkinId, colors?: BookColors) {
  const config = loadSampleConfig();
  config.bounties = [{ id: "board", titleKey: "board", icon: "book", slots: 6, refreshMinutes: 60, pools: [{ id: "pool", weight: 1,
    bounties: [{ id: "hunt", weight: 1, titleKey: "hunt", descriptionKey: "hunt", icon: "book", conditions: [{ id: "a", type: "checkmark" }], rewards: [{ id: "r", type: "item", itemId: "minecraft:apple", count: 1 }] }] }] }] as never;
  config.campaigns[0].chapterGroups = [{ id: "group", titleKey: "group" }];
  config.campaigns[0].chapters[1].group = "group";
  if (colors) config.colors = colors;
  const { lang, skin: view } = withLang(config);
  for (const locale of ["en_US", "zh_CN"]) Object.assign(lang[locale], { board: "Board", hunt: "Hunt", group: "Group" });
  const { files } = await buildPackFiles({ config, lang, skin: { ...view, id: skin }, identity, template: loadTemplate(), loadFrame: loadPublicFrame });
  return files;
}
const ui = (files: Map<string, Uint8Array>) => JSON.parse(new TextDecoder().decode(files.get("Quests_RP/ui/chest_screen.json"))) as Record<string, UiControl>;
/** Every control with the path of names that leads to it. */
function walk(doc: Record<string, UiControl>, visit: (path: string[], control: UiControl) => void) {
  const go = (path: string[], control: UiControl) => {
    if (!control || typeof control !== "object") return;
    visit(path, control);
    for (const group of Array.isArray(control.controls) ? control.controls : []) for (const [name, child] of Object.entries(group)) go([...path, name], child);
  };
  for (const [name, control] of Object.entries(doc)) go([name], control);
}
const changed = (before: Map<string, Uint8Array>, after: Map<string, Uint8Array>) =>
  [...after].filter(([name, bytes]) => !before.has(name) || !Buffer.from(before.get(name)!).equals(Buffer.from(bytes))).map(([name]) => name);
/** Generated names and versions differ between two exports only where the project does. */
const parts = (names: string[]) => names.filter(name => name.startsWith("Quests_RP/") && !name.endsWith("manifest.json"));

describe.each(["adrift", "btb", "blueprint"] as const)("book colours, %s skin", skin => {
  it("changes only the lines of the chosen state", async () => {
    const plain = await pack(skin);
    for (const state of ["locked", "active", "complete"] as const) {
      const painted = await pack(skin, { edges: { [state]: "#4FC3F7" } });
      const names = parts(changed(plain, painted));
      expect(names.length).toBeGreaterThan(0);
      expect([...new Set(names.map(name => name.replace(/^.*_(\w+?)\.png$/, "$1")))]).toEqual([state]);
      const seen = new Set<string>();
      const { rgba } = decodeTexture(painted.get(names[0])!);
      for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3] === 255) seen.add(rgba.slice(i, i + 3).join());
      expect(seen).toContain(bytesOf("#4FC3F7").join());
    }
  });

  it("lights up the lines in the chosen colours", async () => {
    const hover = (files: Map<string, Uint8Array>) => {
      const found = new Set<string>();
      walk(ui(files), (path, control) => { if (path.at(-1)!.startsWith("hover_edge_")) found.add(JSON.stringify(control.color)); });
      return [...found].sort();
    };
    expect(hover(await pack(skin))).toEqual(["[0.35,0.65,1]", "[1,0.85,0.25]"]);
    expect(hover(await pack(skin, { edges: { incoming: "#FF0000", outgoing: "#00FF00" } }))).toEqual(["[0,1,0]", "[1,0,0]"]);
  });

  it("puts each text colour in its own place", async () => {
    const plain = ui(await pack(skin));
    const before = new Map<string, string>();
    walk(plain, (path, control) => before.set(path.join("/"), JSON.stringify(control.color)));
    const places: Record<TextColor, RegExp> = {
      campaign: /\/campaign$/, group: /group_row\/caption$/, chapter: /chapter_row\/caption$/, page: /^tzgq_quest_book.*tzgq_page_\w+\/title$/,
      quest: /heading$/, description: /description$/, goals: /\/goals$/, rewards: /\/rewards$/,
    };
    for (const name of TEXT_COLORS) {
      const files = await pack(skin, { text: { [name]: "#12AB9C" } });
      const moved: string[] = [];
      walk(ui(files), (path, control) => {
        const key = path.join("/"), color = JSON.stringify(control.color);
        if (before.get(key) === color) return;
        expect(control.color).toEqual(uiColor("#12AB9C"));
        moved.push(key);
      });
      if (name === "page" && skin === "blueprint") expect(moved).toEqual([]);
      else {
        expect(moved.length, name).toBeGreaterThan(0);
        for (const key of moved) expect(key, name).toMatch(places[name]);
      }
      expect(moved.some(key => /tzgq_bounty_board/.test(key))).toBe(false);
    }
  });

  it("knows the skin's own colours", async () => {
    const doc = ui(await pack(skin));
    const near = (color: unknown, name: TextColor) => {
      const wanted = bytesOf(defaultColor("text", name, skin));
      (color as number[] ?? [1, 1, 1]).forEach((value, i) => expect(Math.abs(value * 255 - wanted[i]), name).toBeLessThanOrEqual(0.5));
    };
    walk(doc, (path, control) => {
      const key = path.join("/");
      if (control.type !== "label" || key.includes("bounty_board")) return;
      if (/\/campaign$/.test(key)) near(control.color, "campaign");
      if (/chapter_row\/caption$/.test(key)) near(control.color, "chapter");
      if (/tzgq_page_\w+\/title$/.test(key)) near(control.color, "page");
      if (/\/heading$/.test(key)) near(control.color, "quest");
      if (/\/goals$/.test(key)) near(control.color, "goals");
      if (/\/rewards$/.test(key)) near(control.color, "rewards");
    });
  });
});

it("leaves the journal alone", async () => {
  const all: BookColors = { edges: Object.fromEntries(EDGE_COLORS.map(name => [name, "#FF0000"])), text: Object.fromEntries(TEXT_COLORS.map(name => [name, "#FF0000"])) };
  expect(parts(changed(await pack("journal"), await pack("journal", all)))).toEqual([]);
});

it("reads, checks and clears colours", () => {
  expect(parseColor(" 4fc3f7 ")).toBe("#4FC3F7");
  expect(parseColor("#4FC3F7")).toBe("#4FC3F7");
  for (const bad of ["", "#FFF", "red", "#12345G", "#1234567"]) expect(parseColor(bad)).toBeUndefined();
  const config = loadSampleConfig();
  const ok = (colors: unknown) => questConfigSchema.safeParse({ ...config, colors }).success;
  expect(ok({ edges: { locked: "#4FC3F7" }, text: { quest: "#000000" } })).toBe(true);
  for (const bad of [{ edges: { locked: "#4fc3f7" } }, { edges: { quest: "#4FC3F7" } }, { text: { quest: "red" } }, { other: {} }]) expect(ok(bad)).toBe(false);
  const one = withColor(undefined, "edges", "locked", "#4FC3F7");
  const two = withColor(one, "text", "quest", "#000000");
  expect(two).toEqual({ edges: { locked: "#4FC3F7" }, text: { quest: "#000000" } });
  expect(withColor(two, "edges", "locked", undefined)).toEqual({ text: { quest: "#000000" } });
  expect(withColor(one, "edges", "locked", undefined)).toBeUndefined();
});

it("points out texts that are hard to read", () => {
  expect(hardToRead("quest", "#C0C0C0", "adrift")).toBe(true);
  expect(hardToRead("quest", "#C0C0C0", "blueprint")).toBe(false);
  expect(hardToRead("chapter", "#303030", "btb")).toBe(true);
  // The skins' own colours are fine.
  for (const skin of skinIds) if (skin === "btb" || skin === "blueprint" || skin === "adrift") {
    for (const name of TEXT_COLORS) expect(hardToRead(name, defaultColor("text", name, skin), skin), `${skin} ${name}`).toBe(false);
  }
});
