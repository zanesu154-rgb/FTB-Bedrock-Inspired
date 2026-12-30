import { skinIds } from "../skin/frames";
import { validateBookPng } from "../export/bookArt";
import { MAIN_PACK_CATALOG, importedNames, readStoredCatalog } from "../editor/mainPack";
import { currentSound, validateSoundFiles } from "./soundFiles";
import { usedBackgroundIds } from "../export/background";
import { message, uiText, withUiLocale } from "../i18n/messages";
import { EDITOR_SCHEMA_VERSION } from "../schema/limits";
import { z } from "zod";
import { QUEST_STATES } from "../export/contract";
import { projectLanguage, migrateProject, type StoredProject } from "../schema/migrate";
import { validate, type ValidateContext } from "../schema/validate";
import { isPng, isUploadIconId, resolveIconBlobs } from "../skin/uploads";
import { skinView } from "../skin/vanilla-icons";
import type { BlobRow, ProjectRow, SessionRow } from "./db";

const mode = z.enum(["solo", "team"]);
const uuid = z.string().uuid();
const part = z.number().int().nonnegative().safe();
const identity = z.object({
  name: z.string(),
  version: z.tuple([part, part, part]),
  bpHeader: uuid,
  bpData: uuid,
  bpScript: uuid,
  rpHeader: uuid,
  rpModule: uuid,
  // Written since a project remembers its last export.
  rpTarget: z.enum(["full", "desktop", "phone", "custom"]).optional(),
  contentHash: z.string().optional(),
}).strict().refine((value) => new Set([value.bpHeader, value.bpData, value.bpScript, value.rpHeader, value.rpModule]).size === 5, () => ({ message: uiText("error.backup.117") }));

const selection = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("quest"), id: z.string() }).strict(),
  z.object({ kind: z.literal("edge"), index: part }).strict(),
  z.object({ kind: z.literal("quests"), ids: z.array(z.string()).min(2) }).strict(),
  z.object({ kind: z.literal("campaign") }).strict(),
  z.object({ kind: z.literal("chapter") }).strict(),
  z.object({ kind: z.literal("page") }).strict(),
]);

const view = z.object({
  campaignId: z.string(),
  chapterId: z.string(),
  pageId: z.string(),
  zoom: z.number().finite().positive(),
  panX: z.number().finite(),
  panY: z.number().finite(),
  preview: z.enum(["derived", ...QUEST_STATES]),
  display: z.enum(["graph", "list", "package"]),
  selection: selection.nullable(),
  locale: projectLanguage.optional(),
}).strict();

const documentFields = {
  editorSchemaVersion: z.number().int(),
  config: z.unknown(),
  lang: z.unknown(),
};

const legacy = z.object(documentFields).strict();
const current = legacy.extend({
  backupVersion: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  name: z.string(),
  exportIdentity: identity.nullable(),
  progressModeLocked: z.boolean(),
  lockedModes: z.record(mode),
  bookTarget: z.union([z.object({ kind: z.enum(["full", "desktop", "phone"]) }),
    z.object({ kind: z.literal("custom"), width: z.number().int().min(80).max(1024), height: z.number().int().min(80).max(1024) })]).optional(),
  edgeWidth: z.union([z.literal(4), z.literal(6), z.literal(8)]).optional(),
  entityVisibility: z.record(z.boolean()).optional(),
  skinId: z.enum(skinIds),
  skinOverrides: z.record(z.string().min(1)).refine((entries) => Object.keys(entries).every(isUploadIconId), () => ({ message: uiText("error.backup.118") })),
  view,
  blobs: z.array(z.object({
    logicalId: z.string().min(1),
    type: z.string(),
    base64: z.string(),
  }).strict()),
}).strict();

type ProjectBackupFields = Pick<ProjectRow, "name" | "identity" | "progressModeLocked" | "lockedModes" | "skinId" | "skinOverrides" | "edgeWidth" | "bookTarget" | "entityVisibility">;
type BackupView = Omit<SessionRow, "projectId" | "history" | "historyIndex" | "selection"> & {
  selection: z.infer<typeof selection> | null;
};
type BackupBlob = Pick<BlobRow, "logicalId" | "blob">;

export async function encodeBackup(
  project: StoredProject & ProjectBackupFields,
  view: BackupView,
  blobs: BackupBlob[],
): Promise<string> {
  const used = new Set(usedBackgroundIds(project.config));
  const included = blobs.filter(b => currentSound(project.config, b.logicalId)
    && (!b.logicalId.startsWith("bg:") || used.has(b.logicalId.slice(3))));
  await validateSoundFiles(project.config, included);
  return JSON.stringify({
    backupVersion: EDITOR_SCHEMA_VERSION,
    editorSchemaVersion: EDITOR_SCHEMA_VERSION,
    name: project.name,
    config: project.config,
    lang: project.lang,
    exportIdentity: project.identity,
    progressModeLocked: project.progressModeLocked,
    lockedModes: project.lockedModes,
    skinId: project.skinId,
    edgeWidth: project.edgeWidth,
    bookTarget: project.bookTarget,
    entityVisibility: project.entityVisibility && Object.keys(project.entityVisibility).length ? project.entityVisibility : undefined,
    skinOverrides: project.skinOverrides ?? {},
    view,
    blobs: await Promise.all(included.map(async ({ logicalId, blob }) => ({
      logicalId, type: blob.type, base64: encodeBytes(new Uint8Array(await blob.arrayBuffer())),
    }))),
  }, null, 2);
}

