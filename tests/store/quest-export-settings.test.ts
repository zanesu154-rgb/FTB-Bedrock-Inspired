import "fake-indexeddb/auto";
import { expect, it, vi } from "vitest";
import { db } from "../../src/store/db";
import { useEditor } from "../../src/store/editorStore";

it("loads frozen IDs for legacy exports and restores the starter book setting from project metadata", async () => {
  const state = useEditor.getState();
  await state.createProject();
  const id = useEditor.getState().projectId!;
  await db.projects.update(id, { progressModeLocked: true, frozenQuestIds: undefined });
  await state.selectProject(id);
  expect(useEditor.getState().frozenQuestIds).toContain("trail/ready");
  expect(useEditor.getState().grantStarterBook).toBe(true);
  state.setGrantStarterBook(false);
  await vi.waitFor(async () => expect((await db.projects.get(id))?.grantStarterBook).toBe(false));
  useEditor.setState({ grantStarterBook: true });
  await state.selectProject(id);
  expect(useEditor.getState().grantStarterBook).toBe(false);
});

it("defaults new projects to medium lines and retains existing saved widths", async () => {
  const editor = useEditor.getState();
  await editor.createProject();
  const id = useEditor.getState().projectId!;
  expect(useEditor.getState().edgeWidth).toBe(6);
  expect((await db.projects.get(id))?.edgeWidth).toBe(6);
  await db.projects.update(id, { edgeWidth: 4 });
  await editor.selectProject(id);
  expect(useEditor.getState().edgeWidth).toBe(4);
});
