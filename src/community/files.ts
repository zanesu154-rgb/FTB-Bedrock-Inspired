import { useEditor } from "../store/editorStore";
import { newIdentity } from "../store/progressMode";
import { identityForTarget } from "../export/packIdentity";
import { loadTemplate, fetchAsset } from "../export/loadTemplate";
import { buildPack } from "../export/mcaddon";
import { skinView } from "../skin/vanilla-icons";
import { getReleaseArt, loadPackReleaseIcons } from "../editor/releaseArt";
import type { ImportedResources } from "../editor/mainPack";
import { bountyArtConfig } from "../schema/bounty";
import { withoutRecipes } from "../schema/recipe";
import { requiredMainPacks, usedImportedResources } from "../export/importedIcons";
import { addonLabels } from "../export/chapterRequirements";
import { MiB, type Files, type Meta } from "./api";

export function withoutIcons(resources: ImportedResources): ImportedResources {
  return Object.fromEntries(
    Object.entries(resources).map(([key, { icon: _icon, ...resource }]) => [key, resource]),
  );
}
export async function prepare(
  type: Meta["type"],
  pc: boolean,
  mobile: boolean,
  backup: boolean,
  copy: boolean,
) {
  const s = useEditor.getState();
  // Editing in the game is for the author's own tests and needs a newer game.
  const { ingameEditing: _editing, ...config } = s.config;
  const files: Files = {};
  const importedResources = copy ? s.importedResources : withoutIcons(s.importedResources);
  const used = usedImportedResources(withoutRecipes(bountyArtConfig(s.config)), importedResources, s.uploadedIconIds);
  const addons = addonLabels(requiredMainPacks(used.values()));
  if (type === "template" || backup) {
    const catalog = s.packCatalog;
    const project = JSON.parse(await s.backupProject(
      copy
        ? catalog
        : { ...catalog, packs: catalog.packs.map((p) => ({ ...p, resources: withoutIcons(p.resources) })) },
    ));
    delete project.config?.ingameEditing;
    const text = JSON.stringify(project);
    files.backup = new Blob([text], { type: "application/json" });
    if (files.backup.size > 10 * MiB) throw Error("limits");
  }
  if (type === "work") {
    if (!pc && !mobile) throw Error("invalid");
    const [template, uploads, art] = await Promise.all([
      loadTemplate(undefined, s.skinId === "journal"),
      s.readUploads(),
      loadPackReleaseIcons(s.config, s.uploadedIconIds),
    ]);
    const identity = newIdentity(s.name);
    const primary = pc ? "desktop" : "phone";
    for (const target of ["desktop", "phone"] as const) {
      if (target === "desktop" ? !pc : !mobile) continue;
      const result = await buildPack({
        config,
        lang: s.lang,
        edgeWidth: s.edgeWidth,
        siteLocale: s.siteLocale,
        itemNames: s.itemNames,
        // One full-screen pack suits both devices, so it goes into both files.
        bookTarget: s.bookTarget.kind === "full" ? s.bookTarget : { kind: target },
        identity: identityForTarget(identity, target, primary),
        importedResources,
        removedResourceIds: s.packCatalog.removedIds,
        copyImportedTextures: copy,
        skin: skinView(s.skinId, Object.keys(s.iconUrls)),
        template,
        uploads,
        releaseIcons: art.icons,
        releaseIconSequences: art.iconSequences,
        releaseArt: getReleaseArt(),
        releaseArtFailed: art.unavailable,
        uploadedIconIds: s.uploadedIconIds,
        animateIconSequences: s.animateIconSequences,
        loadFrame: fetchAsset,
        grantStarterBook: s.grantStarterBook,
        soundFiles: new Map(Object.entries(s.soundFiles)),
        backgrounds: new Map(Object.entries(s.backgroundFiles)),
        progressModeLocked: s.progressModeLocked,
        lockedModes: s.lockedModes,
      });
      if (result.bytes.length > 20 * MiB) throw Error("limits");
      files[target === "desktop" ? "mcaddon_pc" : "mcaddon_mobile"] = new Blob([result.bytes], {
        type: "application/octet-stream",
      });
    }
  }
  return { files, addons };
}
export async function capture() {
  const node = document.querySelector<HTMLElement>(".package-viewport:not([hidden])");
  if (!node || !node.clientWidth) throw Error();
  const { toBlob } = await import("html-to-image");
  const file = await toBlob(node, {
    pixelRatio: 1,
    backgroundColor: getComputedStyle(document.body).backgroundColor,
    skipFonts: true,
  });
  if (!file) throw Error();
  return file;
}
