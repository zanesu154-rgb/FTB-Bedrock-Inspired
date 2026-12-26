import { syncStats } from "../action/stats.mjs";
import { describe, it, expect, vi, afterEach } from "vitest";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { createApp } from "../app.mjs";
import { cleanup } from "../storage.mjs";
import { review } from "../action/review.mjs";

const env = {
  BTB_Community: "mock",
  BTB_COMMUNITY: "mock",
  HCAPTCHA_SECRET: "test",
  SERVICE_URL: "https://service.test",
  DISCORD_WEBHOOK_URL: "https://discord.test",
};
const meta = {
  type: "work",
  title: "<b>Example</b>",
  description: "<i>Test</i>",
  author: "Player",
  contact: "private@example.test",
  language: "en_US",
  hasScripts: true,
  license: "CC0",
  requiredAddons: ["Sample"],
};
const zip = await new JSZip().file("BP/manifest.json", "{}").generateAsync({ type: "nodebuffer" });
const noManifest = await new JSZip().file("abc", "x").generateAsync({ type: "nodebuffer" });
const png = Buffer.from("89504e470d0a1a0a", "hex");
const standard = { mcaddon_pc: ["book.mcaddon", zip], screenshot_0: ["photo.png", png] };
const apps = [];
afterEach(async () => {
  vi.useRealTimers();
  for (const app of apps.splice(0)) await app.close();
});

