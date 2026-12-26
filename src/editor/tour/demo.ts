import { pageArt, streamTourArt } from "./art";
import { loadModule } from "../../ui/loadModule";
import { projectLocale } from "../../i18n/registry";
import { initWorkspace } from "./session";
import { publicUrl } from "../../publicUrl";
import { encodePNG } from "../../export/png";
import type { decodeBackup } from "../../store/backup";
import { useEditor } from "../../store/editorStore";

const frameName = typeof window !== "undefined" && window.parent !== window ? window.name : "";
/** The phone tour runs on a smaller sample and with touch gestures (docs/spec/phone-tour.md). */
export const phoneDemo = frameName === "btb-tour-phone";
export const demoFrame = phoneDemo || frameName === "btb-tour-demo";

// This frame owns a fresh store. Never boot the user's database or assign a
// projectId: both session persistence and project autosave require one.
export async function loadDemo(signal: AbortSignal) {
  // Live-only chapters never generate a pack. Expose an explicit zero across replays.
  document.body.dataset.generations = "0";
  const [response, scripts] = await Promise.all([fetch(publicUrl(phoneDemo ? "tour/demo-phone.json" : "tour/demo-project.json"), { signal }), loadModule(import("./scripts")), streamTourArt(signal, phoneDemo ? "tour/art-phone.ndjson" : "tour/art.ndjson")]);
  if (!response.ok) throw new Error("Demo unavailable");
  const text = await response.text();
  // bundle-tour-art validates the sample and its attachments at build time.
  type Sample = Omit<Awaited<ReturnType<typeof decodeBackup>>, "blobs" | "identity"> & {
    blobs: { logicalId: string; type: string; base64: string }[];
    exportIdentity: ReturnType<typeof useEditor.getState>["identity"];
  };
  const data: Sample = JSON.parse(text);
  const { config, lang, skinId, exportIdentity: identity, name, skinOverrides, lockedModes, progressModeLocked } = data;
  const campaign = config.campaigns[0];
  const quest = campaign.quests[0];
  await pageArt(JSON.stringify([campaign.id, quest.chapterId, quest.pageId]));
  signal.throwIfAborted();
  const iconUrls = Object.fromEntries(data.blobs.map(({ logicalId, base64 }) => [logicalId, "data:image/png;base64," + base64]));
  const bytes = (base64: string) => Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  useEditor.setState({
    locale: projectLocale(useEditor.getState().siteLocale),
    config, lang, name, identity, skinId, skinOverrides, lockedModes, progressModeLocked,
    iconUrls, uploadedIconIds: new Set(Object.keys(iconUrls)),
    readUploads: async () => new Map(data.blobs.map(({ logicalId, base64 }) => [logicalId, bytes(base64)])),
    campaignId: campaign.id, chapterId: quest.chapterId, pageId: quest.pageId,
    selection: phoneDemo ? null : { kind: "quest", id: quest.id }, history: [{ config, lang }], historyIndex: 0,
    edgeWidth: data.edgeWidth ?? 6, bookTarget: data.bookTarget ?? useEditor.getState().bookTarget, ready: true,
  });
  initWorkspace(text, signal, () => data.blobs.map(({ logicalId, type, base64 }) =>
    ({ logicalId, blob: new Blob([bytes(base64)], { type }) })));
  window.tourWorkshop = scripts.workshop;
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
