"""Which blocks can stand in the block pictures of guide books (docs/spec/guide-book.md): those with a solid icon.

python3 scripts/guide-blocks.py <folder with editor-art> <clone of Mojang/bedrock-samples>
Writes src/guide/blocks.json. "solid" are whole cubes that hide what is behind them, "shaped" are all others.
"""
import io, json, re, subprocess, sys
from PIL import Image, ImageDraw

ART, SAMPLES = sys.argv[1:3]
meta = json.loads(subprocess.run(["git", "-C", SAMPLES, "show", "HEAD:metadata/vanilladata_modules/mojang-items.json"], capture_output=True, check=True).stdout)
items = {row["name"].removeprefix("minecraft:") for row in meta["data_items"]}
index = json.load(open(f"{ART}/index.json"))

# A little inside the outline of a cube, because the corners of some pictures are cut.
inside = Image.new("L", (64, 64))
ImageDraw.Draw(inside).polygon([(32, 5), (57, 17), (57, 46), (32, 58), (7, 46), (7, 17)], fill=1)
cube = [i for i, value in enumerate(inside.get_flattened_data()) if value]

FLAT = re.compile(r"(?<!trap)door$|pane$|bars$|chain$|(?<!sea_)lantern$|torch$|candle|cake$|sapling|banner|(^|_)bed$|flower$|vines|ladder|rail$|cauldron|campfire|(melon|pumpkin)_stem$|crop|coral(_fan)?$|_fan$"
    r"|bush$|grass$|roots$|litter|carrots|beetroot|bell$|hopper|(?<!portal_)frame$|barrier|bamboo$|sugar|fire$|tripwire|flower_pot|pointed_dripstone|spike|hanging|petals|sign$|light_block|allow$|deny$|border_block|chorus_flower|_statue$|lightning_rod$|mushroom$|bucket$|farmland|frosted_ice")
# Drawn as cubes, but lower or narrower in the world, or with holes.
SHAPED = re.compile(r"^(grass_path|dirt_path|farmland|.*chest|.*cactus|.*leaves|.*glass|.*grate|.*ice|honey_block|slime|.*spawner|vault|enchanting_table|end_portal_frame|mangrove_roots|snow_layer|.*slab|.*azalea.*|chorus_.*)$")
# Whole cubes whose picture is see-through at the edges.
WHOLE = re.compile(r"^(snow|packed_ice|blue_ice|(polished_|chiseled_|stripped_|potent_)?(cinnabar|sulfur|poplar)(_bricks|_log|_planks|_wood)?)$")
solid, shaped, flat = [], [], []
for name in index["blocks"]:
    if name not in items or name.startswith("lit_") and name != "lit_pumpkin":
        continue
    source = index["sources"].get("blocks/" + name)
    if source == "official-flat" or FLAT.search(name) and name not in ("mangrove_roots", "muddy_mangrove_roots", "dirt_with_roots"):
        flat.append(name)
        continue
    alpha = list(Image.open(f"{ART}/blocks/{name}.png").convert("RGBA").getchannel("A").get_flattened_data())
    whole = all(alpha[i] >= 250 for i in cube) and not SHAPED.match(name) or WHOLE.match(name)
    (solid if whole else shaped).append(name)
json.dump({"solid": solid, "shaped": shaped}, open("src/guide/blocks.json", "w"), separators=(",", ":"))
print(len(solid), "solid", len(shaped), "shaped", len(flat), "flat:", *flat)
