import { db, type BlobRow, type PackUiRow, type ProjectRow, type ScreenshotComparison, type SessionRow } from "../../store/db";

/** Files travel as bytes: not every browser can hand a stored Blob to another site. */
type File = { type: string; bytes: ArrayBuffer };
export type PackedProject = {
  project: ProjectRow;
  session?: SessionRow;
  blobs: (Pick<BlobRow, "logicalId"> & File)[];
  comparison?: Omit<ScreenshotComparison, "screenshot"> & { screenshot?: File };
  packUi: (Pick<PackUiRow, "id"> & File)[];
};
export type Stored = "added" | "same" | "copied";

const pack = async (blob: Blob): Promise<File> => ({ type: blob.type, bytes: await blob.arrayBuffer() });
const unpack = ({ type, bytes }: File) => new Blob([bytes], { type });
const equal = (a: ArrayBuffer, b: ArrayBuffer) => {
  const left = new Uint8Array(a), right = new Uint8Array(b);
  return left.length === right.length && left.every((byte, i) => byte === right[i]);
};

export async function packProject(id: string): Promise<PackedProject> {
  const project = await db.projects.get(id);
  if (!project) throw Error("missing project");
  const comparison = await db.comparisons.get(id);
  return {
    project, session: await db.sessions.get(id),
    blobs: await Promise.all((await db.blobs.where("projectId").equals(id).toArray())
      .map(async ({ logicalId, blob }) => ({ logicalId, ...await pack(blob) }))),
    comparison: comparison && { ...comparison, screenshot: comparison.screenshot && await pack(comparison.screenshot) },
    packUi: await Promise.all((await db.packUi.where("projectId").equals(id).toArray())
      .map(async ({ id, data }) => ({ id, ...await pack(data) }))),
  };
}

export const packedFiles = ({ blobs, comparison, packUi }: PackedProject) =>
  [...blobs, ...packUi, ...comparison?.screenshot ? [comparison.screenshot] : []].map(file => file.bytes);

function sameProject(a: PackedProject, b: PackedProject) {
  const files = new Map(b.blobs.map(blob => [blob.logicalId, blob.bytes]));
  return JSON.stringify({ ...a.project, updatedAt: 0 }) === JSON.stringify({ ...b.project, updatedAt: 0 })
    && a.blobs.length === b.blobs.length
    && a.blobs.every(({ logicalId, bytes }) => files.has(logicalId) && equal(bytes, files.get(logicalId)!));
}

/** Never touches a project that is already here: a different one with the same ID becomes a copy. */
export async function storeProject(packed: PackedProject, copyName: (name: string) => string): Promise<Stored> {
  const here = await db.projects.get(packed.project.id) && await packProject(packed.project.id);
  if (here && sameProject(here, packed)) return "same";
  const id = here ? crypto.randomUUID() : packed.project.id;
  const files = packed.blobs.map(({ logicalId, ...file }) => ({ id: `${id}:${logicalId}`, projectId: id, logicalId, blob: unpack(file) }));
  await db.transaction("rw", [db.projects, db.sessions, db.blobs, db.comparisons, db.packUi], async () => {
    await db.projects.add({ ...packed.project, id, ...(here ? { name: copyName(packed.project.name) } : {}) });
    if (packed.session) await db.sessions.put({ ...packed.session, projectId: id });
    // Left over from a project deleted long ago.
    await db.blobs.where("projectId").equals(id).delete();
    await db.blobs.bulkAdd(files);
    if (packed.comparison) await db.comparisons.put({ ...packed.comparison, projectId: id, screenshot: packed.comparison.screenshot && unpack(packed.comparison.screenshot) });
    // These rows belong to a pack, so a copy leaves the ones of the first project alone.
    const known = new Set(await db.packUi.toCollection().primaryKeys());
    await db.packUi.bulkAdd(packed.packUi.filter(row => !known.has(row.id)).map(({ id: key, ...file }) => ({ id: key, projectId: id, data: unpack(file) })));
    const saved = await db.blobs.where("projectId").equals(id).toArray();
    const size = (blobs: Blob[]) => blobs.reduce((sum, blob) => sum + blob.size, 0);
    // Throwing undoes the whole project.
    if (saved.length !== files.length || size(saved.map(row => row.blob)) !== size(files.map(row => row.blob))) throw Error("incomplete project");
  });
  return here ? "copied" : "added";
}

const own = /^(?:tzgq|btb)\.(?!move\.|update\.|project\.saved)/;
export function readSettings(): Record<string, string> {
  try {
    return Object.fromEntries(Object.keys(localStorage).filter(key => own.test(key)).map(key => [key, localStorage.getItem(key)!]));
  } catch { return {}; }
}
/** What was already chosen here stays. */
export function storeSettings(settings: Record<string, string>) {
  try {
    for (const [key, value] of Object.entries(settings)) {
      if (own.test(key) && typeof value === "string" && localStorage.getItem(key) === null) localStorage.setItem(key, value);
    }
  } catch { /* The projects matter more. */ }
}

/** A visitor who never changed the sample has nothing to take along. */
export async function ownProjects() {
  const rows = await db.projects.toArray();
  if (rows.length === 1 && rows[0].updatedAt === rows[0].createdAt && !await db.blobs.count()) return [];
  return rows.sort((a, b) => b.updatedAt - a.updatedAt).map(({ id, name, updatedAt }) => ({ id, name, updatedAt }));
}
