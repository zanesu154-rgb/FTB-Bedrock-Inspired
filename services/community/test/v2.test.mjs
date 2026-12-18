import { it, expect, vi } from "vitest";
import { createApp } from "../app.mjs";
import { shapeOf } from "../action/shape.mjs";
import { normalizeAddons } from "../action/shared.mjs";

it("accepts only supported addon hosts and normalizes old names", () => {
  for (const host of [
    "curseforge.com",
    "www.curseforge.com",
    "mcpedl.com",
    "www.mcpedl.com",
    "github.com",
    "modrinth.com",
  ]) {
    const url = "https://" + host + "/test";
    expect(normalizeAddons(["A", { name: "B", url }])).toEqual([{ name: "A" }, { name: "B", url }]);
  }
});

it("counts indexed templates, deduplicates for 24 hours across restarts and flushes on close", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  let now = 0,
    saved,
    items = [
      { id: "a", type: "template" },
      { id: "b", type: "template" },
      { id: "w", type: "work" },
    ];
  const store = {
    readUses: async () => saved,
    writeUses: async (data) => {
      saved = structuredClone(data);
    },
  };
  const open = () =>
    createApp({
      store,
      env: { BTB_Community: "mock" },
      clock: () => now,
      http: async () => Response.json({ version: 1, items }),
    });
  let app = open();
  const post = (id, ip = "192.0.2.1") =>
    app.inject({ method: "POST", url: "/api/items/" + id + "/use", headers: { "x-real-ip": ip } });
  try {
    expect((await post("w")).statusCode).toBe(404);
    expect((await post("missing")).statusCode).toBe(404);
    await post("a");
    await post("a");
    await post("b");
    await post("a", "192.0.2.2");
    const res = await app.inject("/api/stats");
    expect(res.headers["cache-control"]).toContain("max-age=300");
    expect(res.json()).toEqual({ uses: { a: 2, b: 1 } });
    expect(saved).toBeUndefined();
    items = items.slice(0, 1);
    await vi.advanceTimersByTimeAsync(300000);
    expect(saved.uses).toEqual({ a: 2, b: 1 });
    expect(JSON.stringify(saved)).not.toContain("192.0.2");
    expect((await post("b")).statusCode).toBe(404);
    await post("a", "other");
    await app.close();
    expect(saved.uses.a).toBe(3);
    app = open();
    now = 86400000 - 1;
    await post("a");
    expect((await app.inject("/api/stats")).json().uses.a).toBe(3);
    now++;
    await post("a");
    expect((await app.inject("/api/stats")).json().uses.a).toBe(4);
    for (let i = 0; i < 30; i++) expect((await post("a", "visitor")).statusCode).toBe(200);
    expect((await post("a", "visitor")).statusCode).toBe(429);
    now += 3600000;
    expect((await post("a", "visitor")).statusCode).toBe(200);
    expect((await app.inject("/api/stats")).json().uses.a).toBe(5);
  } finally {
    await app.close();
    vi.useRealTimers();
  }
});

it("counts every campaign and caps the chapter list and normalized preview", () => {
  const chapters = Array.from({ length: 61 }, (_, i) => ({
    id: String(i),
    titleKey: "title" + i,
    order: i,
    pages: [{ id: "p", width: 200 }],
  }));
  const quests = Array.from({ length: 42 }, (_, i) => ({
    id: String(i),
    deps: i ? [String(i - 1)] : [],
    chapterId: "0",
    pageId: "p",
    x: i * 3 - 15,
    y: 10,
  }));
  const shape = shapeOf(
    Buffer.from(
      JSON.stringify({
        lang: { en_US: { title0: "First" } },
        config: {
          campaigns: [
            { chapters, quests },
            { chapters: chapters.slice(0, 1), quests: quests.slice(0, 1) },
          ],
        },
      }),
    ),
    "en_US",
  );
  expect(shape.chapterList).toHaveLength(60);
  expect(shape.preview.nodes).toHaveLength(40);
  expect(shape.preview.edges).toHaveLength(39);
  expect({
    ...shape,
    chapterList: shape.chapterList.slice(0, 2),
    preview: {
      nodes: shape.preview.nodes.map((n) => [n.x, n.y, n.kind].join(":")),
      edges: shape.preview.edges.map((e) => e.join("-")),
    },
  }).toMatchSnapshot();
});
