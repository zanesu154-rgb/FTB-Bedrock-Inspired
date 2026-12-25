import { registerAccounts } from "./accounts/index.mjs";
import { clientIP, registerUses } from "./uses.mjs";
import Fastify from "fastify";
import multipart from "@fastify/multipart";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { github, notify, status, validId } from "./action/shared.mjs";
import { readSubmission, fail, totalLimit } from "./validation.mjs";

const digest = (text) => createHash("sha256").update(text).digest();
const hour = 3600000;
function rateLimiter(clock) {
  const visits = new Map();
  let sweep = 0;
  return (ip) => {
    const now = clock();
    if (now >= sweep) {
      for (const [key, rows] of visits) if (rows.at(-1) <= now - 24 * hour) visits.delete(key);
      sweep = now + hour;
    }
    const recent = (visits.get(ip) ?? []).filter((t) => t > now - 24 * hour);
    if (recent.length >= 10 || recent.filter((t) => t > now - hour).length >= 3) fail("rate_limited", 429);
    visits.set(ip, [...recent, now]);
  };
}

// Escape Markdown in the summary and keep the fenced JSON unambiguous.
const escape = (text) => text.replace(/[^\p{L}\p{N} ]/gu, (c) => "&#" + c.codePointAt(0) + ";");
function issueData(id, meta) {
  const lines = [
    meta.type + " · " + escape(meta.title),
    escape(meta.description),
    escape(meta.author) + " · " + escape(meta.language) + " · " + escape(meta.license),
    meta.hasScripts ? "含脚本" : "无脚本",
    "附属包 " + escape(meta.requiredAddons.map((a) => a.name).join("、")),
  ];
  lines.push(
    "```json\n" +
      JSON.stringify({ id, ...meta }).replace(
        /[`<>]/g,
        (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
      ) +
      "\n```",
  );
  return {
    title: "[" + meta.type + "] " + meta.title,
    labels: ["submission", "type:" + meta.type],
    body: lines.join("\n\n"),
  };
}

export function createApp({
  env,
  store,
  db,
  http = fetch,
  api = github(env.BTB_Community, http),
  clock = Date.now,
}) {
  const app = Fastify({ requestTimeout: 300000 });
  const origins = (env.ALLOWED_ORIGINS ?? "https://beatthebedrock.com,https://zanesu154-rgb.github.io,http://localhost:5173")
    .split(",")
    .map((s) => s.trim());
  const limit = rateLimiter(clock);
  registerUses(app, { store, env, http, clock });
  app.register(multipart, {
    limits: { fileSize: totalLimit, files: 7, fields: 2, parts: 10, fieldSize: 65536 },
  });
  app.addHook("onRequest", async (req, reply) => {
    reply.header("Vary", "Origin");
    const origin = req.headers.origin;
    if (!origin) return;
    if (!origins.includes(origin)) fail("origin_denied", 403);
    reply.header("Access-Control-Allow-Origin", origin);
  });
  app.options("/*", async (_, reply) =>
    reply
      .code(204)
      .header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE")
      .header("Access-Control-Allow-Credentials", "true")
      .header("Access-Control-Max-Age", "600")
      .header("Access-Control-Allow-Headers", "Content-Type")
      .send(),
  );
  app.setErrorHandler((error, _, reply) => {
    if (error.publicCode) return reply.code(error.status).send({ error: error.publicCode });
    if (error.statusCode === 413) return reply.code(413).send({ error: "too_large" });
    if (error.statusCode < 500) return reply.code(400).send({ error: "invalid_form" });
    console.error("Community request failed", error.githubStatus ?? "upstream");
    reply.code(502).send({ error: "upstream_failed" });
  });
  app.setNotFoundHandler(() => fail("not_found", 404));
  app.get("/api/health", async () => ({ ok: true }));
  const captcha = async (response) => {
    const result = await http("https://api.hcaptcha.com/siteverify", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      body: new URLSearchParams({ secret: env.HCAPTCHA_SECRET, response }),
    });
    if (!result.ok) throw Error("verification unavailable");
    return (await result.json()).success === true;
  };
  registerAccounts(app, { db, store, env, http, clock, captcha });
  const links = async (id, names, expiresIn) =>
    Object.fromEntries(
      await Promise.all(names.map(async (name) => [name, await store.sign(id, name, expiresIn)])),
    );
  async function lookup(id) {
    const record = validId.test(id) && (await store.record(id));
    if (!record) fail("not_found", 404);
    return record;
  }
  app.get("/api/submissions/:id/status", async (req) => {
    const record = await lookup(req.params.id);
    return { status: status(await api("issues/" + record.issueNumber)) };
  });
  async function privateRecord(req) {
    if (
      !env.BTB_Community ||
      !timingSafeEqual(digest(req.headers.authorization ?? ""), digest("Bearer " + env.BTB_Community))
    )
      fail("unauthorized", 401);
    const { id } = req.params;
    const record = await lookup(id);
    if (!record.files.length) fail("not_found", 404);
    return record;
  }
  async function sendReview(id, record, issue, title) {
    const files = await links(id, record.files, 72 * 3600);
    return notify(
      env.DISCORD_WEBHOOK_URL,
      issue,
      record.meta,
      title,
      { files, contact: record.contact },
      http,
    );
  }
  app.post("/api/internal/submissions/:id/relink", async (req) => {
    const record = await privateRecord(req);
    if (req.body?.issueNumber !== record.issueNumber) fail("not_found", 404);
    const issue = await api("issues/" + record.issueNumber);
    if (!(await sendReview(req.params.id, record, issue, "更新审核链接"))) fail("notification_failed", 502);
    return { ok: true };
  });
  app.get("/api/internal/submissions/:id/files", async (req) => {
    const record = await privateRecord(req);
    return { issueNumber: record.issueNumber, files: await links(req.params.id, record.files) };
  });
  app.post(
    "/api/submissions",
    {
      onRequest: async (req) => {
        limit(clientIP(req));
      },
    },
    async (req, reply) => {
      const { meta, contact, files } = await readSubmission(req, captcha);
      const id = randomBytes(16).toString("hex");
      const names = [...files.keys()].sort();
      let issue;
      try {
        for (const [name, bytes] of files) await store.put(id, name, bytes);
        issue = await api("issues", "POST", issueData(id, meta));
        const record = { issueNumber: issue.number, files: names, contact, meta };
        await store.put(id, "record.json", JSON.stringify(record));
        await sendReview(id, record, issue, "待审").catch(() => console.warn("Review signing failed"));
        return reply.code(201).send({ id, issueNumber: issue.number });
      } catch (error) {
        await Promise.allSettled(names.map((name) => store.delete(id, name)));
        if (issue) await api("issues/" + issue.number, "PATCH", { state: "closed" }).catch(() => {});
        throw error;
      }
    },
  );
  return app;
}
