import { readFileSync } from "node:fs";
import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { siteLanguages } from "../../src/i18n/registry";
import { validate } from "../../src/schema/validate";
import { journalLang } from "../../src/skin/journalLang";
import { skinView } from "../../src/skin/vanilla-icons";
import { useEditor } from "../../src/store/editorStore";
import { context, minimal } from "../helpers";

it("keeps graph positions and edges through journal backup and skin changes", async () => {
  const state = useEditor.getState;
  await state().restoreProject(readFileSync("public/downloads/tzgq-tree-preview-backup.json", "utf8"));
  const before = structuredClone(state().config);
  expect(before.campaigns[0].chapters[0].pages[0].edges?.length).toBeGreaterThan(0);
  expect(before.journalFlowchart).toBeUndefined();
  state().setSkin("journal");
  state().setJournalFlowchart(false);
  expect(state().config.journalFlowchart).toBe(false);
  state().undo();
  expect(state().config).toEqual(before);
  state().redo();
  expect(state().config.journalFlowchart).toBe(false);
  await state().restoreProject(await state().backupProject());
  expect(state().skinId).toBe("journal");
  expect(state().config.journalFlowchart).toBe(false);
  state().setJournalFlowchart(true);
  state().setSkin("adrift");
  expect(state().config).toEqual(before);
});

it("reports missing art only for journal and localizes the optional game labels", () => {
  const file = "journal_stamp.png";
  const cfg = minimal();
  const ctx = context({ missingJournalAssets: [file] });
  expect(validate(cfg, ctx).some(issue => issue.code === "journal.missing")).toBe(false);
  for (const { id } of siteLanguages) {
    const issues = validate(cfg, { ...ctx, skin: skinView("journal"), siteLocale: id });
    expect(issues.find(issue => issue.code === "journal.missing")?.message).toContain(file);
    expect(journalLang(id)["tzgq.ui.journal_all_quests"]).toBeTruthy();
    expect(journalLang(id)["tzgq.ui.journal_flowchart"]).toBeTruthy();
  }
  expect(journalLang("en_US")["tzgq.ui.journal_done"]).toBe("Done");
  expect(journalLang("zh_CN")["tzgq.ui.journal_active"]).toBe("进行中");
  expect(journalLang("en_US")["tzgq.ui.journal_verify"]).toBe("Verify");
  expect(journalLang("zh_CN")["tzgq.ui.journal_verify"]).toBe("校验");
  expect(journalLang("en_US")["tzgq.ui.journal_read"]).toBe("Read");
});
