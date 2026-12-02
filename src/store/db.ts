import Dexie, { type EntityTable } from "dexie";
import type { LangPack } from "../schema/lang";
import type { QuestConfig } from "../schema/quest";
import type { ExportIdentity, ProgressMode } from "./progressMode";

export type ProjectRow = {
  id: string;
  name: string;
  editorSchemaVersion: number;
  config: QuestConfig;
  lang: LangPack;
  skinId: "prototype" | "adrift";
  identity: ExportIdentity | null;
  progressModeLocked: boolean;
  lockedModes: Record<string, ProgressMode>;
  dismissedGuide: boolean;
  createdAt: number;
  updatedAt: number;
};

export type SessionRow = {
  projectId: string;
  campaignId: string;
  chapterId: string;
  pageId: string;
  zoom: number;
  panX: number;
  panY: number;
  preview: string;
  display: "graph" | "list";
  selection: string | null;
  history: { config: QuestConfig; lang: LangPack }[];
  historyIndex: number;
};

export type BlobRow = {
  id: string;
  projectId: string;
  logicalId: string;
  blob: Blob;
};

class TzgqDB extends Dexie {
  projects!: EntityTable<ProjectRow, "id">;
  sessions!: EntityTable<SessionRow, "projectId">;
  blobs!: EntityTable<BlobRow, "id">;

  constructor() {
    super("tzgq");
    this.version(1).stores({
      projects: "id, updatedAt",
      sessions: "projectId",
      blobs: "id, projectId",
    });
  }
}

export const db = new TzgqDB();
