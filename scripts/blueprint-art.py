"""Draws every picture of the Blueprint skin (docs/spec/blueprint-skin.md).

Run from the repository root: python3 scripts/blueprint-art.py
All art is original. Two texels make one GUI unit, except in the grid, whose texels are units.
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path("public/skin/blueprint")
LINE = (0x10, 0x13, 0x1C, 255)
SIDE = (0x28, 0x28, 0x28, 255)
CANVAS = (0x38, 0x3F, 0x45, 255)
PANEL = (0x2F, 0x32, 0x3B, 255)
GRID = (0xCE, 0xD6, 0xE8, 11)
GRID_STEP, GRID_SIZE = 4, 64
INK = (0xD5, 0xD9, 0xE2, 255)
RED = (0xF0, 0x62, 0x5E, 255)
GOLD = (0xFF, 0xC8, 0x4A, 255)


# The bounty board: the frame of an accepted order and of one to claim, and the bars of the rarities.
FRAMES = {"active": (0xFF, 0xC8, 0x4A, 255), "ready": (0xFF, 0x7A, 0x6D, 255)}
RARITIES = {
    "common": (0xFF, 0xFF, 0xFF, 255), "uncommon": (0xFF, 0xFF, 0x55, 255), "rare": (0x55, 0xFF, 0xFF, 255),
    "epic": (0xFF, 0x55, 0xFF, 255), "legend": (0xFF, 0xAA, 0x00, 255),
}


def save(name, image, nineslice=0, units=None):
    image.save(OUT / f"{name}.png")
    base = units or [image.width // 2, image.height // 2]
    (OUT / f"{name}.json").write_text(json.dumps({"base_size": base, "nineslice_size": nineslice}, separators=(",", ":")) + "\n")


def box(name, fill, inner=None):
    image = Image.new("RGBA", (32, 32), fill)
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 31, 31), outline=LINE, width=2)
    if inner:
        draw.rectangle((2, 2, 29, 29), outline=inner, width=2)
    save(name, image, 2 if inner else 1)


# Each icon is 12 x 12 units.
ICONS = {
    "close": (RED, """
............
............
..##....##..
..###..###..
...######...
....####....
....####....
...######...
..###..###..
..##....##..
............
............"""),
    "back": (INK, """
............
........#...
........##..
.##########.
.##########.
...#....##..
..##....#...
.##########.
.##########.
..##........
...#........
............"""),
    "list": (INK, """
............
.##.#######.
.##.#######.
............
............
.##.#######.
.##.#######.
............
............
.##.#######.
.##.#######.
............"""),
    "claim_all": (GOLD, """
............
..##....##..
..#.#..#.#..
...######...
.####..####.
.####..####.
............
..###..###..
..###..###..
..###..###..
..###..###..
............"""),
    "prev": (INK, """
............
............
.......##...
......##....
.....##.....
....##......
....##......
.....##.....
......##....
.......##...
............
............"""),
}


def icon(name, color, rows):
    # Eight texels a unit: the editor shrinks these smoothly, so odd zoom levels keep their proportions.
    image = Image.new("RGBA", (96, 96))
    for y, row in enumerate(rows):
        for x, cell in enumerate(row):
            if cell == "#":
                image.paste(color, (x * 8, y * 8, x * 8 + 8, y * 8 + 8))
    save(f"tool_{name}", image, units=[12, 12])


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    box("panel_bg", PANEL)
    box("btn_default", (0x28, 0x2B, 0x33, 255))
    box("btn_hover", (0x3A, 0x3E, 0x49, 255), (0x8A, 0x90, 0x9E, 255))
    box("btn_pressed", (0x22, 0x24, 0x2B, 255), (0xFF, 0xD6, 0x5C, 255))
    for name, color in (("side", SIDE), ("canvas", CANVAS), ("line", LINE), ("shade", PANEL), *((f"rarity_{name}", color) for name, color in RARITIES.items())):
        save(name, Image.new("RGBA", (2, 2), color))
    for name, color in FRAMES.items():
        frame = Image.new("RGBA", (32, 32))
        ImageDraw.Draw(frame).rectangle((0, 0, 31, 31), outline=color, width=2)
        save(f"frame_{name}", frame, 1)
    grid = Image.new("RGBA", (GRID_SIZE, GRID_SIZE))
    for y in range(GRID_SIZE):
        for x in range(GRID_SIZE):
            if x % GRID_STEP == 0 or y % GRID_STEP == 0:
                grid.putpixel((x, y), GRID)
    save("grid", grid, units=[GRID_SIZE, GRID_SIZE])
    for name, (color, art) in ICONS.items():
        rows = art.split()
        icon(name, color, rows)
        if name == "prev":
            icon("next", color, [row[::-1] for row in rows])


if __name__ == "__main__":
    main()
