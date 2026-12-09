"""Convert a Release entity render (WebP or full-size PNG) to a 64×64 PNG."""
import sys
from PIL import Image

source = Image.open(sys.argv[1]).convert("RGBA")
source.thumbnail((64, 64), Image.Resampling.LANCZOS)
canvas = Image.new("RGBA", (64, 64))
canvas.paste(source, ((64 - source.width) // 2, (64 - source.height) // 2))
canvas.save(sys.argv[2], "PNG")
