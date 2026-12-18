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

export async function notify(url, issue, meta, result, image, http = fetch) {
  if (!url) return console.info("Discord disabled");
  try {
    const embed = {
      title: result + " · " + meta.title,
      url: issue.html_url,
      description: meta.type + " · " + meta.author,
      image: image ? { url: image } : undefined,
    };
    const res = await http(url, {
      method: "POST",
      signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ allowed_mentions: { parse: [] }, embeds: [embed] }),
    });
    if (!res.ok) throw Error();
  } catch {
    console.warn("Discord notification failed");
  }
}
