"""Paints the shared number-plate decal used by college_cars.py.

Run with any Python that has Pillow:
    python blender/scripts/college_cars_tex.py
Writes blender/tmp_tex/car_plate.png; college_cars.py embeds it in each car GLB.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "blender" / "tmp_tex"
OUT.mkdir(parents=True, exist_ok=True)
ARIALBD = str(Path(r"C:\Windows\Fonts") / "arialbd.ttf")

W, H = 512, 128
im = Image.new("RGB", (W, H), (238, 237, 228))
d = ImageDraw.Draw(im)
d.rectangle([0, 0, W - 1, H - 1], outline=(22, 23, 24), width=8)
text = "KL 05 AB 2026"
size = 74
while size > 20:
    f = ImageFont.truetype(ARIALBD, size)
    if d.textlength(text, font=f) <= 440:
        break
    size -= 2
widths = [d.textlength(ch, font=f) for ch in text]
track = 3
total = sum(widths) + track * (len(text) - 1)
x = (W - total) / 2
for ch, w in zip(text, widths):
    d.text((x, 23 + (74 - size) * 0.5), ch, font=f, fill=(24, 25, 27))
    x += w + track
im.save(OUT / "car_plate.png")
print("wrote", OUT / "car_plate.png")
