import { z } from "zod";
import wire from "./licenseValues.json";
import { ACCOUNTS } from "../account/api";
import { API, INDEX } from "./config";

// Wire values agreed with the receiver. Only licenseName renders them.
export const licenses = [wire.play, wire.credit, "CC BY 4.0", "CC0"] as const;
const clean = z
  .string()
  .transform((value) => value.replace(/<[^>]*>/g, "").trim())
  .pipe(z.string().min(1));
const limited = (n: number) => clean.refine((value) => Array.from(value).length <= n);
const allowedHosts = new Set([
  "curseforge.com",
  "www.curseforge.com",
  "mcpedl.com",
  "www.mcpedl.com",
  "github.com",
  "modrinth.com",
]);
export function validAddonUrl(value: string) {
  try {
    const u = new URL(value);
    return (
      /^https:\/\//i.test(value) &&
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      allowedHosts.has(u.hostname)
    );
  } catch {
    return false;
  }
}
const addon = z.object({ name: limited(100), url: z.string().refine(validAddonUrl).optional() });
const count = z.number().int().nonnegative();
const coord = z.number().min(0).max(100);
const shape = z.object({
  chapters: count,
  quests: count,
  chapterList: z.array(z.object({ name: z.string(), quests: count })).max(60),
  preview: z
    .object({
      nodes: z.array(z.object({ x: coord, y: coord, kind: z.enum(["start", "normal", "end"]) })).max(40),
      edges: z.array(z.tuple([count, count])),
    })
    .optional(),
});
export const metadata = z
  .object({
    type: z.enum(["work", "template"]),
    title: limited(100),
    description: z
      .string()
      .trim()
      .min(1)
      .refine((v) => Array.from(v).length <= 2000 && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)),
    author: limited(80),
    language: limited(32),
    contact: z.string().max(254).email().optional(),
    license: z.enum(licenses),
    requiredAddons: z.array(addon).max(50),
    hasScripts: z.boolean(),
  })
  .refine((m) => m.type !== "template" || m.license !== licenses[0]);
export type Meta = z.infer<typeof metadata>;
const id = z.string().regex(/^[A-Za-z0-9_-]+$/);
const url = z
  .string()
  .url()
  .refine((s) => /^https?:\/\//i.test(s));
export const item = z.object({
  id,
  type: z.enum(["work", "template"]),
  title: z.string(),
  description: z.string(),
  author: z.string(),
  language: z.string(),
  license: z.string(),
  requiredAddons: z.array(
    z
      .union([z.string(), z.object({ name: z.string(), url: z.string().optional() })])
      .transform((entry): { name: string; url?: string } =>
        typeof entry === "string"
          ? { name: entry }
          : entry.url && validAddonUrl(entry.url)
            ? entry
            : { name: entry.name },
      ),
  ),
  stats: z.object({ downloads: count, uses: count.optional() }).optional(),
  featured: z.boolean().optional(),
  shape: shape.optional(),
  hasScripts: z.boolean(),
  screenshots: z.array(url),
  downloads: z.object({ pc: url.optional(), mobile: url.optional(), backup: url.optional() }),
  approvedAt: z.string(),
});
export type Item = z.infer<typeof item>;
export function reusable(i: Item) {
  return (
    i.type === "template" && !!i.downloads.backup && licenses.slice(1).some((value) => value === i.license)
  );
}
export async function readIndex() {
  const response = await fetch(INDEX, { credentials: "omit" });
  if (!response.ok) throw Error();
  return z.object({ version: z.literal(1), items: z.array(item) }).parse(await response.json()).items;
}
export const MiB = 1024 ** 2;
export type Files = { mcaddon_pc?: Blob; mcaddon_mobile?: Blob; backup?: Blob };
export function multipart(
  meta: Meta,
  files: Files,
  images: Blob[],
  rights: boolean,
  modify: boolean,
  /** null: signed in, no check for robots. */
  token: string | null,
) {
  const data = new FormData();
  if (
    !rights ||
    (token !== null && !token.trim()) ||
    images.length < 1 ||
    images.length > 4 ||
    (meta.type === "template" ? !modify || !files.backup : !files.mcaddon_pc && !files.mcaddon_mobile)
  )
    throw Error("invalid");
  data.set("meta", JSON.stringify(metadata.parse(meta)));
  if (token !== null) data.set("hcaptchaToken", token);
  let total = 0;
  function add(key: string, file: Blob, max: number, ext: string) {
    total += file.size;
    if (!file.size || file.size > max * MiB || total > 30 * MiB) throw Error("limits");
    data.set(key, file, key + "." + ext);
  }
  for (const [key, file] of Object.entries(files))
    if (file) add(key, file, key === "backup" ? 10 : 20, key === "backup" ? "json" : "mcaddon");
  images.forEach((image, n) => {
    if (!/^image\/(png|jpeg)$/.test(image.type)) throw Error("invalid");
    add("screenshot_" + n, image, 2, image.type.split("/")[1]);
  });
  return data;
}
const receipt = z.object({ id, issueNumber: z.number().int() });
const status = z.enum(["pending", "approved", "rejected", "removed"]);
const historySchema = z.array(receipt.extend({ title: z.string(), status }));
export type History = z.infer<typeof historySchema>;
const historyKey = "btb.community.history";
export function historyRows(): History {
  try {
    return historySchema.parse(JSON.parse(localStorage.getItem(historyKey) || "[]"));
  } catch {
    return [];
  }
}
export function saveHistory(rows: History) {
  try {
    localStorage.setItem(historyKey, JSON.stringify(rows));
  } catch {
    return false;
  }
  return true;
}
export async function checkStatus(key: string) {
  const r = await fetch(API + "/api/submissions/" + id.parse(key) + "/status", { cache: "no-store" });
  if (!r.ok) throw Error();
  return z.object({ status }).parse(await r.json()).status;
}
export function upload(data: FormData, onProgress: (n: number) => void, account = false) {
  return new Promise<z.infer<typeof receipt>>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    // The cookie belongs to the accounts address. Both names reach the same service.
    xhr.open("POST", (account ? ACCOUNTS : API) + "/api/submissions");
    xhr.withCredentials = account;
    xhr.responseType = "json";
    xhr.timeout = 180000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((100 * e.loaded) / e.total));
    };
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(Error("network"));
    xhr.onload = () => {
      const result = receipt.safeParse(xhr.response);
      if (xhr.status === 201 && result.success) resolve(result.data);
      else reject(Error(xhr.response?.error || "upload"));
    };
    xhr.send(data);
  });
}
