"""Draws the back arrow of the book layouts (18x11, three states). Run from the repository root.

The drawing is this project's own. Its colours follow the page arrows of the vanilla book next to it.
"""
from pathlib import Path
from PIL import Image

OUT = Path("public/template/Quests_RP/textures/tzgq/journal")
# d dark edge, e light edge, f face, h highlight
ART = """
.............eeee.
.............ehfd.
.....ee......ehfd.
....ehe......ehfd.
...ehfe......ehfd.
..ehfheeeeeeeehfd.
.ehfhhhhhhhhhhffd.
..dffffffffffffd..
...dffdddddddddd..
....dfd...........
.....dd...........
"""


def palette(state):
    """The colours of the page arrow in the same state, from dark to light."""
    page = Image.open(OUT / f"pat_prev{state}.png").convert("RGBA")
    colors = sorted({pixel for _, pixel in page.getcolors() if pixel[3]}, key=lambda c: sum(c[:3]))
    return {"d": colors[0], "e": colors[1], "f": colors[len(colors) // 2], "h": colors[-1]}


lines = ART.strip("\n").split("\n")
assert len(lines) == 11 and all(len(line) == 18 for line in lines)
for state in ("", "_hover", "_pressed"):
    colors = palette(state)
    image = Image.new("RGBA", (18, 11))
    for y, line in enumerate(lines):
        for x, char in enumerate(line):
            if char != ".":
                image.putpixel((x, y), colors[char])
    image.save(OUT / f"pat_back{state}.png", optimize=True)
