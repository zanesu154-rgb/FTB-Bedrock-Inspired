import { expect, it } from "vitest";
import { buildPackFiles } from "../../src/export/mcaddon";
import { questConfigSchema, type Bounty, type QuestConfig } from "../../src/schema/quest";
import { validate } from "../../src/schema/validate";
import { toastFrame } from "../../src/skin/toast";
import { newIdentity } from "../../src/store/progressMode";
import { context, loadPublicFrame, loadSampleConfig, loadTemplate, withLang } from "../helpers";

const identity = newIdentity();
const template = loadTemplate();
const text = (files: Map<string, Uint8Array>, path: string) => new TextDecoder().decode(files.get(path));

async function build(change: (config: QuestConfig, lang: Record<string, Record<string, string>>) => void = () => {}) {
  const config = loadSampleConfig();
  const { lang, skin } = withLang(config);
  change(config, lang);
  const { files } = await buildPackFiles({ config, lang, skin, identity, template, loadFrame: loadPublicFrame });
  const strings = (locale: string) => Object.fromEntries(text(files, `Quests_RP/texts/${locale}.lang`).split("\n").filter(line => line.includes("="))
    .map(line => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]));
  return { config, files, strings, hud: JSON.parse(text(files, "Quests_RP/ui/hud_screen.json")), source: text(files, "Quests_RP/ui/hud_screen.json") };
}
type Pack = Awaited<ReturnType<typeof build>>;
const label = (pack: Pack, name: string) => {
  let found: any;
  const visit = (node: any) => { if (node && typeof node === "object") for (const [key, value] of Object.entries(node)) { if (key === name) found ??= value; visit(value); } };
  visit(pack.hud);
  return found;
};

it("leaves the export alone until something is changed", async () => {
  const [plain, empty] = [await build(), await build(config => { config.toast = {}; })];
  expect([...empty.files.keys()]).toEqual([...plain.files.keys()]);
  expect(empty.source).toBe(plain.source);
  expect(label(plain, "tzgq_toast_header")).toMatchObject({ text: "tzgq.ui.toast_complete", color: [1, 0.9, 0.3], font_scale_factor: 1, offset: [32, 5] });
  expect(label(plain, "tzgq_toast_title")).toMatchObject({ font_scale_factor: 1, offset: [32, 17] });
  expect(plain.source).toContain("textures/ui/greyBorder");
  expect(Object.keys(plain.strings("en_US")).some(key => /^tzgq\.toast\..*\.h$/.test(key))).toBe(false);
});

it("gives a quest its own lines and the others the default ones", async () => {
  const pack = await build((config, lang) => {
    const [first, second] = config.campaigns[0].quests;
    first.toast = { headingKey: "own.heading" };
    second.toast = { nameKey: "own.name" };
    lang.en_US["own.heading"] = "Well done";
    lang.zh_CN["own.heading"] = "干得好";
    lang.en_US["own.name"] = "A sword!";
  });
  const en = pack.strings("en_US"), zh = pack.strings("zh_CN");
  const [first, second] = pack.config.campaigns[0].quests;
  expect([en["tzgq.toast.q0001.h"], en["tzgq.toast.q0001"]]).toEqual(["Well done", en[first.titleKey]]);
  expect([zh["tzgq.toast.q0001.h"], zh["tzgq.toast.q0001"]]).toEqual(["干得好", zh[first.titleKey]]);
  expect([en["tzgq.toast.q0002.h"], en["tzgq.toast.q0002"]]).toEqual(["Quest Complete", "A sword!"]);
  // Another language falls back, also for the toasts of other packs, which translate the quest's own key.
  expect([zh["tzgq.toast.q0002"], zh["own.name"]]).toEqual(["A sword!", "A sword!"]);
  expect(second.titleKey).not.toBe("own.name");
  const heading = label(pack, "tzgq_toast_header");
  expect(heading.text).toBe("#text");
  expect(heading.bindings[0]).toMatchObject({ source_property_name: "#tzgq_heading_key", target_property_name: "#text" });
  expect(pack.source).toContain("(#tzgq_s0_key + '.h')");
  const scripts = [...pack.files.keys()].filter(path => path.startsWith("Quests_BP/scripts/") && text(pack.files, path).includes("own.heading"));
  expect(scripts).toHaveLength(1);
});

it("colours the labels, and draws a frame only when the border or the background changed", async () => {
  const words = await build(config => { config.toast = { colors: { heading: "#FF0000", name: "#00FF00" } }; });
  expect(label(words, "tzgq_toast_header").color).toEqual([1, 0, 0]);
  expect(label(words, "tzgq_toast_title").color).toEqual([0, 1, 0]);
  expect(words.files.has("Quests_RP/textures/tzgq/toast_frame.png")).toBe(false);
  const frame = await build(config => { config.toast = { colors: { border: "#804020" } }; });
  expect(frame.files.has("Quests_RP/textures/tzgq/toast_frame.png")).toBe(true);
  expect(JSON.parse(text(frame.files, "Quests_RP/textures/tzgq/toast_frame.json"))).toEqual({ base_size: [16, 16], nineslice_size: 4 });
  expect(frame.source).toContain("textures/tzgq/toast_frame");
  expect(frame.source).not.toContain("textures/ui/greyBorder");
});

