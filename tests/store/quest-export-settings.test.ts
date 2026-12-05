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
