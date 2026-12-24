import { useEffect, useMemo, useState } from "react";
import { db } from "../store/db";
import { useEditor } from "../store/editorStore";
import type { PackUi } from "./stationSource";

export type LoadedUi = { id: string; name: string; ui: PackUi };

/** Machine pages and pictures of the imported packs, read when a window needs them. */
export function usePackUi() {
  const packs = useEditor(state => state.packCatalog.packs);
  const [loaded, setLoaded] = useState<LoadedUi[]>();
  useEffect(() => {
    let active = true;
    void (async () => {
      const result: LoadedUi[] = [];
      for (const { id, name } of packs) {
        try {
          const row = await db.packUi.get(id);
          if (row) result.push({ id, name, ui: JSON.parse(await row.data.text()) as PackUi });
        } catch { /* Same as a pack without pages: importing it again repairs it. */ }
      }
      if (active) setLoaded(result);
    })();
    return () => { active = false; };
  }, [packs]);
  /** Imported before pages were read, or restored from a backup. */
  const missing = useMemo(() => loaded ? packs.filter(pack => pack.ui !== false && !loaded.some(entry => entry.id === pack.id)).map(pack => pack.name) : [], [packs, loaded]);
  return { loaded, missing, none: !packs.length };
}

export const pngUrl = (data: string) => "data:image/png;base64," + data;