it("draws a black line, the border and the background", () => {
  const rgba = toastFrame("#804020", "#102030");
  const at = (x: number, y: number) => [...rgba.slice((y * 16 + x) * 4, (y * 16 + x) * 4 + 4)];
  // As in the game's frame, the top right and bottom left corners are cut deeper.
  for (const [x, y] of [[0, 0], [13, 0], [0, 13]]) expect(at(x, y)).toEqual([0, 0, 0, 0]);
  for (const [x, y] of [[2, 0], [1, 1], [0, 8], [15, 8], [13, 1], [2, 14]]) expect(at(x, y)).toEqual([0, 0, 0, 255]);
  for (const [x, y] of [[1, 2], [2, 8], [3, 3]]) expect(at(x, y)).toEqual([128, 64, 32, 255]);
  for (const [x, y] of [[4, 3], [8, 8]]) expect(at(x, y)).toEqual([16, 32, 48, 255]);
});

it("takes the style and the count from the project", async () => {
  const settings = async (toast?: QuestConfig["toast"]) => text((await build(config => { if (toast) config.toast = toast; })).files, "Quests_BP/scripts/generated/settings.js");
  expect(await settings()).toContain('toastStyle = "auto"');
  const own = await settings({ style: "wupo", maxVisible: 2 });
  expect(own).toContain('toastStyle = "wupo"');
  expect(own).toContain("toastMaxVisible = 2");
});

it("checks what was stored and whether the texts are translated", () => {
  const config = loadSampleConfig();
  for (const toast of [{ style: "other" }, { maxVisible: 0 }, { maxVisible: 6 }, { colors: { heading: "red" } }]) {
    expect(questConfigSchema.safeParse({ ...config, toast }).success).toBe(false);
  }
  expect(questConfigSchema.safeParse({ ...config, toast: { style: "ba", maxVisible: 1, colors: { border: "#010203" } } }).success).toBe(true);
  config.campaigns[0].quests[0].toast = { nameKey: "own.name" };
  const issues = validate(config, context());
  expect(issues.some(issue => issue.code === "lang.missing" && issue.message.includes("own.name"))).toBe(true);
});

const bounties = (own?: Pick<Bounty, "toast" | "failToast">) => (config: QuestConfig, lang: Record<string, Record<string, string>>) => {
  const offer = (id: string): Bounty => ({ id, weight: 1, titleKey: `${id}.title`, descriptionKey: `${id}.title`, icon: "book", reputation: 1,
    conditions: [{ id: "a", type: "checkmark" }], rewards: [{ id: "r", type: "xp", unit: "levels", amount: 1 }] });
  config.bounties = [{ id: "board", titleKey: "board", icon: "book", slots: 2, maxActive: 1, refreshMinutes: 60, cooldownMinutes: 5,
    pools: [{ id: "pool", weight: 1, bounties: [{ ...offer("hunt"), ...own }, offer("fish")] }] }] as QuestConfig["bounties"];
  Object.assign(lang.en_US, { board: "Board", "hunt.title": "Hunt", "fish.title": "Fish", "own.fail": "It got away", "own.done": "A trophy" });
};

it("gives a bounty lines of its own for completing and for failing", async () => {
  const [plain, own] = [await build(bounties()), await build(bounties({ toast: { nameKey: "own.done" }, failToast: { headingKey: "own.fail" } }))];
  const before = plain.strings("en_US"), after = own.strings("en_US");
  expect([before["tzgq.toast.b0001"], before["tzgq.toast.f0001"], before["tzgq.toast.b0001.h"]]).toEqual(["Hunt", "Hunt", undefined]);
  expect(label(plain, "tzgq_bounty_failed_header").text).toBe("tzgq.ui.bounty_failed");
  expect(["b0001", "f0001", "b0002", "f0002", "q0001"].map(id => after[`tzgq.toast.${id}.h`]))
    .toEqual(["Bounty complete", "It got away", "Bounty complete", "Bounty failed", "Quest Complete"]);
  expect(["b0001", "f0001", "b0002"].map(id => after[`tzgq.toast.${id}`])).toEqual(["A trophy", "Hunt", "Fish"]);
  // One label reads the first line of any toast, so nothing depends on its kind.
  expect(label(own, "tzgq_bounty_failed_header")).toBeUndefined();
  expect(label(own, "tzgq_toast_header").bindings).toHaveLength(1);
  const source = [...own.files.keys()].filter(path => /^Quests_BP.*js$/.test(path)).map(path => text(own.files, path)).join("");
  expect(source).toContain('"failToast":{"headingKey":"own.fail"}');
  expect(source).toContain('"toast":{"nameKey":"own.done"}');
});

it("checks the texts of both toasts of a bounty", () => {
  const config = loadSampleConfig(), ctx = context();
  bounties({ toast: { nameKey: "missing.done" }, failToast: { headingKey: "missing.fail" } })(config, ctx.lang as Record<string, Record<string, string>>);
  const missing = validate(config, ctx).filter(issue => issue.code === "bounty.lang.missing").map(issue => issue.message).join();
  expect(missing).toContain("missing.done");
  expect(missing).toContain("missing.fail");
  expect(questConfigSchema.safeParse(config).success).toBe(true);
});
