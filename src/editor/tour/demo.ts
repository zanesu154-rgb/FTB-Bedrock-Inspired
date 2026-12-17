import { loadModule } from "../../ui/loadModule";
import { projectLocale } from "../../i18n/registry";
import { initWorkspace } from "./session";
import { publicUrl } from "../../publicUrl";
import { encodePNG } from "../../export/png";
import { resolveIconBlobs } from "../../skin/uploads";
import { decodeBackup } from "../../store/backup";
import { useEditor } from "../../store/editorStore";

export const demoFrame = typeof window !== "undefined" && window.parent !== window && window.name === "btb-tour-demo";

// This frame owns a fresh store. Never boot the user's database or assign a
// projectId: both session persistence and project autosave require one.
export async function loadDemo(signal: AbortSignal) {
  const response = await fetch(publicUrl("tour/demo-project.json"), { signal });
  if (!response.ok) throw new Error("Demo unavailable");
  const text = await response.text();
  const data = await decodeBackup(text, useEditor.getState().siteLocale);
  const { config, lang, skinId, identity, name, skinOverrides, lockedModes, progressModeLocked } = data;
  const campaign = config.campaigns[0];
  const quest = campaign.quests[0];
  const icons = await resolveIconBlobs(data.blobs, skinOverrides);
  signal.throwIfAborted();
  const iconUrls = Object.fromEntries([...icons].map(([id, blob]) => [id, URL.createObjectURL(blob)]));
  signal.addEventListener("abort", () => Object.values(iconUrls).forEach(url => URL.revokeObjectURL(url)), { once: true });
  useEditor.setState({
    locale: projectLocale(useEditor.getState().siteLocale),
    config, lang, name, identity, skinId, skinOverrides, lockedModes, progressModeLocked,
    iconUrls, uploadedIconIds: new Set(icons.keys()),
    readUploads: async () => new Map(await Promise.all([...icons].map(async ([id, blob]) =>
      [id, new Uint8Array(await blob.arrayBuffer())] as const))),
    campaignId: campaign.id, chapterId: quest.chapterId, pageId: quest.pageId,
    selection: { kind: "quest", id: quest.id }, history: [{ config, lang }], historyIndex: 0,
    edgeWidth: data.edgeWidth ?? 6, bookTarget: data.bookTarget ?? useEditor.getState().bookTarget, ready: true,
  });
  initWorkspace(text, signal,data.blobs);
  window.tourWorkshop = (await loadModule(import("./scripts"))).workshop;
}

// A plain Vite build has no Pages release-art download. Keep the sample's
// time conditions intact with preview-only sun and moon badges in that case.
export function demoClocks(icons: Map<string, Uint8Array>) {
  for (const [id, night] of [["minecraft:clock", false], ["minecraft:clock_32", true]] as const) {
    if (icons.has(id)) continue;
    const pixels = new Uint8Array(64 * 64 * 4);
    for (let i = 0; i < 4096; i++) {
      const x = Math.floor(i % 64 / 4) - 7.5, y = Math.floor(i / 256) - 7.5;
      const r = Math.hypot(x, y);
      if (r > 7.5) continue;
      const lit = r < 4 && (!night || Math.hypot(x - 2, y + 2) > 3.5);
      pixels.set(r > 6 ? [198, 145, 52, 255] : lit ? [255, 244, 166, 255] :
        night ? [33, 43, 80, 255] : [67, 164, 231, 255], i * 4);
    }
    icons.set(id, encodePNG(pixels, 64, 64));
  }
}
