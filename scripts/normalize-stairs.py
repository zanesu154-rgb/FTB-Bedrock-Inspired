"""Mirror stair icons whose tall half is on the right, so every stair climbs to the left like the game's icons.

Prints how many files were mirrored.
"""
import sys
from PIL import Image, ImageOps


def tall_half_on_right(image: Image.Image) -> bool:
    alpha = image.getchannel("A")
    box = alpha.getbbox()
    if not box:
        return False
    left, top, right, bottom = box
    # The top quarter of the silhouette is the tall half of the stair.
    band = alpha.crop((left, top, right, top + max(1, (bottom - top) // 4)))
    width, height = band.size
    pixels = band.load()
    xs = [x for y in range(height) for x in range(width) if pixels[x, y] > 40]
    return bool(xs) and sum(xs) / len(xs) > width / 2 + 1


mirrored = 0
for path in sys.argv[1:]:
    image = Image.open(path).convert("RGBA")
    if tall_half_on_right(image):
        ImageOps.mirror(image).save(path, "PNG")
        mirrored += 1
print(mirrored)
