import { expect, it, vi } from "vitest";
import { ItemStack, loadRuntime, mockContainer } from "./chest-harness";

type Preference = {
  version: number; campaign: string; chapter?: string; page?: string; pages?: Record<string, string>;
};

function setup(initial: Preference) {
  const { key, read, write } = loadRuntime<{
    key: (...parts: string[]) => string;
    read: (...args: unknown[]) => unknown;
    write: (...args: unknown[]) => void;
  }>("progress/store.js", ["key", "read", "write"], { world: {} });
  const name = key("book", "chest");
  const props = new Map([[name, JSON.stringify(initial)]]);
  const player = {
    id: "player", isValid: true,
    getDynamicProperty: (property: string) => props.get(property),
    setDynamicProperty: (property: string, value: string) => props.set(property, value),
  };
  const chapter = (id: string) => ({ id, pages: [{ id: "first" }, { id: "second" }] });
  const campaigns = new Map(["trail", "other"].map(id => [id, { id, chapters: [chapter("intro"), chapter("travel")] }]));
  const layouts = Object.fromEntries([...campaigns].map(([id, campaign]) => [id,
    Object.fromEntries(campaign.chapters.map(chapter => [chapter.id, { first: {}, second: {} }])),
  ]));
  type Current = { campaign: { id: string }; chapter: { id: string }; page: { id: string } };
  let selection = "other";
  const runtime = loadRuntime<{
    selectPage: (player: unknown) => Current;
    populate: (view: unknown) => void;
    activate: (view: unknown, action: { kind: string; id?: string }) => void | Promise<void>;
  }>("ui/chest.js", ["selectPage", "populate", "activate"], {
    ItemStack, campaigns, layouts, key, read, write, scopeFor: () => ({ id: "scope", revision: 0 }),
    chestSlots: () => [{ text: "page:test" }], inspect: vi.fn(), stateFor: vi.fn(), dependencyState: vi.fn(),
    tr: vi.fn(), ui: vi.fn(), system: { waitTicks: vi.fn() },
    session: (_player: unknown, open: (client: unknown) => Promise<void>) => open({ show: async () => selection }),
  });
  const openView = () => ({ ...runtime.selectPage(player), player, container: mockContainer(10), slots: [] });
  return {
    ...runtime, openView, player,
    readPreference: () => JSON.parse(props.get(name)!) as Preference,
    switchCampaign: async (id: string) => {
      selection = id;
      await runtime.activate(openView(), { kind: "back" });
    },
    readWithDefaultVersions: () => read(player, name, {}),
  };
}

it("migrates v1 and remembers each chapter after next, previous and reopen", () => {
  const runtime = setup({ version: 1, campaign: "trail", chapter: "intro", page: "second" });
  const view = runtime.openView();
  expect(view.page.id).toBe("second");
  runtime.populate(view);
  expect(runtime.readPreference()).toMatchObject({ version: 2, pages: { intro: "second" } });

  runtime.activate(view, { kind: "chapter", id: "travel" });
  expect(view.page.id).toBe("first");
  runtime.activate(view, { kind: "next" });
  expect(runtime.readPreference().pages).toEqual({ intro: "second", travel: "second" });

  runtime.activate(view, { kind: "chapter", id: "intro" });
  expect(view.page.id).toBe("second");
  runtime.activate(view, { kind: "prev" });
  expect(runtime.readPreference().pages).toEqual({ intro: "first", travel: "second" });
  runtime.activate(view, { kind: "chapter", id: "travel" });
  expect(runtime.openView()).toMatchObject({ chapter: { id: "travel" }, page: { id: "second" } });
  expect(() => runtime.readWithDefaultVersions()).toThrow(/invalid version/);
});

it("falls back to the first page if the remembered page has been removed", () => {
  const runtime = setup({ version: 2, campaign: "trail", chapter: "intro", pages: { intro: "removed", travel: "removed" } });
  const view = runtime.openView();
  expect(view.page.id).toBe("first");
  runtime.activate(view, { kind: "chapter", id: "travel" });
  expect(view.page.id).toBe("first");
  expect(runtime.readPreference().pages?.travel).toBe("first");
});

it("keeps same-named chapters independent when switching campaigns", async () => {
  const runtime = setup({ version: 2, campaign: "trail", chapter: "intro", pages: { intro: "second" } });
  await runtime.switchCampaign("other");
  expect(runtime.openView()).toMatchObject({ campaign: { id: "other" }, page: { id: "first" } });
  runtime.populate(runtime.openView());
  await runtime.switchCampaign("trail");
  expect(runtime.openView()).toMatchObject({ campaign: { id: "trail" }, page: { id: "second" } });
});
