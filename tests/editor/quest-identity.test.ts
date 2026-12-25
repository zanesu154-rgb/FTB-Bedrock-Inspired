import { beforeEach, expect, it } from "vitest";
import { currentQuestId, formerIds, questKey, renamedQuestId } from "../../src/editor/questIdentity";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

const ids = (...list: string[]) => list.map(id => ({ id }));
const rename = (from: string, to: string) => useEditor.getState().rename("quest", from, to);

beforeEach(() => {
  const config = loadSampleConfig(), lang = structuredClone(sampleLang);
  useEditor.setState({ projectId: "other", campaignId: "none" });
  useEditor.setState({ config, lang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route", selection: null, history: [{ config, lang }], historyIndex: 0 });
});

it("tells a renamed quest from an added, deleted, moved or replaced one", () => {
  expect(renamedQuestId(ids("a", "b"), ids("a", "c"))).toEqual({ from: "b", to: "c" });
  for (const after of [ids("a", "b"), ids("a"), ids("a", "b", "c"), ids("b", "a"), ids("c", "d")]) expect(renamedQuestId(ids("a", "b"), after)).toBeUndefined();
});

it("follows several renames and undo, and keeps one key", () => {
  const key = questKey("ready");
  rename("ready", "one");
  rename("one", "two");
  expect(currentQuestId("ready")).toBe("two");
  expect(formerIds("two")).toEqual(["one", "ready"]);
  expect(questKey("two")).toBe(key);
  useEditor.setState({ selection: { kind: "quest", id: "two" } });
  useEditor.getState().undo();
  expect(useEditor.getState().selection).toEqual({ kind: "quest", id: "one" });
  expect(currentQuestId("two")).toBe("one");
  expect(questKey("one")).toBe(key);
});

it("does not mistake a later quest with the free ID for the old one", () => {
  const key = questKey("ready");
  rename("ready", "one");
  rename("supplies", "ready");
  expect(currentQuestId("ready")).toBe("ready");
  expect(questKey("ready")).not.toBe(key);
  expect(questKey("one")).toBe(key);
});
