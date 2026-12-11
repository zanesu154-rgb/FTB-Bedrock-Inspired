import { createContext, useContext, type ReactNode } from "react";
import type { Page, Quest } from "../schema/quest";

/**
 * The preview hands the exported node and edge artwork to the editing canvas in separate
 * layers so live edges also draw behind nodes. `quests` and `page` are the objects the preview was built from:
 * a quest or page that is no longer the same object has changed since, so the canvas draws it
 * itself until the next preview arrives.
 */
export type ExportedLayer = { edges: ReactNode; nodes: ReactNode; width: number; height: number; quests: ReadonlyMap<string, Quest>; page?: Page };

export const ExportedLayerContext = createContext<ExportedLayer | undefined>(undefined);

export function useExportedLayer() {
  return useContext(ExportedLayerContext);
}
