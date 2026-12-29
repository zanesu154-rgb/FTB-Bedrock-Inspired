"""Item ID -> flat texture of the game, for quests changed in the game (docs/spec/ingame-editor.md).

python3 scripts/vanilla-textures.py <clone of Mojang/bedrock-samples>
Only names and paths are written; the textures stay in the game.
"""
import json, re, subprocess, sys

repo = sys.argv[1]
git = lambda *args: subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True, check=True).stdout
load = lambda path: json.loads(re.sub(r"^\s*//.*$", "", git("show", "HEAD:" + path), flags=re.M))
files = {re.sub(r"^resource_pack/|\.(png|tga)$", "", path) for path in git("ls-tree", "-r", "--name-only", "HEAD", "resource_pack/textures/").split("\n")
         if path.endswith((".png", ".tga"))}
items = load("resource_pack/textures/item_texture.json")["texture_data"]
terrain = load("resource_pack/textures/terrain_texture.json")["texture_data"]
blocks = load("resource_pack/blocks.json")
# A moving texture holds all its frames below each other.
moving = {entry["flipbook_texture"] for entry in load("resource_pack/textures/flipbook_textures.json")}

COLORS = {"light_gray": "silver"}
OLD = {
    "banner": "blocks/planks_oak", "baked_potato": "items/potato_baked", "beef": "items/beef_raw", "beetroot_seeds": "items/seeds_beetroot", "bone_meal": "items/dye_powder_white",
    "book": "items/book_normal", "bow": "items/bow_standby", "chest_minecart": "items/minecart_chest", "chicken": "items/chicken_raw", "clock": "items/clock_item",
    "cocoa_beans": "items/dye_powder_brown", "cod": "items/fish_raw", "command_block_minecart": "items/minecart_command_block", "compass": "items/compass_item",
    "cooked_beef": "items/beef_cooked", "cooked_chicken": "items/chicken_cooked", "cooked_cod": "items/fish_cooked", "cooked_mutton": "items/mutton_cooked",
    "cooked_porkchop": "items/porkchop_cooked", "cooked_rabbit": "items/rabbit_cooked", "crossbow": "items/crossbow_standby", "empty_map": "items/map_empty",
    "enchanted_book": "items/book_enchanted", "enchanted_golden_apple": "items/apple_golden", "fermented_spider_eye": "items/spider_eye_fermented", "filled_map": "items/map_filled",
    "fire_charge": "items/fireball", "firework_rocket": "items/fireworks", "firework_star": "items/fireworks_charge", "glass_bottle": "items/potion_bottle_empty",
    "glistering_melon_slice": "items/melon_speckled", "glow_ink_sac": "items/dye_powder_glow", "golden_apple": "items/apple_golden", "golden_carrot": "items/carrot_golden",
    "golden_horse_armor": "items/gold_horse_armor", "grass_block": "blocks/grass_side_carried", "hopper_minecart": "items/minecart_hopper", "ink_sac": "items/dye_powder_black",
    "iron_chain": "items/chain", "lapis_lazuli": "items/dye_powder_blue", "lingering_potion": "items/potion_bottle_lingering", "lodestone_compass": "items/lodestonecompass_item",
    "melon_seeds": "items/seeds_melon", "melon_slice": "items/melon", "minecart": "items/minecart_normal", "mutton": "items/mutton_raw", "poisonous_potato": "items/potato_poisonous",
    "popped_chorus_fruit": "items/chorus_fruit_popped", "porkchop": "items/porkchop_raw", "potion": "items/potion_bottle_drinkable", "pumpkin_seeds": "items/seeds_pumpkin",
    "redstone": "items/redstone_dust", "slime_ball": "items/slimeball", "splash_potion": "items/potion_bottle_splash", "sugar_cane": "items/reeds", "tnt_minecart": "items/minecart_tnt",
    "totem_of_undying": "items/totem", "tropical_fish": "items/fish_clownfish_raw", "turtle_scute": "items/turtle_shell_piece", "wheat_seeds": "items/seeds_wheat",
    "writable_book": "items/book_writable", "golden_nautilus_armor": "items/nautilus_armor/gold_nautilus_armor", "golden_spear": "items/spear/gold_spear", "wooden_spear": "items/spear/wood_spear", "tropical_fish_bucket": "items/bucket_tropical",
    "zombie_pigman_spawn_egg": "items/spawn_eggs/spawn_egg_zombified_piglin", "tropical_fish_spawn_egg": "items/spawn_eggs/spawn_egg_tropicalfish", "oak_sign": "items/sign", "dark_oak_sign": "items/sign_darkoak",
}


def path_of(entry):
    value = entry["textures"]
    if isinstance(value, list):
        value = value[0]
    if isinstance(value, dict):
        value = value.get("path") or value.get("variations", [{}])[0].get("path")
    return value


def texture(name):
    if name in OLD:
        return "textures/" + OLD[name]
    egg = re.fullmatch(r"(.+)_spawn_egg", name)
    if egg:
        return f"textures/items/spawn_eggs/spawn_egg_{egg[1]}"
    for pattern, form in [
        (r"golden_(\w+)", "items/gold_{}"), (r"wooden_(\w+)", "items/wood_{}"), (r"(\w+)_boat", "items/boat_{}"), (r"(\w+)_sign", "items/sign_{}"),
        (r"(\w+)_dye", "items/dye_powder_{}"), (r"music_disc_(\w+)", "items/record_{}"), (r"(\w+)_bucket", "items/bucket_{}"), (r"(\w+)_bundle", "items/bundle_{}"),
        (r"(\w+)_harness", "items/harness/harness_{}"),
    ]:
        match = re.fullmatch(pattern, name)
        for word in [match[1], COLORS.get(match[1], match[1]), match[1].replace("dark_oak", "darkoak")] if match else []:
            if "textures/" + form.format(word) in files:
                return "textures/" + form.format(word)
    if f"textures/items/{name}" in files:
        return f"textures/items/{name}"
    if name in items:
        return path_of(items[name])
    face = blocks.get(name, {}).get("carried_textures") or blocks.get(name, {}).get("textures")
    if isinstance(face, dict):
        face = face.get("south") or face.get("side") or face.get("up")
    if face in terrain:
        return path_of(terrain[face])
    return f"textures/blocks/{name}"


table, missing = {}, []
for entry in load("metadata/vanilladata_modules/mojang-items.json")["data_items"]:
    name = entry["name"].split(":")[1]
    path = re.sub(r"\.(png|tga)$", "", texture(name) or "")
    # Heads and shields are models; their only textures belong to something else.
    if path in files and path not in moving and re.match("textures/(items|blocks)/", path) and not re.search("_(skull|head)$", name):
        table[name] = path.removeprefix("textures/")
    else:
        missing.append(name)
with open("src/skin/vanillaTextures.json", "w") as out:
    out.write("{\n" + ",\n".join(f"  {json.dumps(name)}: {json.dumps(path)}" for name, path in sorted(table.items())) + "\n}\n")
print(len(table), "textures; without one:", " ".join(missing))
