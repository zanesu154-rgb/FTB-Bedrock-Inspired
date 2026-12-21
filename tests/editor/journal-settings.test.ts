// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { SkinPanel } from "../../src/App";
import { ChapterBackgroundCard, PageBackgroundCard } from "../../src/editor/forms/BackgroundCard";
import { useEditor } from "../../src/store/editorStore";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("hides graph-only appearance settings for the journal skin and restores them afterwards", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const chapterId = useEditor.getState().chapterId;
  const render = () => act(async () => root.render(createElement("div", null,
    createElement(SkinPanel),
    createElement(ChapterBackgroundCard, { chapterId }),
    createElement(PageBackgroundCard),
  )));
  await render();
  const shown = () => ({
    device: /目标设备|Target device/.test(host.textContent ?? ""),
    width: /连线粗细|Connection width/.test(host.textContent ?? ""),
    background: /任务图谱背景|Quest graph background/.test(host.textContent ?? ""),
    chapter: /本章背景|Chapter background/.test(host.textContent ?? ""),
    page: /本页背景|Page background/.test(host.textContent ?? ""),
  });
  expect(shown()).toEqual({ device: true, width: true, background: true, chapter: true, page: true });
  const before = { target: useEditor.getState().bookTarget, edge: useEditor.getState().edgeWidth };
  await act(async () => useEditor.getState().setSkin("journal"));
  await render();
  expect(shown()).toEqual({ device: false, width: false, background: false, chapter: false, page: false });
  expect(useEditor.getState().bookTarget).toEqual(before.target);
  expect(useEditor.getState().edgeWidth).toBe(before.edge);
  await act(async () => useEditor.getState().setSkin("adrift"));
  await render();
  expect(shown()).toEqual({ device: true, width: true, background: true, chapter: true, page: true });
  await act(async () => root.unmount());
  host.remove();
});
