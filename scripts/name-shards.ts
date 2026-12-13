import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { OfficialCatalog } from "../src/editor/officialCatalog";
import { indexNames } from "../src/i18n/names";
import { registered } from "../src/i18n/registry";
import { parseLang } from "../src/schema/lang";

export const revision = "8f675ac1018d3c170a8cc1027421275c7867ad2b";
export const languagePaths = registered.filter(row => row.source === "official").map(row => "texts/" + row.id + ".lang");

// Only explicitly cleared inputs are allowed. Never scan community files from the checkout.
type Permission = { path: string; origin: string; sha256: string; license: string };
const cleared: Record<string, Permission> = {};

export async function writeNames(root: string, output: string, catalog: OfficialCatalog, origin: string) {
  const directory = join(output, "names");
  await mkdir(directory, { recursive: true });
  const manifest: Record<string, object> = {};
  for (const row of registered) {
    const source = row.source === "official" ? "official" : "community";
    const permission = cleared[row.id];
    if (source === "community" && !permission) {
      manifest[row.id] = { source, status: "awaiting-permission" };
      continue;
    }
    const file = "texts/" + row.id + ".lang";
    const bytes = await readFile(source === "official" ? join(root, file) : permission.path);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (source === "community" && (permission.sha256 !== sha256 || !permission.license)) throw Error("Unverified source " + row.id);
    const metadata = { locale: row.id, origin: source === "official" ? origin + "/" + file : permission.origin, sha256, source } as const;
    const shard = indexNames(catalog, parseLang(bytes.toString("utf8")), metadata);
    manifest[row.id] = { ...metadata, missing: shard.missing.length };
    await writeFile(join(directory, row.id + ".json"), JSON.stringify(shard));
  }
  await writeFile(join(directory, "manifest.json"), JSON.stringify(manifest, null, 2));
}