export async function decodeBackup(text: string, siteLocale?: ValidateContext["siteLocale"], language: import("../i18n/registry").SiteLocale = "zh_CN") {
  const { document, full } = withUiLocale(siteLocale, () => {
    let raw: unknown;
    try { raw = JSON.parse(text); } catch { throw Error(uiText("error.backup.invalidJson")); }
    const document = migrateProject(raw);
    const full = raw && typeof raw === "object" && "backupVersion" in raw ? current.parse(raw) : null;
    if (!full) legacy.parse(raw);
    else if (full.backupVersion !== full.editorSchemaVersion) throw Error(uiText("error.backup.invalidJson"));
    return { document, full };
  });

  const blobs = full?.blobs.map(({ logicalId, type, base64 }) => ({
    logicalId,
    blob: new Blob([decodeBytes(base64, siteLocale)], { type }),
  })) ?? [];
  const blobIds = new Set(blobs.map(({ logicalId }) => logicalId));
  if (blobIds.size !== blobs.length) throw new Error(uiText("error.backup.119", {}, siteLocale));
  await validateSoundFiles(document.config, blobs, siteLocale);
  const skinId: ProjectRow["skinId"] = !full || full.skinId === "prototype" ? "adrift" : full.skinId;
  const skinOverrides = full?.skinOverrides ?? {};
  const icons = await resolveIconBlobs(blobs, skinOverrides);
  const book = document.config.bookItem;
  if (book) {
    const checkUpload = async (id: string, kind: "book" | "pack") => {
      const file = icons.get(id);
      if (!file) throw Error(message(siteLocale, "ui.bookItem.missingTexture", { id }));
      const bytes = new Uint8Array(await file.arrayBuffer());
      withUiLocale(siteLocale, () => validateBookPng(bytes, kind));
    };
    if (book.icon && icons.has(book.icon)) await checkUpload(book.icon, "book");
    if (book.packIcon?.kind === "upload") await checkUpload(book.packIcon.asset, "pack");
  }
  for (const [id, source] of Object.entries(skinOverrides)) {
    if (!icons.has(id)) throw new Error(message(siteLocale, "validation.skin", { id, source }));
  }

  const progressModeLocked = full?.progressModeLocked ?? false;
  const lockedModes = full?.lockedModes ?? {};
  const backgrounds = new Map<string, Uint8Array>();
  for (const { logicalId, blob } of blobs) {
    if (!logicalId.startsWith("bg:")) continue;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (isPng(bytes)) backgrounds.set(logicalId.slice("bg:".length), bytes);
  }
  const catalog = await readStoredCatalog(blobs.find(row => row.logicalId === MAIN_PACK_CATALOG)?.blob);
  // An unfinished guide can be backed up like any other. Its problems only stop the export.
  const errors = document.config.guide ? [] : validate(document.config, {
    missingIconSeverity: "warning",
    itemNames: importedNames(catalog.resources), importedResources: catalog.resources,
    siteLocale,
    lang: document.lang, skin: skinView(skinId, icons.keys()), progressModeLocked, lockedModes, backgrounds,
  }).filter((issue) => issue.severity === "error");
  if (errors.length) throw new Error(errors.map((issue) => issue.message).join("\n"));

  return {
    ...document,
    name: full?.name ?? uiText("error.backup.120", {}, language),
    identity: full?.exportIdentity ?? null,
    progressModeLocked,
    lockedModes,
    skinId,
    edgeWidth: full?.edgeWidth,
    bookTarget: full?.bookTarget,
    entityVisibility: full?.entityVisibility,
    skinOverrides,
    view: full?.view,
    blobs,
  };
}

function encodeBytes(bytes: Uint8Array): string {
  const chunks: string[] = [];
  // Keep all chunks except the last a multiple of three for base64 concatenation.
  const chunkSize = 3 * 8192;
  for (let start = 0; start < bytes.length; start += chunkSize) {
    chunks.push(btoa(String.fromCharCode(...bytes.subarray(start, start + chunkSize))));
  }
  return chunks.join("");
}

function decodeBytes(base64: string, locale?: ValidateContext["siteLocale"]): Uint8Array<ArrayBuffer> {
  let binary: string;
  try { binary = atob(base64); } catch { throw Error(uiText("error.backup.121", {}, locale)); }
  if (btoa(binary) !== base64) throw Error(uiText("error.backup.121", {}, locale));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
