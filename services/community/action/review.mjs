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

const templatePath = (id) => "community/templates/" + id + ".json";
const blob = (path, sha) => ({ path, mode: "100644", type: "blob", sha });

async function rebuild(api, http, env, submittedId, uploadedBackup) {
  const branch = (env.PAGES_BRANCH || "gh-pages").split("/").map(encodeURIComponent).join("/");
  const base = (env.PAGES_BASE_URL || "https://zanesu154-rgb.github.io/BTB-Community").replace(/\/+$/, "");
  for (let attempt = 0; ; attempt++) {
    const head = await api("git/ref/heads/" + branch);
    const parent = head.object.sha;
    const commit = await api("git/commits/" + parent);
    const current = await api("git/trees/" + commit.tree.sha + "?recursive=1");
    if (current.truncated) throw Error("Incomplete Pages tree");
    const existing = new Set(current.tree.filter((row) => row.type === "blob").map((row) => row.path));
    const tree = [];
    const items = [];
    for await (const release of releases(api)) {
      if (release.draft) continue;
      const item = indexItem(release);
      if (item.type === "template") {
        const path = templatePath(item.id);
        if (!existing.has(path)) {
          let bytes = item.id === submittedId ? uploadedBackup : undefined;
          if (!bytes) {
            if (!item.downloads.backup) throw Error("Template has no backup");
            // Public Release download follows redirects in Node, without repository credentials.
            const file = await http(item.downloads.backup, { signal: AbortSignal.timeout(60000) });
            if (!file.ok) throw Error("Template backfill failed");
            bytes = new Uint8Array(await file.arrayBuffer());
          }
          const saved = await api("git/blobs", "POST", {
            encoding: "base64",
            content: Buffer.from(bytes).toString("base64"),
          });
          tree.push(blob(path, saved.sha));
        }
        item.downloads.backup = base + "/" + path;
      }
      items.push(item);
    }
    const target = templatePath(submittedId);
    if (existing.has(target) && !items.some((item) => item.id === submittedId && item.type === "template"))
      tree.push(blob(target, null));
    items.sort((a, b) => b.approvedAt.localeCompare(a.approvedAt) || a.id.localeCompare(b.id));
    const content =
      JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), items }, null, 2) + "\n";
    tree.push({ path: "community/index.json", mode: "100644", type: "blob", content });
    const next = await api("git/trees", "POST", { base_tree: commit.tree.sha, tree });
    const revision = await api("git/commits", "POST", {
      message: "同步社区投稿索引与模板",
      tree: next.sha,
      parents: [parent],
    });
    try {
      // Only advance from the head read above. Rebuild against a concurrent writer's tree on conflict.
      await api("git/refs/heads/" + branch, "PATCH", { sha: revision.sha, force: false });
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
  let backup;
  try {
    for (const [name, link] of Object.entries(files)) {
      const file = await http(link, { signal: AbortSignal.timeout(60000), redirect: "error" });
      if (!file.ok) throw Error("Cannot download submission file");
      const bytes = new Uint8Array(await file.arrayBuffer());
      await api(path + "/assets?name=" + encodeURIComponent(name), "POST", bytes);
      if (meta.type === "template" && name === "backup.json") backup = bytes;
    }
  } catch (error) {
    await api(path, "DELETE");
    throw error;
  }
  await api(path, "PATCH", { draft: false, make_latest: "false" });
  return backup;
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
  let backup;
  if (result === "approved" && (!existing || existing.draft)) {
    backup = await publish(api, http, env, issue, meta, tag);
  }
  await rebuild(api, http, env, meta.id, backup);
  await notify(env.DISCORD_WEBHOOK_URL, issue, meta, result, undefined, http);
}
