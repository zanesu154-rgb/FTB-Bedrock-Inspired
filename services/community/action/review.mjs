import { github, notify, status, validId } from "./shared.mjs";

function publicFields({
  id,
  type,
  title,
  description,
  language,
  author,
  license,
  requiredAddons,
  hasScripts,
}) {
  if (
    !validId.test(id) ||
    !["work", "template"].includes(type) ||
    ![title, description, language, author, license].every((x) => typeof x === "string") ||
    !Array.isArray(requiredAddons) ||
    !requiredAddons.every((x) => typeof x === "string") ||
    typeof hasScripts !== "boolean"
  )
    throw Error("Invalid submission metadata");
  return { id, type, title, description, language, author, license, requiredAddons, hasScripts };
}

function payload(issue) {
  const match = issue.body?.match(/^```json\r?\n(.*?)\r?\n```$/m);
  if (!match) throw Error("Missing submission metadata");
  return publicFields(JSON.parse(match[1]));
}

function indexItem(release) {
  const meta = publicFields(JSON.parse(release.body));
  if (release.tag_name !== "sub-" + meta.id) throw Error("Mismatched tag");
  const assets = new Map(release.assets.map((a) => [a.name, a.browser_download_url]));
  const screenshots = [...assets.keys()]
    .filter((n) => n.startsWith("screenshot_"))
    .sort()
    .map((n) => assets.get(n));
  const downloads = {
    pc: assets.get("mcaddon_pc.mcaddon"),
    mobile: assets.get("mcaddon_mobile.mcaddon"),
    backup: assets.get("backup.json"),
  };
  return { ...meta, screenshots, downloads, approvedAt: release.published_at };
}

async function* releases(api) {
  for (let page = 1; ; page++) {
    const rows = await api("releases?per_page=100&page=" + page);
    yield* rows.filter((r) => /^sub-[a-f0-9]{32}$/.test(r.tag_name));
    if (rows.length < 100) break;
  }
}

async function rebuild(api, branch) {
  const path = "contents/community/index.json";
  for (let attempt = 0; ; attempt++) {
    const old = await api(path + "?ref=" + encodeURIComponent(branch), "GET", undefined, true);
    const items = [];
    for await (const release of releases(api)) if (!release.draft) items.push(indexItem(release));
    items.sort((a, b) => b.approvedAt.localeCompare(a.approvedAt) || a.id.localeCompare(b.id));
    const json = JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), items }, null, 2) + "\n";
    try {
      await api(path, "PUT", {
        branch,
        sha: old?.sha,
        message: "更新社区投稿索引",
        content: Buffer.from(json).toString("base64"),
      });
      return;
    } catch (error) {
      if (attempt >= 3 || ![409, 422].includes(error.githubStatus)) throw error;
    }
  }
}

async function internal(http, env, id, operation, data) {
  const url = new URL("/api/internal/submissions/" + id + "/" + operation, env.SERVICE_URL);
  if (url.protocol !== "https:") throw Error("HTTPS required");
  const response = await http(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30000),
    method: data ? "POST" : "GET",
    body: JSON.stringify(data),
    headers: {
      Authorization: "Bearer " + env.BTB_COMMUNITY,
      ...(data && { "Content-Type": "application/json" }),
    },
  });
  if (!response.ok) throw Error("Cannot retrieve submission");
  return response.json();
}

async function publish(api, http, env, issue, meta, tag) {
  const { issueNumber, files } = await internal(http, env, meta.id, "files");
  if (issueNumber !== issue.number) throw Error("Issue mismatch");
  const draft = await api("releases", "POST", {
    tag_name: tag,
    draft: true,
    name: meta.title,
    body: JSON.stringify({ issueNumber, ...meta }).replace(
      /[<>`@!*_]/g,
      (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
    ),
  });
  const path = "releases/" + draft.id;
  try {
    for (const [name, link] of Object.entries(files)) {
      const file = await http(link, { signal: AbortSignal.timeout(60000), redirect: "error" });
      if (!file.ok) throw Error("Cannot download submission file");
      await api(
        path + "/assets?name=" + encodeURIComponent(name),
        "POST",
        new Uint8Array(await file.arrayBuffer()),
      );
    }
  } catch (error) {
    await api(path, "DELETE");
    throw error;
  }
  return api(path, "PATCH", { draft: false, make_latest: "false" });
}

export async function review(number, env, http = fetch) {
  if (!env.BTB_COMMUNITY || !Number.isSafeInteger(number)) throw Error("Missing token or issue");
  const api = github(env.BTB_COMMUNITY, http);
  const issue = await api("issues/" + number);
  const result = status(issue);
  if (!issue.labels.some((l) => l.name === "submission")) return;
  if (env.TRIGGER_LABEL === "relink") {
    if (!issue.labels.some((l) => l.name === "relink")) return;
    const receipt = await internal(http, env, payload(issue).id, "relink", { issueNumber: issue.number });
    if (!receipt.ok) throw Error("Relink failed");
    await api("issues/" + number + "/labels/relink", "DELETE", undefined, true);
    return;
  }
  if (result === "pending") return;
  const meta = payload(issue);
  const tag = "sub-" + meta.id;
  let existing;
  for await (const release of releases(api)) {
    if (release.tag_name === tag) {
      existing = release;
      break;
    }
  }
  if (existing && JSON.parse(existing.body).issueNumber !== issue.number) throw Error("Issue mismatch");
  if (existing && (existing.draft || result !== "approved")) {
    await api("releases/" + existing.id, "DELETE");
    await api("git/refs/tags/" + tag, "DELETE", undefined, true);
  }
  if (result === "approved" && (!existing || existing.draft)) {
    await publish(api, http, env, issue, meta, tag);
  }
  await rebuild(api, env.PAGES_BRANCH || "gh-pages");
  await notify(env.DISCORD_WEBHOOK_URL, issue, meta, result, undefined, http);
}
