import { useEffect, useState } from "react";
import { publicUrl } from "../publicUrl";
import { journalAssets, journalRoot } from "../skin/journalAssets";

const canvasSprites = [
  "canvas", "line_px",
  "line_corner_bl", "line_corner_br", "line_corner_tl", "line_corner_tr",
  "line_t_up", "line_t_down", "line_t_left", "line_t_right", "line_cross",
  "arrow_d", "arrow_u", "badge_lock",
  "button_default", "button_hover", "button_pressed",
  "close_default", "close_hover", "close_pressed", "dots",
].map(name => journalRoot + "journal_" + name + ".png");
import type { SkinId } from "../skin/frames";

// Preview and editor can use different caches. Check individual sprites only
// for this skin and reject HTML fallback pages returned by static hosts.
export function useMissingJournalAssets(skin: SkinId) {
  const [missing, setMissing] = useState<string[]>();
  useEffect(() => {
    if (skin !== "journal") return;
    const controller = new AbortController();
    void Promise.all([...journalAssets, ...canvasSprites].map(async file => {
      try {
        const response = await fetch(publicUrl("template/" + file), { signal: controller.signal, cache: "force-cache" });
        if (response.ok) {
          if (file.endsWith(".json")) {
            if ((await response.json())?.nineslice_size) return;
          } else {
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return;
          }
        }
      } catch { /* An unavailable file is reported alongside missing ones. */ }
      return file.slice(journalRoot.length);
    })).then(files => {
      if (!controller.signal.aborted) setMissing(files.filter((file): file is string => !!file));
    });
    return () => controller.abort();
  }, [skin]);
  return skin === "journal" ? missing : undefined;
}
