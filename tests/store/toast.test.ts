import { beforeEach, expect, it } from "vitest";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

const state = () => useEditor.getState();
const quest = (id: string) => state().config.campaigns[0].quests.find(entry => entry.id === id)!;

beforeEach(() => {
  const config = loadSampleConfig();
  for (const chapter of config.campaigns[0].chapters) for (const page of chapter.pages) Object.assign(page, { width: 900, height: 500 });
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route", clipboard: null, selection: null,
    locale: "zh_CN", skinId: "adrift", history: [{ config, lang: sampleLang }], historyIndex: 0 });
});

it("writes the lines per language and forgets a line without any text", () => {
  state().setToastText("ready", "headingKey", "干得好");
  const key = quest("ready").toast!.headingKey!;
  expect(quest("ready").toast).toEqual({ headingKey: key });
  expect(state().lang.zh_CN[key]).toBe("干得好");
  useEditor.setState({ locale: "en_US" });
  state().setToastText("ready", "headingKey", "Well done");
  state().setToastText("ready", "nameKey", "A sword!");
  state().setToastText("ready", "headingKey", "");
  // The Chinese text is still there.
  expect(quest("ready").toast!.headingKey).toBe(key);
  useEditor.setState({ locale: "zh_CN" });
  state().setToastText("ready", "headingKey", " ");
  expect(Object.keys(quest("ready").toast!)).toEqual(["nameKey"]);
  expect(Object.values(state().lang).some(strings => key in strings)).toBe(false);
  useEditor.setState({ locale: "en_US" });
  state().setToastText("ready", "nameKey", "");
  expect("toast" in quest("ready")).toBe(false);
  state().undo();
  expect(state().lang.en_US[quest("ready").toast!.nameKey!]).toBe("A sword!");
});

it("gives a copy its own lines, and moves them when the quest is renamed", () => {
  state().setToastText("ready", "nameKey", "一把剑");
  const count = state().config.campaigns[0].quests.length;
  state().select({ kind: "quest", id: "ready" });
  state().copyNodes();
  expect(state().pasteNodes()).toBe(true);
  const copy = state().config.campaigns[0].quests[count];
  expect(copy.toast!.nameKey).not.toBe(quest("ready").toast!.nameKey);
  expect(state().lang.zh_CN[copy.toast!.nameKey!]).toBe("一把剑");
  state().rename("quest", "ready", "steady");
  expect(quest("steady").toast!.nameKey).toContain("steady");
  expect(state().lang.zh_CN[quest("steady").toast!.nameKey!]).toBe("一把剑");
  expect(state().lang.zh_CN[copy.toast!.nameKey!]).toBe("一把剑");
});

it("stores only what differs from the default", () => {
  state().setToast({ maxVisible: 2 });
  state().setToast({ style: "wupo" });
  state().setToastColor("border", "#804020");
  expect(state().config.toast).toEqual({ style: "wupo", maxVisible: 2, colors: { border: "#804020" } });
  state().setToast({ style: "auto", maxVisible: 5 });
  state().setToastColor("heading", "#FFE64D");
  expect(state().config.toast).toEqual({ colors: { border: "#804020" } });
  state().setToastColor("border", undefined);
  expect("toast" in state().config).toBe(false);
});

it("writes the two toasts of a bounty", () => {
  const { config } = state();
  const offer = { id: "hunt", weight: 1, titleKey: "hunt", descriptionKey: "hunt", icon: "book", reputation: 1,
    conditions: [{ id: "a", type: "checkmark" as const }], rewards: [{ id: "r", type: "xp" as const, unit: "levels" as const, amount: 1 }] };
  useEditor.setState({ config: { ...config, bounties: [{ id: "board", titleKey: "board", icon: "book", slots: 1, maxActive: 1, refreshMinutes: 60, cooldownMinutes: 5, failedCooldownMinutes: 5, abandonCooldownMinutes: 5,
    pools: [{ id: "pool", weight: 1, bounties: [offer] }] }] } });
  const bounty = () => state().config.bounties![0].pools[0].bounties[0];
  state().setToastText("hunt", "headingKey", "让它跑了", "failToast");
  state().setToastText("hunt", "nameKey", "战利品", "toast");
  expect(bounty().toast!.nameKey).not.toBe(bounty().failToast!.headingKey);
  expect(state().lang.zh_CN[bounty().failToast!.headingKey!]).toBe("让它跑了");
  state().setToastText("hunt", "headingKey", "", "failToast");
  expect("failToast" in bounty()).toBe(false);
  expect(state().lang.zh_CN[bounty().toast!.nameKey!]).toBe("战利品");
});

it("changes only the shape of several quests, in one step", () => {
  const sizes = () => ["ready", "supplies"].map(id => quest(id).frameSize);
  const before = sizes(), shapes = ["ready", "supplies"].map(id => quest(id).shape);
  state().select({ kind: "quests", ids: ["ready", "supplies"] });
  state().applyAppearancePreset({ shape: "diamond" });
  expect(["ready", "supplies"].map(id => quest(id).shape)).toEqual(["diamond", "diamond"]);
  expect(sizes()).toEqual(before);
  state().undo();
  expect(["ready", "supplies"].map(id => quest(id).shape)).toEqual(shapes);
});
