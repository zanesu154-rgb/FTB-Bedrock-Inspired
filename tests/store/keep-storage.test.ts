import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
const load = async (storage: object | undefined) => {
  vi.stubGlobal("navigator", { ...globalThis.navigator, storage });
  return (await import("../../src/store/keepStorage")).keepStorage;
};

it("asks the browser once to keep the projects", async () => {
  const persist = vi.fn(async () => true);
  const keep = await load({ persisted: async () => false, persist });
  await keep();
  await keep();
  expect(persist).toHaveBeenCalledTimes(1);
});
it("does not ask when it is already granted, and does without the interface", async () => {
  const persist = vi.fn();
  await (await load({ persisted: async () => true, persist }))();
  expect(persist).not.toHaveBeenCalled();
  vi.resetModules();
  await expect((await load(undefined))()).resolves.toBeUndefined();
});
