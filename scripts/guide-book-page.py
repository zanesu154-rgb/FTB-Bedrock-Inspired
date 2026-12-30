"""The open book of the game as one picture, for the preview of guide books (docs/spec/guide-book.md).

python3 scripts/guide-book-page.py <clone of Mojang/bedrock-samples>
Writes to public/skin/vanilla. The sizes are those of book_screen.json. Exported packs use the textures of the game by path.
"""
import io, json, subprocess, sys
from PIL import Image

OUT = "public/skin/vanilla/"


def read(name, kind):
    return subprocess.run(["git", "-C", sys.argv[1], "show", f"HEAD:resource_pack/textures/ui/{name}.{kind}"], capture_output=True, check=True).stdout


def spans(size, base, first, last):
    """The source pixel of every target pixel. The middle is stretched, and without a middle its last pixel goes on."""
    middle = base - first - last
    return [t if t < first else base - (size - t) if t >= size - last
            else first + int((t - first + 0.5) * middle / (size - first - last)) if middle > 0 else min(first, base - 1) for t in range(size)]


def part(name, width, height):
    image = Image.open(io.BytesIO(read(name, "png"))).convert("RGBA")
    info = json.loads(read(name, "json"))
    slices = info["nineslice_size"]
    left, top, right, bottom = slices if isinstance(slices, list) else [slices] * 4
    base = info["base_size"]
    image = image.resize(tuple(base), Image.NEAREST) if tuple(base) != image.size else image
    xs, ys = spans(width, base[0], left, right), spans(height, base[1], top, bottom)
    result = Image.new("RGBA", (width, height))
    result.putdata([image.getpixel((x, y)) for y in ys for x in xs])
    return result


book = Image.new("RGBA", (320, 207))
for name, box in [("back", (0, 0, 320, 207)), ("spine", (156, 1, 8, 205)), ("pageedge_left", (7, 7, 153, 191)), ("pageedge_right", (160, 7, 153, 191)),
                  ("pagecrease_left", (40, 5, 120, 193)), ("pagecrease_right", (160, 5, 120, 193))]:
    book.alpha_composite(part("book_" + name, *box[2:]), box[:2])
book.save(OUT + "guide_book.png", optimize=True)
part("experiencebarempty", 126, 5).save(OUT + "guide_bar.png", optimize=True)
for side in ("left", "right"):
    for face in ("default", "hover"):
        open(f"{OUT}book_page{side}_{face}.png", "wb").write(read(f"book_page{side}_{face}", "png"))
