// Run in the Railway console: npm run admin --prefix services/community -- find someone
import { pathToFileURL } from "node:url";
import { connect } from "./accounts/db.mjs";
import { restore } from "./accounts/upkeep.mjs";
import { github } from "./action/shared.mjs";
import { cleanup, storage } from "./storage.mjs";

export async function admin(db, store, api, [command, value, ...rest]) {
  const find = (id) =>
    db.query(
      `select a.id, a.name, a.disabled, a.created_at, count(distinct b.project)::int as projects,
              coalesce(string_agg(distinct i.type, ','), '') as methods
       from accounts a left join identities i on i.account = a.id left join project_backups b on b.account = a.id
       where a.id = $1 or strpos(lower(a.name), lower($1)) > 0
          or a.id = (select account from identities where value = lower($1)) or a.id = (select account from identities where value = $1)
       group by a.id order by a.created_at limit 20`,
      [id],
    );
  const update = async (text, params) => {
    const rows = await db.query(text + " returning id, name, disabled", params);
    if (!rows.length) throw Error("No such account");
    return rows;
  };
  if (command === "stats") return db.query("select count(*)::int as accounts, (select coalesce(sum(size), 0)::bigint from project_backups) as bytes, (select count(*)::int from login_codes where created_at > $1) as mails_24h from accounts", [Date.now() - 86400000]);
  if (command === "restore" && value) return "Restored accounts: " + (await restore({ db, store }, value));
  if (command === "clean") return "Posts cleaned: " + (await cleanup(store, api, Date.now(), 0));
  if (!value) return "claim <post> <account id>, unclaim <post>, clean, find <name|id|email>, disable <id>, enable <id>, rename <id> <name>, stats, restore <YYYY-MM-DD>";
  if (command === "find") return (await find(value)).map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() }));
  if (command === "claim") {
    const record = await store.record(value);
    if (!record) throw Error("No such post");
    const [account] = await db.query("select id, name from accounts where id = $1", [rest[0] ?? ""]);
    if (!account) throw Error("No such account");
    const issue = await api("issues/" + record.issueNumber);
    await db.query(
      `insert into submissions (id, account, issue, title, created_at) values ($1, $2, $3, $4, $5)
       on conflict (id) do update set account = excluded.account`,
      [value, account.id, record.issueNumber, record.meta?.title ?? issue.title.replace(/^\[\w+\] /, ""), Date.parse(issue.created_at)],
    );
    await db.query("delete from claims where id = $1", [value]);
    return account;
  }
  if (command === "unclaim") return db.query("update submissions set account = null, contact_hash = null where id = $1 returning id, title", [value]);
  if (command === "enable") return update("update accounts set disabled = false where id = $1", [value]);
  if (command === "rename") return update("update accounts set name = $2 where id = $1", [value, rest.join(" ") || null]);
  if (command === "disable") {
    const rows = await update("update accounts set disabled = true where id = $1", [value]);
    await db.query("delete from sessions where account = $1", [value]);
    return rows;
  }
  throw Error("Unknown command");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = connect(process.env.DATABASE_URL);
  try {
    console.log(await admin(db, storage(process.env), github(process.env.BTB_Community), process.argv.slice(2)));
  } catch (error) {
    console.error(error.publicCode ?? error.message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
