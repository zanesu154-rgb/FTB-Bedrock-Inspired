import { expect, it } from "vitest";
import { parseConfig } from "../../src/schema/quest";
import { pageName, projectKeys } from "../../src/schema/projectText";
import { loadSampleConfig, sampleLang } from "../../src/schema/sample";
import { useEditor } from "../../src/store/editorStore";

function start() {
  const config = loadSampleConfig();
  useEditor.setState({ config, lang: sampleLang, projectId: null, campaignId: "trail", chapterId: "start", pageId: "route",
    locale: "zh_CN", history: [{ config, lang: sampleLang }], historyIndex: 0 });
  return useEditor.getState();
}

it("names legacy pages on first edit and restores them in one undo step", () => {
  const store = start();
  const first = () => useEditor.getState().config.campaigns[0].chapters[0].pages[0];
  expect(first().titleKey).toBeUndefined();
  expect(pageName(store.lang, "en_US", first())).toBe("route");
  store.setPageTitle("trail", "start", "route", "My route");
  const { config, lang } = useEditor.getState();
  expect(parseConfig(config)).toEqual(config);
  expect(pageName(lang, "fr_FR", first())).toBe("My route");
  expect(projectKeys(config, lang)).toContain(first().titleKey);
  store.undo();
  expect(first().titleKey).toBeUndefined();
});

it("reserves distinct keys after ID reuse and excludes empty page titles from translation requirements", () => {
  const store = start();
  store.addPage();
  const pages = () => useEditor.getState().config.campaigns[0].chapters[0].pages;
  const added = pages().at(-1)!;
  expect(added.titleKey).toBeTruthy();
  expect(projectKeys(useEditor.getState().config, store.lang)).not.toContain(added.titleKey);
  store.rename("page", added.id, "renamed");
  store.addPage();
  expect(pages().at(-1)!.id).toBe(added.id);
  expect(pages().at(-1)!.titleKey).not.toBe(added.titleKey);
});

it("stores the project opt-out without materializing the default", () => {
  const store = start();
  store.setPinActionBar(false);
  expect(parseConfig(useEditor.getState().config).pinActionBar).toBe(false);
  store.setPinActionBar(true);
  expect(useEditor.getState().config).not.toHaveProperty("pinActionBar");
});
