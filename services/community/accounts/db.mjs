import pg from "pg";
import { fail } from "../validation.mjs";

// int8 columns are byte counts and millisecond times, all far below 2^53.
pg.types.setTypeParser(20, Number);

const schema = `
create table if not exists accounts (
  id text primary key,
  name text,
  bio text not null default '',
  auto_backup boolean not null default true,
  disabled boolean not null default false,
  created_at bigint not null
);
create table if not exists identities (
  account text not null references accounts on delete cascade,
  type text not null check (type in ('email', 'discord')),
  value text not null,
  created_at bigint not null,
  primary key (type, value),
  unique (account, type)
);
create table if not exists sessions (
  hash text primary key,
  account text not null references accounts on delete cascade,
  created_at bigint not null,
  expires_at bigint not null,
  verified_at bigint not null
);
create index if not exists sessions_account on sessions (account);
create table if not exists login_codes (
  challenge text primary key,
  email text not null,
  purpose text not null,
  account text,
  hash text not null,
  attempts int not null default 0,
  used boolean not null default false,
  created_at bigint not null
);
create index if not exists login_codes_email on login_codes (email, created_at);
create table if not exists project_backups (
  id text primary key,
  account text not null references accounts on delete cascade,
  project text not null,
  name text not null,
  size bigint not null,
  hash text not null,
  created_at bigint not null,
  delete_after bigint
);
create index if not exists project_backups_project on project_backups (account, project, created_at);
create table if not exists submissions (
  id text primary key,
  account text references accounts on delete set null,
  issue bigint not null,
  title text not null,
  contact_hash text,
  created_at bigint not null
);
create index if not exists submissions_account on submissions (account, created_at);
create index if not exists submissions_contact on submissions (contact_hash) where account is null;
create table if not exists claims (
  id text not null,
  account text not null references accounts on delete cascade,
  note text not null,
  at bigint not null,
  primary key (id, account)
);
create table if not exists favorites (
  account text not null references accounts on delete cascade,
  item text not null,
  title text not null,
  at bigint not null,
  primary key (account, item)
);
create table if not exists dead_files (
  key text primary key,
  at bigint not null
);
`;

/** Wraps anything with query(text, params). Tests pass PGlite, the service passes a pg pool. */
export function database(source) {
  let ready;
  const start = () =>
    (ready ??= Promise.resolve(source.exec ? source.exec(schema) : source.query(schema)).catch((error) => {
      ready = undefined;
      throw error;
    }));
  const guard = async (run) => {
    try {
      await start();
      return await run();
    } catch (error) {
      if (error.publicCode) throw error;
      // Never print the message: it can hold column values such as an address.
      console.error("Account database failed", error.code ?? error.name);
      fail("accounts_unavailable", 503);
    }
  };
  const wrap = (client) => async (text, params) => (await client.query(text, params)).rows;
  return {
    query: (text, params) => guard(() => wrap(source)(text, params)),
    /** Runs fn(query) in one transaction. A thrown error rolls back. */
    tx: (fn) =>
      guard(async () => {
        if (source.transaction) return source.transaction((client) => fn(wrap(client)));
        const client = await source.connect();
        let broken;
        try {
          await client.query("begin");
          const result = await fn(wrap(client));
          await client.query("commit");
          return result;
        } catch (error) {
          await client.query("rollback").catch((failure) => (broken = failure));
          throw error;
        } finally {
          client.release(broken);
        }
      }),
    close: () => source.end?.(),
  };
}

export function connect(url) {
  const pool = new pg.Pool({
    connectionString: url,
    max: 5,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
  });
  pool.on("error", (error) => console.error("Idle database connection failed", error.code ?? error.name));
  return database(pool);
}