function fixture(captcha = true, discordStatus = 204) {
  let sequence = 0;
  let time = 0,
    issue,
    index,
    releases = [],
    tag = false;
  const pages = new Map(),
    assets = new Map(),
    blobs = new Map(),
    commits = [];
  let changes,
    conflict = false,
    head = 0;
  const objects = new Map(),
    notifications = [];
  const store = {
    readUses: async () => null,
    put: async (id, name, bytes) => objects.set(id + "/" + name, bytes),
    delete: async (id, name) => objects.delete(id + "/" + name),
    sign: async (id, name, seconds = 900) =>
      "https://bucket.test/" + id + "/" + name + "?ttl=" + seconds + "&seq=" + ++sequence,
    record: async (id) => JSON.parse(objects.get(id + "/record.json") || "null"),
    async *old(cutoff) {
      expect(cutoff).toBe(1);
      yield* [...objects.keys()].filter((k) => k.endsWith("/record.json")).map((k) => k.split("/")[0]);
    },
  };
  const http = async (url, init) => {
    const { hostname, pathname, searchParams } = new URL(url);
    if (hostname === "zanesu154-rgb.github.io") return Response.json(index ?? { version: 1, items: [] });
    if (hostname === "api.hcaptcha.com") {
      expect(init.body.get("response")).toBe("answer");
      return Response.json({ success: captcha });
    }
    if (hostname === "discord.test") {
      notifications.push(JSON.parse(init.body));
      return new Response(null, { status: discordStatus });
    }
    if (hostname === "service.test") {
      const res = await app.inject({
        url: pathname,
        method: init.method,
        payload: init.body,
        headers: init.headers,
      });
      return new Response(res.body, { status: res.statusCode });
    }
    if (hostname === "example.test") {
      expect(init.headers).toBeUndefined();
      return new Response(assets.get(pathname.slice(1)));
    }
    if (hostname === "bucket.test") return new Response(objects.get(pathname.slice(1)));
    const path = pathname.split("/BTB-Community/")[1];
    const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
    if (path === "issues") {
      issue = {
        ...body,
        number: 7,
        html_url: "https://example.test/7",
        state: "open",
        labels: body.labels.map((name) => ({ name })),
      };
      return Response.json(issue);
    }
    if (/^issues\/7\/labels\/(relink|refresh)$/.test(path) && init.method === "DELETE") {
      issue.labels = issue.labels.filter((l) => l.name !== path.split("/").pop());
      return Response.json(issue.labels);
    }
    if (path === "issues/7") return Response.json(issue);
    if (path === "releases" && !body) return Response.json(releases);
    if (path === "releases") {
      expect(body.body).not.toMatch(/private|contact|bucket\.test/);
      releases.push({ ...body, id: 9, assets: [] });
      return Response.json(releases[0]);
    }
    if (path === "releases/9/assets") {
      const name = searchParams.get("name");
      expect(init.body.byteLength).toBeGreaterThan(0);
      assets.set(name, init.body);
      releases[0].assets.push({
        name,
        download_count: name.startsWith("screenshot") ? 100 : 2,
        browser_download_url: "https://example.test/" + name,
      });
      return Response.json({});
    }
    if (path === "releases/9" && body) {
      tag = true;
      return Response.json(Object.assign(releases[0], body, { published_at: "2026-01-01T00:00:00Z" }));
    }
    if (path === "releases/9") releases = [];
    else if (path.startsWith("git/refs/tags/sub-")) tag = false;
    else if (path === "git/ref/heads/gh-pages") return Response.json({ object: { sha: "c" + head } });
    else if (path === "git/commits/c" + head) return Response.json({ tree: { sha: "t" + head } });
    else if (path === "git/trees/t" + head)
      return Response.json({
        tree: [...pages.keys()].map((path) => ({ path, type: "blob", sha: "previous" })),
      });
    else if (path === "git/blobs/previous")
      return Response.json({ content: Buffer.from(pages.get("community/index.json")).toString("base64") });
    else if (path === "git/blobs") {
      const sha = "blob" + blobs.size;
      blobs.set(sha, Buffer.from(body.content, body.encoding));
      return Response.json({ sha });
    } else if (path === "git/trees") {
      expect(body.base_tree).toBe("t" + head);
      changes = body.tree;
      return Response.json({ sha: "next" });
    } else if (path === "git/commits") {
      expect(body.parents).toEqual(["c" + head]);
      expect(body.tree).toBe("next");
      return Response.json({ sha: "c" + (head + 1) });
    } else if (path === "git/refs/heads/gh-pages") {
      expect(body.force).toBe(false);
      head++;
      if (conflict) {
        conflict = false;
        return new Response(null, { status: 422 });
      }
      commits.push(changes.map((row) => row.path));
      for (const row of changes) {
        if (row.sha === null) pages.delete(row.path);
        else pages.set(row.path, row.content ?? blobs.get(row.sha));
      }
      index = JSON.parse(pages.get("community/index.json"));
      return Response.json({});
    } else throw Error(path);
    return new Response(null, { status: 204 });
  };
  const app = createApp({ env, store, http, clock: () => time });
  apps.push(app);
  async function submit(data = meta, files = standard, ip = "local", realIp) {
    const form = new FormData();
    form.set("meta", JSON.stringify(data));
    form.set("hcaptchaToken", "answer");
    for (const [key, [name, bytes]] of Object.entries(files)) form.set(key, new Blob([bytes]), name);
    const req = new Request("https://service.test", { method: "POST", body: form });
    return app.inject({
      method: "POST",
      url: "/api/submissions",
      headers: {
        "content-type": req.headers.get("content-type"),
        "x-forwarded-for": ip,
        ...(realIp && { "x-real-ip": realIp }),
      },
      payload: Buffer.from(await req.arrayBuffer()),
    });
  }
  return {
    submit,
    get release() {
      return releases[0];
    },
    pages,
    assets,
    commits,
    conflictOnce: () => {
      conflict = true;
    },
    app,
    objects,
    store,
    http,
    notifications,
    advance: () => {
      time += 3600000;
    },
    get issue() {
      return issue;
    },
    get index() {
      return index;
    },
    get tag() {
      return tag;
    },
  };
}

