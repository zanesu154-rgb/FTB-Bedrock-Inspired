import { day } from "./sessions.mjs";

const saved = ["accounts", "identities", "project_backups", "submissions", "favorites"];
const keep = 7;
const copy = (now) => "database/" + new Date(now).toISOString().slice(0, 10) + ".json";

/** Expired rows, deleted files, and one copy of the tables per day. */
export async function upkeep({ db, store, clock }) {
  const now = clock();
  await db.query("delete from sessions where expires_at <= $1", [now]);
  // The daily mail count reads the codes of today, so keep two days.
  await db.query("delete from login_codes where created_at < $1", [now - 2 * day]);
  await db.query("delete from claims where at < $1", [now - 30 * day]);
  await db.query(
    `with gone as (delete from project_backups where delete_after <= $1 returning id, account)
     insert into dead_files (key, at) select 'backups/' || account || '/' || id || '.json', 0 from gone on conflict do nothing`,
    [now],
  );
  // An upload may still be running for a file listed less than an hour ago.
  for (const { key } of await db.query("select key from dead_files where at < $1 limit 5000", [now - 3600000])) {
    await store.deleteFile(key);
    await db.query("delete from dead_files where key = $1", [key]);
  }
  if (!(await store.getFile(copy(now)))) {
    const tables = {};
    for (const table of saved) tables[table] = await db.query("select * from " + table);
    await store.putFile(copy(now), JSON.stringify({ at: now, tables }));
  }
  for (let age = keep; age < keep + 7; age++) await store.deleteFile(copy(now - age * day));
}

/** Puts a daily copy back. Only into an empty database, so it can never overwrite newer data. */
export async function restore({ db, store }, date) {
  const file = await store.getFile("database/" + date + ".json");
  if (!file) throw Error("No copy for " + date);
  const { tables } = JSON.parse(file);
  return db.tx(async (query) => {
    if ((await query("select 1 from accounts limit 1")).length) throw Error("The database is not empty");
    for (const table of saved)
      for (const row of tables[table] ?? []) {
        const names = Object.keys(row).filter((name) => /^[a-z_]+$/.test(name));
        await query(
          `insert into ${table} (${names.join(", ")}) values (${names.map((_, i) => "$" + (i + 1)).join(", ")})`,
          names.map((name) => row[name]),
        );
      }
    return tables.accounts.length;
  });
}
