export const repo = "zanesu154-rgb/BTB-Community";
export const validId = /^[a-f0-9]{32}$/;
export function status(issue) {
  const has = (name) => issue.labels.some((label) => label.name === name);
  if (has("removed")) return "removed";
  if (has("rejected")) return "rejected";
  if (has("approved")) return "approved";
  return issue.state === "closed" ? "rejected" : "pending";
}

export function github(token, http = fetch) {
  return async (path, method = "GET", data, optional = false) => {
    const binary = data instanceof Uint8Array;
    const host = binary ? "uploads.github.com" : "api.github.com";
    const res = await http(`https://${host}/repos/${repo}/${path}`, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(binary ? 120000 : 30000),
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "Content-Type": binary ? "application/octet-stream" : "application/json",
      },
      body: binary ? data : JSON.stringify(data),
    });
    if (optional && res.status === 404) return null;
    if (!res.ok) throw Object.assign(Error("GitHub " + res.status), { githubStatus: res.status });
    return res.status === 204 ? null : res.json();
  };
}

export const discordText = (text) => text.replace(/[\\`*_~|<>@#\[\]()]/g, "\\$&").replace(/^([>+\-])/gm, "\\$1");

export async function notify(url, issue, meta, result, review, http = fetch) {
  if (!url) return console.info("Discord disabled");
  try {
    const embed = {
      title: result + " · " + discordText(meta.title),
      url: issue.html_url,
      description:
        meta.type +
        " · " +
        discordText(meta.author) +
        "\n" +
        discordText([...meta.description].slice(0, 300).join("")),
    };
    if (review) {
      const entries = Object.entries(review.files);
      const first = entries.find(([name]) => name.startsWith("screenshot_"));
      if (first) embed.image = { url: first[1] };
      embed.fields = [
        { name: "语言", value: discordText(meta.language) },
        { name: "许可", value: discordText(meta.license) },
        { name: "含脚本", value: meta.hasScripts ? "是" : "否" },
        { name: "联系方式", value: review.contact || "未填写" },
        ...entries.map(([name, url]) => ({ name, value: "[下载（72 小时有效）](" + url + ")" })),
      ];
    }
    const res = await http(url, {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowed_mentions: { parse: [] }, embeds: [embed] }),
    });
    if (!res.ok) throw Error();
    return true;
  } catch {
    console.warn("Discord notification failed");
    return false;
  }
}

const hosts = new Set([
  "curseforge.com",
  "www.curseforge.com",
  "mcpedl.com",
  "www.mcpedl.com",
  "github.com",
  "modrinth.com",
]);
export function normalizeAddons(rows) {
  return rows.map((row) => {
    const { name, url } = typeof row === "string" ? { name: row } : row;
    if (typeof name !== "string" || !name.trim() || [...name].length > 100) throw Error("Invalid addon");
    if (url === undefined) return { name };
    if (typeof url !== "string" || !/^https:\/\//i.test(url) || /[\s\\]/.test(url))
      throw Error("Invalid addon URL");
    const parsed = new URL(url);
    if (!hosts.has(parsed.hostname) || parsed.username || parsed.password) throw Error("Invalid addon host");
    return { name, url };
  });
}