describe("community", () => {
  it("limits browser origins and serves health", async () => {
    const { app } = fixture();
    const origin = "http://localhost:5173";
    const res = await app.inject({ url: "/api/health", headers: { origin } });
    expect(res.json()).toEqual({ ok: true });
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
    expect(
      (await app.inject({ url: "/api/health", headers: { origin: "https://untrusted.test" } })).statusCode,
    ).toBe(403);
  });
  it("rejects a closed unapproved submission without publishing", async () => {
    const f = fixture();
    const { id } = (await f.submit()).json();
    f.issue.state = "closed";
    await review(7, env, f.http);
    expect(f.tag).toBe(false);
    expect(f.index.items).toEqual([]);
    expect((await f.app.inject("/api/submissions/" + id + "/status")).json()).toEqual({ status: "rejected" });
  });
  it("receives, authenticates, publishes, rebuilds and removes", async () => {
    const f = fixture();
    const response = await f.submit();
    expect(response.statusCode).toBe(201);
    const { id, issueNumber } = response.json();
    expect(issueNumber).toBe(7);
    const url = "/api/internal/submissions/" + id + "/files";
    for (const authorization of ["", "Bearer invalid"])
      expect((await f.app.inject({ url, headers: { authorization } })).statusCode).toBe(401);
    const state = async () => (await f.app.inject("/api/submissions/" + id + "/status")).json().status;
    expect(await state()).toBe("pending");
    expect(f.issue.body).not.toMatch(/private|contact|bucket\.test|https?:|screenshot_0|mcaddon_pc/);
    expect((await f.store.record(id)).contact).toBe(meta.contact);
    const embed = f.notifications[0].embeds[0];
    expect(embed.url).toBe(f.issue.html_url);
    expect(embed.image.url).toContain("screenshot_0.png?ttl=259200");
    const text = JSON.stringify(embed);
    for (const value of [
      meta.contact,
      meta.author,
      meta.type,
      JSON.stringify(meta.language.replace("_","\\_")),
      meta.license,
      "含脚本",
      "mcaddon_pc.mcaddon?ttl=259200",
    ])
      expect(text).toContain(value);
    const internal = (await f.app.inject({ url, headers: { authorization: "Bearer mock" } })).json();
    expect(JSON.stringify(internal)).not.toContain("private");
    expect(internal.files["mcaddon_pc.mcaddon"]).toContain("ttl=900");
    f.issue.labels.push({ name: "approved" });
    expect(await state()).toBe("approved");
    await review(7, env, f.http);
    expect(f.tag).toBe(true);
    expect(f.index.items[0].id).toBe(id);
    expect({
      ...f.index,
      generatedAt: "now",
      items: f.index.items.map((item) => ({ ...item, id: "id" })),
    }).toMatchSnapshot();
    expect(JSON.stringify([f.index, f.notifications.slice(1)])).not.toContain("private");
    expect(f.notifications).toHaveLength(2);
    f.issue.state = "closed";
    await review(7, env, f.http);
    expect(f.index.items).toHaveLength(1);
    f.issue.labels.push({ name: "removed" });
    await review(7, env, f.http);
    expect(f.tag).toBe(false);
    expect(f.index.items).toEqual([]);
    await cleanup(f.store, async () => f.issue, 30 * 86400000 + 1);
    expect(f.objects.size).toBe(1);
    expect(await state()).toBe("removed");
  });
  it("publishes and removes the Pages backup atomically, repairing old releases on rebuild", async () => {
    const f = fixture();
    const backup = await readFile("../../public/tour/demo-project.json");
    const { id } = (
      await f.submit({ ...meta, type: "template" }, { ...standard, backup: ["test.json", backup] })
    ).json();
    const path = "community/templates/" + id + ".json";
    const index = "community/index.json";
    f.issue.labels.push({ name: "approved" });
    f.conflictOnce();
    await review(7, env, f.http);
    expect(f.commits).toEqual([[path, index]]);
    expect(f.pages.get(path).equals(backup)).toBe(true);
    expect(Buffer.from(f.assets.get("backup.json")).equals(backup)).toBe(true);
    expect(f.index.items[0].downloads).toMatchObject({
      pc: "https://example.test/mcaddon_pc.mcaddon",
      backup: "https://zanesu154-rgb.github.io/BTB-Community/" + path,
    });
    f.pages.delete(path);
    f.objects.clear();
    await review(7, { ...env, PAGES_BASE_URL: "https://pages.test/custom/" }, f.http);
    expect(f.pages.get(path).equals(backup)).toBe(true);
    expect(f.index.items[0].downloads.backup).toBe("https://pages.test/custom/" + path);
    await review(7, env, f.http);
    expect(f.commits.at(-1)).toEqual([index]);
    f.issue.labels.push({ name: "removed" });
    await review(7, env, f.http);
    expect(f.commits.at(-1)).toEqual([path, index]);
    expect(f.pages.has(path)).toBe(false);
    expect(f.index.items).toEqual([]);
  });
  it("preserves Markdown, escapes notifications and accepts exactly 2000 code points", async () => {
    const f = fixture();
    const description = "**<tag>**\n" + "😀".repeat(1990);
    const url = "https://www.curseforge.com/minecraft/foo";
    const res = await f.submit({ ...meta, description, requiredAddons: ["old", { name: "new", url }] });
    expect(res.statusCode).toBe(201);
    expect(f.issue.body).not.toContain("<tag>");
    const text = f.notifications[0].embeds[0].description;
    expect(text).not.toContain("**");
    expect(text.match(/😀/gu)).toHaveLength(290);
    f.issue.labels.push({ name: "approved" });
    await review(7, env, f.http);
    expect(f.index.items[0]).toMatchObject({
      description,
      requiredAddons: [{ name: "old" }, { name: "new", url }],
    });
    for (const value of [description + "a", "abc\u0001"])
      expect((await f.submit({ ...meta, description: value })).json().error).toBe("invalid_meta");
  });
  it.each([
    "http://github.com",
    "https://github.com.example.org",
    "https://github.com@other.test",
    "javascript:alert(1)",
    "https://www.modrinth.com",
    "invalid",
  ])("blocks %s", async (url) => {
    expect((await fixture().submit({ ...meta, requiredAddons: [{ name: "bad", url }] })).json()).toEqual({
      error: "invalid_meta",
    });
  });
  it.each(["work", "template"])("keeps %s shape, stats and featured independent", async (type) => {
    const f = fixture();
    const backup = await readFile("../../public/tour/demo-project.json");
    const data = JSON.parse(backup);
    const { id } = (
      await f.submit(
        { ...meta, type },
        { ...standard, mcaddon_mobile: standard.mcaddon_pc, backup: ["a.json", backup] },
      )
    ).json();
    f.issue.labels.push({ name: "approved" });
    await review(7, env, f.http);
    const shape = f.index.items[0].shape;
    expect(shape.quests).toBe(data.config.campaigns[0].quests.length);
    expect(shape.chapters).toBe(data.config.campaigns[0].chapters.length);
    expect(shape.preview.nodes.length).toBeGreaterThan(0);
    let count = 7;
    const http = (url, init) =>
      new URL(url).pathname === "/api/stats" ? Response.json({ uses: { [id]: count } }) : f.http(url, init);
    await syncStats(env, http);
    const expected = type === "template" ? { downloads: 2, uses: 7 } : { downloads: 4 };
    expect(f.index.items[0].stats).toEqual(expected);
    const at = f.index.statsAt;
    expect(Date.parse(at)).toBeGreaterThan(0);
    await syncStats(env, http);
    expect(f.commits).toHaveLength(2);
    f.issue.labels.push({ name: "featured" });
    const toggle = () => review(7, { ...env, TRIGGER_LABEL: "featured" }, f.http);
    await toggle();
    expect(f.index.items[0]).toMatchObject({ featured: true, shape, stats: expected });
    expect(f.index.statsAt).toBe(at);
    if (type === "template") count++;
    else f.release.assets.find((a) => a.name === "mcaddon_pc.mcaddon").download_count++;
    await syncStats(env, http);
    expect(f.index.items[0].featured).toBe(true);
    f.issue.labels.pop();
    await toggle();
    expect(f.index.items[0].featured).toBeUndefined();
    expect(f.index.items[0].stats).toEqual(
      type === "template" ? { downloads: 2, uses: 8 } : { downloads: 5 },
    );
    expect(f.commits).toHaveLength(5);
  });
  it("uses the editor backup validator", async () => {
    const backup = await readFile("../../public/tour/demo-project.json");
    const f = fixture();
    const data = { ...meta, type: "template" };
    const files = { backup: ["demo.json", backup], screenshot_0: standard.screenshot_0 };
    expect((await f.submit(data, files)).statusCode).toBe(201);
    expect((await f.submit({ ...data, license: "仅供下载游玩" }, files)).json().error).toBe(
      "invalid_submission",
    );
  });
  it.each([
    ["captcha_failed", {}, false],
    ["invalid_extension", { screenshot_0: ["photo.exe", png] }],
    ["invalid_image", { screenshot_0: ["photo.png", zip] }],
    ["invalid_addon", { mcaddon_pc: ["x.mcaddon", Buffer.from("PK\x03\x04broken")] }],
    ["invalid_addon", { mcaddon_pc: ["x.mcaddon", noManifest] }],
    ["invalid_backup", { backup: ["test.json", "{}"] }],
    ["too_large", { screenshot_1: ["b.png", Buffer.alloc(2097153)] }],
    [
      "too_large",
      {
        mcaddon_pc: ["a.mcaddon", Buffer.alloc(20 * 1024 * 1024)],
        mcaddon_mobile: ["b.mcaddon", Buffer.alloc(10 * 1024 * 1024)],
      },
    ],
  ])("rejects %s", async (error, files, captcha = true) => {
    const f = fixture(captcha);
    expect((await f.submit(meta, { ...standard, ...files })).json()).toEqual({ error });
    expect(f.objects.size).toBe(0);
  });
  it("publishes a changed credit without a new review notice", async () => {
    const f = fixture();
    await f.submit();
    f.issue.labels.push({ name: "approved" });
    await review(7, env, f.http);
    const notices = f.notifications.length;
    f.issue.body = f.issue.body.replaceAll("Player", "Anonymous");
    f.issue.labels.push({ name: "refresh" });
    await review(7, { ...env, TRIGGER_LABEL: "refresh" }, f.http);
    expect(f.index.items[0]).toMatchObject({ author: "Anonymous", downloads: { pc: expect.any(String) } });
    expect(f.issue.labels.map((l) => l.name)).not.toContain("refresh");
    expect(f.notifications).toHaveLength(notices);
  });
  it.each([204, 503])("removes relink only after private delivery (%s)", async (code) => {
    const f = fixture(true, code);
    const res = await f.submit();
    expect(res.statusCode).toBe(201);
    const url = "/api/internal/submissions/" + res.json().id + "/relink";
    expect((await f.app.inject({ method: "POST", url })).statusCode).toBe(401);
    expect(
      (
        await f.app.inject({
          method: "POST",
          url,
          headers: { authorization: "Bearer mock" },
          payload: { issueNumber: 8 },
        })
      ).statusCode,
    ).toBe(404);
    f.issue.labels.push({ name: "relink" });
    const job = review(7, { ...env, TRIGGER_LABEL: "relink" }, f.http);
    if (code === 204) await job;
    else await expect(job).rejects.toThrow();
    expect(f.issue.labels.some((l) => l.name === "relink")).toBe(code !== 204);
    expect(f.notifications).toHaveLength(2);
    expect(f.notifications[1].embeds[0].image.url).not.toBe(f.notifications[0].embeds[0].image.url);
    expect(JSON.stringify(f.notifications[1])).toContain("mcaddon_pc.mcaddon?ttl=259200");
    expect(f.tag).toBe(false);
    expect(f.index).toBeUndefined();
  });
  it("prefers X-Real-IP over changing forwarded chains", async () => {
    const f = fixture(false);
    for (let i = 0; i < 4; i++)
      expect((await f.submit(meta, standard, "x, " + i, "real")).statusCode).toBe(i === 3 ? 429 : 403);
    expect((await f.submit(meta, standard, "x, 3", "other")).statusCode).toBe(403);
  });
  it("ignores spoofed first forwarded addresses across rolling hour and day", async () => {
    const f = fixture(false);
    for (let i = 0; i < 10; i++) {
      if (i && i % 3 === 0) {
        expect((await f.submit(meta, standard, "spoofed, a")).statusCode).toBe(429);
        f.advance();
      }
      expect((await f.submit(meta, standard, i + ", a")).statusCode).toBe(403);
    }
    expect((await f.submit(meta, standard, "a")).statusCode).toBe(429);
  });
});
