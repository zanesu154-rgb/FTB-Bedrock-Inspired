import type { BookTarget } from "../editor/canvasFit";
import type { EdgeWidth } from "../export/raster";
import type { Selection } from "./editorStore";
import type { SkinOverrides } from "../skin/uploads";
import type { SkinId } from "../skin/frames";
import Dexie, { type EntityTable } from "dexie";
import type { LangPack } from "../schema/lang";
import type { QuestConfig, Shape } from "../schema/quest";
import type { ExportIdentity, ProgressMode } from "./progressMode";

export type QuestNaming = { titleEdited?: boolean; iconEdited?: boolean };

export type AppearancePreset = { name: string; shape: Shape; frameSize: number };

export type ProjectRow = {
  id: string;
  name: string;
  editorSchemaVersion: number;
  config: QuestConfig;
  lang: LangPack;
  skinId: SkinId;
  skinOverrides?: SkinOverrides;
  identity: ExportIdentity | null;
  progressModeLocked: boolean;
  lockedModes: Record<string, ProgressMode>;
  dismissedGuide: boolean;
  automaticQuestIds?: string[];
  questNaming?: Record<string, QuestNaming>;
  frozenQuestIds?: string[];
  grantStarterBook?: boolean;
  animateIconSequences?: boolean;
  edgeWidth?: EdgeWidth;
  bookTarget?: BookTarget;
  appearancePresets?: AppearancePreset[];
  entityVisibility?: Record<string, boolean>;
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
  display: "graph" | "list" | "package";
  selection: string | Selection;
  locale?: import("../i18n/registry").SiteLocale;
  history: { config: QuestConfig; lang: LangPack; transfer?: { from: string; to: string; ids: string[] }; questRename?: { campaignId: string; from: string; to: string } }[];
  historyIndex: number;
};

export type BlobRow = {
  id: string;
  projectId: string;
  logicalId: string;
  blob: Blob;
};

export type ScreenshotComparison = {
  projectId: string;
  screenshot?: Blob;
  width: number;
  height: number;
  scale: 1 | 2 | 3 | 4;
  opacity: number;
  difference: boolean;
  enabled: boolean;
};

/** Machine pages and interface pictures of an imported pack. They stay out of project files and backups, so a restored project asks to import the pack again. */
export type PackUiRow = { id: string; projectId: string; data: Blob };

class TzgqDB extends Dexie {
  projects!: EntityTable<ProjectRow, "id">;
  sessions!: EntityTable<SessionRow, "projectId">;
  blobs!: EntityTable<BlobRow, "id">;
  comparisons!: EntityTable<ScreenshotComparison, "projectId">;
  packUi!: EntityTable<PackUiRow, "id">;

  constructor() {
    super("tzgq");
    this.version(1).stores({
      projects: "id, updatedAt",
      sessions: "projectId",
      blobs: "id, projectId",
    });
    this.version(2).stores({ comparisons: "projectId" });
    this.version(3).stores({ packUi: "id, projectId" });
  }
}

export const db = new TzgqDB();
