import { parse } from "jsonc-parser";

export function resourceJson(text: string): unknown {
  return parse(text.replace(/^\uFEFF/, ""), undefined, { allowTrailingComma: true });
}

export function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function textureValue(value: unknown, variant = 0): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return textureValue(value[variant] ?? value[0]);
  const nested = fields(value).path ?? fields(value).textures;
  return nested === undefined ? undefined : textureValue(nested, variant);
}

export function atlasTexture(atlas: unknown, key: string, variant = 0) {
  return textureValue(fields(fields(atlas).texture_data)[key], variant);
}

export function blockFaces(textures: unknown) {
  const face = fields(textures);
  const get = (...names: string[]) => names.map(name => textureValue(face[name])).find(Boolean);
  const shared = textureValue(textures) ?? get("side", "*");
  const north = get("north", "south", "east", "west") ?? shared;
  return { top: get("up", "top") ?? shared ?? north, left: get("north", "south") ?? shared ?? north,
    right: get("east", "west") ?? shared ?? north };
}

// Bedrock shapes that cannot be represented by three complete square faces.
const partialShape = /(?:^|_)(anvil|stairs|slab|fence|gate|door|trapdoor|pane|carpet|wall|rail|button|pressure_plate|sign|banner|bed|ladder|torch|flower|sapling|crop|candle|coral|vine|leaves|tallgrass|grass|plant|seagrass|frame|chain|lantern|bell|cauldron|hopper|brewing_stand|grindstone|lectern)(?:$|_)/;
const fullBlockException = /(?:^|_)(?:double_slab|grass_block|sea_lantern|jack_o_lantern|chain_command_block)(?:$|_)/;

export function isPartialBlock(name: string) {
  return partialShape.test(name) && !fullBlockException.test(name);
}
