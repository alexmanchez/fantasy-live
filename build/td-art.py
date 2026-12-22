"""Prepares the art of the touchdown celebration from build/td-source.gif (the painted neon-sunset animation Alex supplied).

    python3 build/td-art.py            (needs Pillow)

Writes into src/renderer/img/td/:
  td-0.webp   the player as a dark shape against the sun
  td-2.webp   arms up, the painted number taken off the chest (the team's logo goes there)
  td-5.webp   the same with "TOUCHDOWN!" painted across
  td-2m.png, td-5m.png   where the jersey and the helmet shell are: celebrations.js lays the team's colour over the art through
                         these masks (mix-blend-mode: color), so one painting serves all 32 teams
"""
import os
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'src', 'renderer', 'img', 'td')
S = 2   # the source is 435 x 385: enlarged once here (Lanczos) instead of by the browser

gif = Image.open(os.path.join(HERE, 'td-source.gif'))
def frame(i):
    gif.seek(i)
    return gif.convert('RGB').resize((gif.width * S, gif.height * S), Image.LANCZOS)

def rowfill(im, mask):
    """Replaces the masked pixels of each row by a blend of the clean pixels on either side."""
    px, mp = im.load(), mask.load(); W, H = im.size
    for y in range(H):
        x = 0
        while x < W:
            if mp[x, y] > 127:
                x0 = x
                while x < W and mp[x, y] > 127: x += 1
                a, b, n = px[max(0, x0 - 6), y], px[min(W - 1, x + 5), y], x - x0
                for i in range(n):
                    t = i / max(1, n - 1); px[x0 + i, y] = tuple(int(a[k] * (1 - t) + b[k] * t) for k in range(3))
            else: x += 1
    return im

def no_number(im, box):
    """Takes the painted number (bright, unsaturated pixels inside box) off the chest."""
    hsv = im.convert('HSV').load(); m = Image.new('L', im.size, 0); mp = m.load()
    x0, y0, x1, y1 = [v * S for v in box]
    for y in range(y0, y1):
        for x in range(x0, x1):
            h, s, v = hsv[x, y]
            if v > 120 and s < 110: mp[x, y] = 255
    m = m.filter(ImageFilter.MaxFilter(13))
    im = rowfill(im, m)
    im.paste(im.filter(ImageFilter.GaussianBlur(3)), mask=m.filter(ImageFilter.GaussianBlur(2)))
    return im

def team_mask(im, jersey, helmet):
    """The teal paint of the jersey (inside the polygon) and of the helmet shell (inside the ellipse)."""
    shape = Image.new('L', im.size, 0); d = ImageDraw.Draw(shape)
    d.polygon([(x * S, y * S) for x, y in jersey], fill=255)
    d.ellipse([v * S for v in helmet], fill=128)
    hsv, sp = im.convert('HSV').load(), shape.load(); m = Image.new('L', im.size, 0); mp = m.load()
    for y in range(im.size[1]):
        for x in range(im.size[0]):
            k = sp[x, y]
            if not k: continue
            h, s, v = hsv[x, y]; deg = h * 360 / 255
            if 140 <= deg <= (250 if k == 255 else 215) and s > 40 and v > 28: mp[x, y] = 255
    m = m.filter(ImageFilter.MedianFilter(7)).filter(ImageFilter.GaussianBlur(1.5))
    out = Image.new('RGBA', im.size, (255, 255, 255, 0)); out.putalpha(m)
    return out

os.makedirs(OUT, exist_ok=True)
save = lambda im, name: im.save(os.path.join(OUT, name), quality=90, method=6)
save(frame(0), 'td-0.webp')
f2 = frame(2)
J2 = [(138, 160), (172, 150), (205, 174), (240, 174), (264, 150), (302, 160), (318, 192), (300, 216), (292, 260), (292, 345), (164, 345), (160, 262), (150, 216), (128, 192)]
f2 = no_number(f2, (196, 196, 250, 304))
team_mask(f2, J2, (172, 88, 264, 172)).save(os.path.join(OUT, 'td-2m.png'))
save(f2, 'td-2.webp')
f5 = frame(5)
J5 = [(132, 150), (160, 128), (200, 150), (240, 150), (272, 130), (312, 142), (326, 175), (322, 222), (128, 222)]
f5 = no_number(f5, (204, 172, 230, 197))
team_mask(f5, J5, (176, 68, 264, 150)).save(os.path.join(OUT, 'td-5m.png'))
save(f5, 'td-5.webp')
