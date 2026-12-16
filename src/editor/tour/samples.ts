import JSZip from "jszip";
import { encodePNG } from "../../export/png";
import { mergePackResources, importedNames, readPackImport } from "../mainPack";
import { useEditor } from "../../store/editorStore";

// Original 16×16 geometric motifs. No game assets or external archives.
export function mosaic(seed: number) {
  const pixels = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < 256; i++) {
    const x = i % 16,
      y = i >> 4;
    const ring = Math.abs(2 * x - 15) + Math.abs(2 * y - 15);
    pixels.set(
      ring < 7 ? [255, 236, 144, 255] : ring < 16 ? [40 + seed * 48, 206, 168, 255] : [22, 46 + seed * 18, 78, 255],
      i * 4,
    );
  }
  return encodePNG(pixels, 16, 16);
}

async function sample(index: number) {
  const zip = new JSZip();
  const name = ["Mosaic", "Tide", "Dawn"][index];
  const json = (path: string, data: unknown) => zip.file(path + ".json", JSON.stringify(data));
  for (const [folder, type] of [
    ["BP", "data"],
    ["RP", "resources"],
  ]) {
    const uuid = (n: number) => "53c90ba0-b00d-408f-a423-e08730dd" + index + (folder === "BP" ? "10" : "20") + n;
    json(folder + "/manifest", {
      format_version: 2,
      header: {
        name,
        description: "BTB workshop",
        uuid: uuid(0),
        version: [1, 0, 0],
        min_engine_version: [1, 21, 0],
      },
      modules: [{ type, uuid: uuid(1), version: [1, 0, 0] }],
    });
  }
  for (const kind of ["item", "block"]) {
    const key = name.toLowerCase() + "_" + kind;
    const path = "textures/" + kind + "s/" + key;
    const item = kind === "item";
    json("BP/" + kind + "s/" + key, {
      format_version: "1.21.0",
      ["minecraft:" + kind]: {
        description: { identifier: "workshop:" + key, menu_category: { category: "items" } },
        components: item
          ? { "minecraft:icon": key }
          : { "minecraft:material_instances": { "*": { texture: key, render_method: "opaque" } } },
      },
    });
    json("RP/textures/" + (item ? "item" : "terrain") + "_texture", {
      resource_pack_name: name,
      texture_name: "atlas." + kind + "s",
      texture_data: { [key]: { textures: path } },
    });
    zip.file("RP/" + path + ".png", mosaic(index + Number(item)));
  }
  return new File([await zip.generateAsync({ type: "blob", compression: "DEFLATE" })], name + ".mcaddon");
}

export async function sampleFiles() {
  const files = await Promise.all([0, 1, 2].map(sample));
  if (files.reduce((n, f) => n + f.size, 0) > 200_000) throw Error("Sample pack size");
  return files;
}

export async function readPracticePacks(files: File[], append: boolean, signal: AbortSignal) {
  const state = useEditor.getState();
  if (append ? !state.packFiles.length : files.length !== 1) throw Error("Invalid pack selection");
  const { catalog, usedArchives, catalogs, references } = await readPackImport(await Promise.all(files.map((f) => f.arrayBuffer())));
  signal.throwIfAborted();
  const names = files.filter((_, i) => usedArchives.has(i)).map((f) => f.name);
  if (!names.length || !Object.keys(catalog).length) throw Error("Empty pack");
  const packs = [...(append ? state.packCatalog.packs : []), ...files.flatMap((file, i) => usedArchives.has(i) ? [{
    id: crypto.randomUUID(), name: file.name, kind: (!append && i === 0 ? "main" : "addon") as "main" | "addon",
    importedAt: Date.now(), resources: catalogs.get(i) ?? {}, references: references.get(i), structures: {},
  }] : [])];
  const importedResources = mergePackResources(packs);
  const iconUrls = { ...state.iconUrls };
  for (const resource of Object.values(importedResources)) {
    if (resource.icon) iconUrls[resource.id] = resource.icon.url;
  }
  useEditor.setState({
    importedResources,
    packCatalog: { packs, legacyAddons: [], removedIds: [] },
    itemNames: importedNames(importedResources),
    iconUrls,
    packFiles: [...new Set([...(append ? state.packFiles : []), ...names])],
  });
}
