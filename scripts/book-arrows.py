"""Draws the arrows of the book layouts (18x11, three states): previous page, back, next page.

The drawing below is this project's own. Run from the repository root.
"""
from pathlib import Path
from PIL import Image

OUT = Path("public/template/Quests_RP/textures/tzgq/journal")
# o outline, f fill, s shaded underside
NEXT = """
..................
..........oo......
..........ofo.....
.oo.oo.ooooffo....
.oo.oo.offfffffo..
.oo.oo.offffffffo.
.oo.oo.ossssffso..
.oo.oo.oooofso....
..........oso.....
..........oo......
..................
"""
BACK = """
.............oooo.
.............offo.
.....oo......offo.
....ofo......offo.
...offo......offo.
..offfooooooooffo.
.offfffffffffffso.
..ossfssssssssso..
...ossoooooooooo..
....oso...........
.....oo...........
"""
STATES = {
    "": dict(o=(110, 76, 44), f=(236, 214, 170), s=(206, 176, 126)),
    "_hover": dict(o=(134, 84, 36), f=(255, 240, 200), s=(236, 204, 142)),
    "_pressed": dict(o=(78, 52, 28), f=(204, 172, 118), s=(172, 138, 88)),
}


def rows(art):
    lines = art.strip("\n").split("\n")
    assert len(lines) == 11 and all(len(line) == 18 for line in lines), [len(line) for line in lines]
    return lines


for name, lines in {"next": rows(NEXT), "prev": [line[::-1] for line in rows(NEXT)], "back": rows(BACK)}.items():
    for state, colors in STATES.items():
        image = Image.new("RGBA", (18, 11))
        for y, line in enumerate(lines):
            for x, char in enumerate(line):
                if char != ".":
                    image.putpixel((x, y), (*colors[char], 255))
        image.save(OUT / f"pat_{name}{state}.png", optimize=True)
