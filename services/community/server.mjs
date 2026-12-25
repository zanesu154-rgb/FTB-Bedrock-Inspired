import { connect } from "./accounts/db.mjs";
import { createApp } from "./app.mjs";
import { storage, cleanup } from "./storage.mjs";
import { github } from "./action/shared.mjs";

const env = process.env;
for (const key of [
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
  "AWS_DEFAULT_REGION",
  "AWS_ENDPOINT_URL",
  "AWS_S3_BUCKET_NAME",
  "BTB_Community",
  "HCAPTCHA_SECRET",
]) {
  if (!env[key]) throw Error("Missing " + key);
}
const store = storage(env);
const api = github(env.BTB_Community);
const db = env.DATABASE_URL ? connect(env.DATABASE_URL) : undefined;
const app = createApp({ env, store, api, db });
await app.listen({ host: "0.0.0.0", port: Number(env.PORT || 3000) });
const sweep = () => cleanup(store, api).catch(() => console.warn("Storage sweep failed"));
sweep();
setInterval(sweep, 86400000).unref();

for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, async () => {
    try {
      await app.close();
    } catch {
      console.error("Final usage save failed");
      process.exitCode = 1;
    }
  });
