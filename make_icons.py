# Makes the app icons from Taishi.png
# Run in the Codespace terminal:  pip install pillow   then   python3 make_icons.py
from PIL import Image

sprite = Image.open("Taishi.png").convert("RGBA")
sprite = sprite.crop(sprite.getbbox())
# the art is drawn at 10x size, so shrink to the real pixel grid first
small = sprite.resize((sprite.width // 10, sprite.height // 10), Image.NEAREST)

for size in (180, 192, 512):
    icon = Image.new("RGBA", (size, size), (27, 27, 58, 255))
    scale = int(size * 0.8) // max(small.size)      # whole numbers keep pixels crisp
    big = small.resize((small.width * scale, small.height * scale), Image.NEAREST)
    x = (size - big.width) // 2
    y = (size - big.height) // 2
    icon.paste(big, (x, y), big)
    icon.save(f"icon-{size}.png")
    print("made", f"icon-{size}.png")