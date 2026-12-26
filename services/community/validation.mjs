import { normalizeAddons } from "./action/shared.mjs";
import { parseDocument, DomUtils } from "htmlparser2";
import yauzl from "yauzl";
import { decodeBackup } from "../../src/store/backup.ts";

const MiB = 1024 ** 2;
export const totalLimit = 30 * MiB;
export function fail(code, status = 400) {
  throw Object.assign(new Error(code), { publicCode: code, status });
}

function plain(value, limit) {
  if (typeof value !== "string") fail("invalid_meta");
  const text = DomUtils.textContent(parseDocument(value))
    .replace(/[\x00-\x1f\x7f]/g, " ")
    .trim();
  if (!text || [...text].length > limit) fail("invalid_meta");
  return text;
}

function metadata(raw) {
  let m;
  try {
    m = JSON.parse(raw);
  } catch {
    fail("invalid_meta");
  }
  if (
    !["work", "template"].includes(m?.type) ||
    !["仅供下载游玩", "可作为模板修改（须署名）", "CC BY 4.0", "CC0"].includes(m.license) ||
    !Array.isArray(m.requiredAddons) ||
    m.requiredAddons.length > 50 ||
    typeof m.hasScripts !== "boolean"
  )
    fail("invalid_meta");
  if (
    m.contact != null &&
    m.contact !== "" &&
    (typeof m.contact !== "string" ||
      !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(m.contact) ||
      m.contact.length > 254)
  )
    fail("invalid_meta");
  if (
    typeof m.description !== "string" ||
    !m.description.trim() ||
    [...m.description].length > 2000 ||
    /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(m.description)
  )
    fail("invalid_meta");
  let requiredAddons;
  try {
    requiredAddons = normalizeAddons(m.requiredAddons).map((a) => ({ ...a, name: plain(a.name, 100) }));
  } catch {
    fail("invalid_meta");
  }
  return {
    contact: m.contact,
    type: m.type,
    title: plain(m.title, 100),
    description: m.description,
    author: plain(m.author, 80),
    language: plain(m.language, 32),
    license: m.license,
    requiredAddons,
    hasScripts: m.hasScripts,
  };
}

// Walk the central directory lazily. Never inflate or execute uploaded pack contents.
function hasManifest(bytes) {
  return new Promise((resolve) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true }, (error, zip) => {
      if (error) return resolve(false);
      let found = false;
      zip.on("error", () => resolve(false));
      zip.on("end", () => resolve(found));
      zip.on("entry", (entry) => {
        if (/(^|\/)manifest\.json$/.test(entry.fileName) && entry.uncompressedSize > 0) found = true;
        zip.readEntry();
      });
      if (zip.entryCount > 50000) return resolve(false);
      zip.readEntry();
    });
  });
}

async function validate(name, bytes) {
  if (name.endsWith(".mcaddon")) {
    if (bytes.toString("hex", 0, 4) !== "504b0304" || !(await hasManifest(bytes))) fail("invalid_addon");
  } else if (name.endsWith(".json")) {
    try {
      await decodeBackup(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      fail("invalid_backup");
    }
  } else {
    const magic = name.endsWith(".png") ? "89504e470d0a1a0a" : "ffd8ff";
    if (!bytes.toString("hex", 0, 8).startsWith(magic)) fail("invalid_image");
  }
}

/** With an account the check for robots is not needed, and the credit is always the display name. */
export async function readSubmission(request, verify, account) {
  if (!request.isMultipart()) fail("invalid_form");
  const fields = new Map(),
    files = new Map();
  let total = 0;
  const parts = request.parts();
  while (true) {
    let next;
    try {
      next = await parts.next();
    } catch (error) {
      if (error.statusCode === 413) fail("too_large", 413);
      fail("invalid_form");
    }
    if (next.done) break;
    const part = next.value;
    const key = part.fieldname;
    if (fields.has(key)) fail("invalid_form");
    if (part.type === "field") {
      if (!["meta", "hcaptchaToken"].includes(key) || part.valueTruncated || typeof part.value !== "string")
        fail("invalid_form");
      fields.set(key, part.value);
      continue;
    }
    const addon = /^mcaddon_(pc|mobile)$/.test(key);
    const backup = key === "backup";
    if (!addon && !backup && !/^screenshot_[0-3]$/.test(key)) fail("invalid_form");
    const ext = part.filename.match(/\.[a-z0-9]+$/i)?.[0].toLowerCase();
    if (!(addon ? [".mcaddon"] : backup ? [".json"] : [".jpg", ".jpeg", ".png"]).includes(ext))
      fail("invalid_extension");
    const chunks = [];
    let size = 0;
    for await (const chunk of part.file) {
      total += chunk.length;
      size += chunk.length;
      if (size > (addon ? 20 : backup ? 10 : 2) * MiB || total > totalLimit) fail("too_large", 413);
      chunks.push(chunk);
    }
    if (part.file.truncated) fail("too_large", 413);
    fields.set(key, true);
    files.set(key + ext, Buffer.concat(chunks));
  }
  const { contact, ...meta } = metadata(fields.get("meta"));
  if (
    ![...files.keys()].some((k) => k.startsWith("screenshot_")) ||
    (meta.type === "work"
      ? !fields.has("mcaddon_pc") && !fields.has("mcaddon_mobile")
      : !fields.has("backup") || meta.license === "仅供下载游玩")
  )
    fail("invalid_submission");
  const token = fields.get("hcaptchaToken");
  if (account) meta.author = account.name;
  else if (!token || !(await verify(token))) fail("captcha_failed", 403);
  for (const [name, bytes] of files) await validate(name, bytes);
  return { meta, contact, files };
}
