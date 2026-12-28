// Lists the vanilla block pictures that can be tiled over a quest canvas (docs/spec/block-backdrop.md §4).
// Usage: npx tsx scripts/backdrop-blocks.ts <bedrock-samples checkout at the locked revision>
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import catalog from "../src/editor/officialCatalog.generated.json";
import { decodeTexture } from "../src/editor/textureAsset";
import { fields, isPartialBlock, resourceJson, textureValue } from "../src/editor/textureAtlas";
import { revision } from "./name-shards";

const checkout = process.argv[2];
if (!checkout) throw Error("Pass a bedrock-samples checkout");
const head = execFileSync("git", ["-C", checkout, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (head !== revision) throw Error(`Expected revision ${revision}, got ${head}`);
const show = (file: string) => resourceJson(execFileSync("git", ["-C", checkout, "show", `HEAD:resource_pack/${file}`], { encoding: "utf8", maxBuffer: 1 << 26 }));
const blocks = fields(show("blocks.json")), atlas = fields(fields(show("textures/terrain_texture.json")).texture_data);

// A pack asks for 1.26.0, and a picture that came later shows as missing there.
const OLDEST = "v1.26.0.2";
const old = new Set(execFileSync("git", ["-C", checkout, "ls-tree", "-r", "--name-only", OLDEST, "resource_pack/textures/blocks"], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\n"));

// Opaque squares of blocks that are no full cube, and blocks a player cannot place. Reviewed by eye.
const skipped = new Set(readFileSync(new URL("backdrop-skipped.txt", import.meta.url), "utf8").split(/\s+/).filter(Boolean));

type Entry = { texture: string; block: string; face?: "top" | "bottom" | "side" | "front" };
const later: string[] = [];
const found = new Map<string, Entry>();
// The picture's own name is the better guide: a barrel lies on its side.
const faceName = (texture: string, face: string): Entry["face"] => /_(top|bottom|side|front)(?:_|\d|$)/.exec(texture)?.[1] as Entry["face"] ?? (face === "up" ? "top" : face === "down" ? "bottom" : face === "south" ? "front" : "side");
// Of the blocks with the same picture, the plainest one names it: stone, not infested stone.
const known = (id: string) => Object.hasOwn(catalog.items, "minecraft:" + id);
const odd = (id: string) => /infested|double|^lit_|^waxed_|_hyphae|_wood$|wall|dirt_with|cartography|bookshelf|fletching|smithing|loom|composter|crafting|nylium/.test(id) ? 1 : 0;
const partial = (id: string) => isPartialBlock(id) || /_(shelf|head|skull)$/.test(id);
const ids = Object.entries(blocks).sort(([a], [b]) => odd(a) - odd(b));
for (const [name, value] of ids) {
  const id = name.replace(/^minecraft:/, "");
  const textures = fields(value).textures;
  if (!textures || !known(id) || partial(id) || skipped.has(id)) continue;
  const faces = typeof textures === "string" ? { all: textures } : fields(textures);
  const paths = new Map<string, string>();
  for (const [face, key] of Object.entries(faces)) {
    const source = fields(atlas[String(key)]).textures;
    const first = Array.isArray(source) ? source[0] : source;
    // Pictures the game colours itself are grey in the file.
    if (fields(first).tint_color || fields(first).overlay_color) continue;
    const path = textureValue(source);
    if (path?.startsWith("textures/blocks/") && !paths.has(path)) paths.set(path, face);
  }
  for (const [path, face] of paths) {
    const texture = path.slice("textures/blocks/".length);
    if (found.has(texture) || skipped.has(texture)) continue;
    if (!old.has(`resource_pack/${path}.png`)) { later.push(texture); continue; }
    let image;
    try { image = decodeTexture(readFileSync(join(checkout, "resource_pack", path + ".png"))); } catch { continue; }
    if (image.width !== image.height || ![16, 32].includes(image.width)) continue;
    if (image.rgba.some((channel, index) => index % 4 === 3 && channel < 255)) continue;
    found.set(texture, { texture, block: id, ...(paths.size > 1 ? { face: faceName(texture, face) } : {}) , ...(image.width === 32 ? { size: 32 } : {}) });
  }
}
const entries = [...found.values()].sort((a, b) => a.block.localeCompare(b.block) || a.texture.localeCompare(b.texture));
writeFileSync(new URL("../src/skin/backdropBlocks.generated.json", import.meta.url),
  `{\n${entries.map(({ texture, ...entry }) => `  ${JSON.stringify(texture)}: ${JSON.stringify(entry)}`).join(",\n")}\n}\n`);
console.log(`Wrote ${entries.length} block pictures; left out as newer than ${OLDEST}: ${[...new Set(later)].join(", ")}`);
