import { expect, it, vi } from "vitest";
import { loadRuntime, mockContainer } from "./chest-harness";

it("reproduces a silent List click after Switch Campaign when the client releases its container late", async () => {
  let busyUntil = 0;
  const system = { currentTick: 0, waitTicks: async (ticks: number) => { system.currentTick += ticks; } };
  const response = vi.fn(() => system.currentTick < busyUntil
    ? { canceled: true, cancelationReason: "UserBusy" } : { canceled: false, selection: 0 });
  class Form {
    title() { return this; }
    body() { return this; }
    button() { return this; }
    async show() { return response(); }
  }
  type Client = { show: (title: unknown, body: unknown, rows: { action: string }[]) => Promise<string | undefined> };
  type Session = (player: { id: string; isValid: boolean }, run: (client: Client) => Promise<void>) => Promise<void>;
  const forms = loadRuntime<{ session: Session; tr: (key: string) => unknown; ui: (key: string) => unknown; sessions: Map<string, unknown> }>(
    "ui/session.js", ["session", "tr", "ui", "sessions"], {
      system, ActionFormData: Form, FormCancelationReason: { UserBusy: "UserBusy" },
    });
  const chapter = { id: "intro", pages: [{ id: "start" }] };
  const campaign = { id: "solo", titleKey: "solo", chapters: [chapter] };
  const player = { isValid: true, typeId: "minecraft:player", id: "player", sendMessage: vi.fn() };
  const scope = { id: "solo", revision: 0 };
  let selection: unknown;
  let preference: unknown = {};
  type View = { player: typeof player; campaign: typeof campaign; scope: typeof scope; entity: unknown };
  const runtime = loadRuntime<{
    activate: (view: View, action: { kind: string }) => Promise<void>;
    views: Map<string, View>;
    paused: Set<string>;
  }>("ui/chest.js", ["activate", "views", "paused"], {
    ...forms, system, key: () => "preference", read: () => preference, write: (_owner: unknown, _key: string, value: unknown) => { preference = value; },
    campaigns: new Map([[campaign.id, campaign]]), scopeFor: () => scope,
    open: () => forms.session(player, async client => { selection = await client.show("List", "", [{ action: "list" }]); }),
  });
  const makeView = (linger: number) => {
    const bag = { ...mockContainer(16), clearAll: vi.fn() };
    const entity = { isValid: true, getComponent: () => ({ container: bag }), remove: () => {
      entity.isValid = false;
      busyUntil = system.currentTick + linger;
    } };
    const view = { player, campaign, scope, entity };
    runtime.views.set(player.id, view);
    return { view, entity };
  };

  const old = makeView(0);
  await runtime.activate(old.view, { kind: "back" });
  expect(preference).toMatchObject({ campaign: "solo" });
  expect(old.entity.isValid).toBe(false);
  expect(runtime.paused.size).toBe(0);
  expect(forms.sessions.size).toBe(0);

  const reopened = makeView(23);
  response.mockClear();
  await runtime.activate(reopened.view, { kind: "list" });
  expect(response).toHaveBeenCalledTimes(3);
  expect(selection).toBeUndefined();
  expect(player.sendMessage).not.toHaveBeenCalled();
  expect(runtime.paused.size).toBe(0);
  expect(forms.sessions.size).toBe(0);
});
