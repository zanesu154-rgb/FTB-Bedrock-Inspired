// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { exportPreviewKey, useDebouncedPreview, useDownloadLinks, type ExportPreviewOptions } from "../../src/editor/exportPreview";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const options: ExportPreviewOptions = {
  skin: "adrift", toastStyle: "auto", toastMaxVisible: 3, grantStarterBook: true,
  animateIconSequences: true, copyImportedTextures: false, addonDependencyMode: "optional",
};

function Preview({ token, build }: { token: string; build: () => void }) {
  useDebouncedPreview(token, true, build);
  return null;
}

function mount() {
  const el = document.createElement("div");
  document.body.append(el);
  return { el, root: createRoot(el) };
}

const roots: Root[] = [];
afterEach(() => {
  vi.useRealTimers();
  for (const root of roots) root.unmount();
  roots.length = 0;
  document.body.replaceChildren();
});

it("builds once when the dialog renders repeatedly with the same options", async () => {
  vi.useFakeTimers();
  const token = exportPreviewKey(options);
  const builds: string[] = [];
  const { root } = mount();
  roots.push(root);
  for (let i = 0; i < 5; i++) {
    const build = () => { builds.push(token); };
    await act(async () => { root.render(createElement(Preview, { token, build })); });
  }
  await act(async () => { await vi.advanceTimersByTimeAsync(299); });
  expect(builds).toEqual([]);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
    await Promise.resolve();
  });
  expect(builds).toEqual([token]);
  await act(async () => { root.render(createElement(Preview, { token, build: () => { builds.push(token); } })); });
  await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  expect(builds).toEqual([token]);
});

it("builds again after an export option changes", async () => {
  vi.useFakeTimers();
  const first = exportPreviewKey(options);
  expect(exportPreviewKey({ ...options, addonDependencyMode: "required" })).not.toBe(first);
  const second = exportPreviewKey({ ...options, toastStyle: "btb" });
  const builds: string[] = [];
  const { root } = mount();
  roots.push(root);
  await act(async () => { root.render(createElement(Preview, { token: first, build: () => { builds.push(first); } })); });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
    await Promise.resolve();
  });
  await act(async () => { root.render(createElement(Preview, { token: second, build: () => { builds.push(second); } })); });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
    await Promise.resolve();
  });
  expect(builds).toEqual([first, second]);
  expect(exportPreviewKey({ ...options })).toBe(first);
});

it("revokes fallback download urls when the dialog closes", async () => {
  const revoked: string[] = [];
  const original = URL.revokeObjectURL;
  URL.revokeObjectURL = (url => { revoked.push(String(url)); }) as typeof URL.revokeObjectURL;
  function Links() {
    const [, replace] = useDownloadLinks();
    return createElement("button", {
      onClick: () => replace([{ name: "desktop.mcaddon", url: "blob:desktop" }, { name: "phone.mcaddon", url: "blob:phone" }]),
    }, "export");
  }
  const { el, root } = mount();
  try {
    await act(async () => { root.render(createElement(Links)); });
    await act(async () => { el.querySelector("button")!.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    expect(revoked).toEqual([]);
    await act(async () => { root.unmount(); });
    expect(revoked).toEqual(["blob:desktop", "blob:phone"]);
  } finally {
    URL.revokeObjectURL = original;
  }
});

it("invalidates immediately on content or size changes and ignores obsolete asynchronous results", async () => {
  vi.useFakeTimers();
  const { root, el } = mount();
  roots.push(root);
  let finish!: (value: string) => void;
  const first = new Promise<string>(resolve => { finish = resolve; });
  function Content({ token }: { token: object }) {
    const { calculating, value } = useDebouncedPreview(token, true, () => token === original ? first : Promise.resolve("fresh"));
    return createElement("span", null, calculating ? "pending" : value);
  }
  const original = { content: 1, width: 512 };
  const render = async (token: object) => {
    await act(async () => { root.render(createElement(Content, { token })); });
    expect(el.textContent).toBe("pending");
    await act(async () => { await vi.advanceTimersByTimeAsync(300); });
  };
  await render(original);
  await render({ ...original, content: 2 });
  await act(async () => { finish("stale"); });
  expect(el.textContent).toBe("fresh");
  await render({ content: 2, width: 360 });
  expect(el.textContent).toBe("fresh");
});
