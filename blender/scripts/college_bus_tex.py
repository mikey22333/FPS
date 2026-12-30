"""Paints the small decal textures used by college_bus.py (windshield banner, side/front lettering, plate).

Run with any Python that has Pillow:
    python blender/scripts/college_bus_tex.py
Writes PNGs to blender/tmp_tex/; college_bus.py embeds them in the exported GLB.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "blender" / "tmp_tex"
OUT.mkdir(parents=True, exist_ok=True)
FONTS = Path(r"C:\Windows\Fonts")
IMPACT = str(FONTS / "impact.ttf")
ARIALBD = str(FONTS / "arialbd.ttf")

BODY = (227, 154, 34)       # #e39a22, same as the Blender body material
MAROON = (122, 33, 28)      # #7a211c
MAROON_DARK = (70, 17, 14)


def fit_font(draw, text, font_path, max_width, start_size, min_size=12, tracking=0):
    size = start_size
    while size > min_size:
        f = ImageFont.truetype(font_path, size)
        w = draw.textlength(text, font=f) + tracking * max(0, len(text) - 1)
        if w <= max_width:
            return f, w
        size -= 2
    f = ImageFont.truetype(font_path, min_size)
    return f, draw.textlength(text, font=f)


def draw_tracked(draw, xy, text, font, fill, tracking=0, anchor_center=False):
    x, y = xy
    if tracking:
        widths = [draw.textlength(ch, font=font) for ch in text]
        total = sum(widths) + tracking * (len(text) - 1)
        if anchor_center:
            x -= total / 2
        for ch, w in zip(text, widths):
            draw.text((x, y), ch, font=font, fill=fill)
            x += w + tracking
        return total
    if anchor_center:
        return draw.text((x, y), text, font=font, fill=fill, anchor="ma")
    draw.text((x, y), text, font=font, fill=fill)


# ---------------------------------------------------------------- windshield glass + banner
W, H = 1024, 512
im = Image.new("RGB", (W, H), (19, 29, 35))
px = im.load()
for y in range(H):
    t = y / (H - 1)
    # dark tinted glass: deep slate at the top, slightly lighter and cooler low down
    c = (int(13 + 16 * t), int(22 + 24 * t), int(28 + 28 * t))
    for x in range(W):
        px[x, y] = c
d = ImageDraw.Draw(im, "RGBA")
# soft sky reflection wedges
d.polygon([(40, 360), (330, 150), (470, 150), (150, 430), (30, 430)], fill=(150, 190, 205, 28))
d.polygon([(250, 500), (660, 160), (735, 160), (350, 500)], fill=(150, 190, 205, 18))
d.polygon([(700, 500), (940, 260), (990, 260), (790, 500)], fill=(160, 195, 205, 16))
# upper sun strip to seat the white college banner
for y in range(0, 172):
    a = int(120 * (1 - y / 172) ** 0.7)
    d.line([(0, y), (W, y)], fill=(4, 7, 9, a))
# white lettering, like the reference bus
f1, w1 = fit_font(d, "SAINTGITS COLLEGE OF ENGINEERING", IMPACT, 930, 82, tracking=2)
draw_tracked(d, (W / 2, 34), "SAINTGITS COLLEGE OF ENGINEERING", f1, (240, 241, 232, 255), tracking=2, anchor_center=True)
f2, w2 = fit_font(d, "PATHAMUTTOM, KOTTAYAM", ARIALBD, 560, 34, tracking=3)
draw_tracked(d, (W / 2, 122), "PATHAMUTTOM, KOTTAYAM", f2, (226, 228, 220, 235), tracking=3, anchor_center=True)
# rubber gasket border
bw = 13
d.rectangle([0, 0, W - 1, bw], fill=(12, 13, 14))
d.rectangle([0, H - 1 - bw, W - 1, H - 1], fill=(12, 13, 14))
d.rectangle([0, 0, bw, H - 1], fill=(12, 13, 14))
d.rectangle([W - 1 - bw, 0, W - 1, H - 1], fill=(12, 13, 14))
im.save(OUT / "bus_windshield.png")


# ---------------------------------------------------------------- maroon front stripe lettering
W, H = 1024, 80
im = Image.new("RGB", (W, H), MAROON)
d = ImageDraw.Draw(im, "RGBA")
# faint horizontal shading so the band reads as painted metal
for y in range(H):
    a = int(26 * (0.5 - y / (H - 1)))
    if a >= 0:
        d.line([(0, y), (W, y)], fill=(255, 190, 120, a))
    else:
        d.line([(0, y), (W, y)], fill=(30, 5, 5, -a))
f, _ = fit_font(d, "SAINTGITS COLLEGE OF ENGINEERING", IMPACT, 930, 58, tracking=2)
draw_tracked(d, (W / 2, 12), "SAINTGITS COLLEGE OF ENGINEERING", f, MAROON_DARK + (255,), tracking=2, anchor_center=True)
im.save(OUT / "bus_front_stripe.png")


# ---------------------------------------------------------------- side / rear lettering on body yellow
W, H = 1024, 80
im = Image.new("RGB", (W, H), BODY)
d = ImageDraw.Draw(im, "RGBA")
f, _ = fit_font(d, "SAINTGITS COLLEGE OF ENGINEERING", IMPACT, 930, 60, tracking=2)
draw_tracked(d, (W / 2, 12), "SAINTGITS COLLEGE OF ENGINEERING", f, MAROON + (235,), tracking=2, anchor_center=True)
im.save(OUT / "bus_side_text.png")


# ---------------------------------------------------------------- number plate
W, H = 512, 128
im = Image.new("RGB", (W, H), (236, 235, 224))
d = ImageDraw.Draw(im)
d.rectangle([0, 0, W - 1, H - 1], outline=(22, 23, 24), width=7)
f, _ = fit_font(d, "KL 05 AB 2026", ARIALBD, 448, 74, tracking=2)
draw_tracked(d, (W / 2, 23), "KL 05 AB 2026", f, (24, 25, 27, 255), tracking=2, anchor_center=True)
im.save(OUT / "bus_plate.png")

print("wrote", ", ".join(p.name for p in sorted(OUT.glob("bus_*.png"))))
