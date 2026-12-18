export async function* releases(api) {
  for (let page = 1; ; page++) {
    const rows = await api("releases?per_page=100&page=" + page);
    yield* rows.filter((r) => /^sub-[a-f0-9]{32}$/.test(r.tag_name));
    if (rows.length < 100) break;
  }
}

// Read index and templates from one commit, retry the entire update on contention.
export async function updatePages(api, env, edit) {
  const branch = (env.PAGES_BRANCH || "gh-pages").split("/").map(encodeURIComponent).join("/");
  for (let attempt = 0; ; attempt++) {
    const head = await api("git/ref/heads/" + branch);
    const parent = head.object.sha;
    const commit = await api("git/commits/" + parent);
    const current = await api("git/trees/" + commit.tree.sha + "?recursive=1");
    if (current.truncated) throw Error("Incomplete Pages tree");
    const existing = new Set(current.tree.filter((row) => row.type === "blob").map((row) => row.path));
    const tree = [];
    const row = current.tree.find((entry) => entry.path === "community/index.json");
    let index = { version: 1, items: [] };
    if (row) {
      const file = await api("git/blobs/" + row.sha);
      index = JSON.parse(Buffer.from(file.content, "base64"));
    }
    if (!(await edit(index, existing, tree))) return;
    index.generatedAt = new Date().toISOString();
    const content = JSON.stringify(index, null, 2) + "\n";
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
