"""Makes the Android and Windows icons from art/icon.jpg. Needs Pillow: python3 art/icons.py"""
import math, os
from PIL import Image, ImageDraw
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
src = Image.open(os.path.join(here, 'icon.jpg')).convert('RGB').point(lambda v: 0 if v < 9 else v)  # clean black, no picture noise
grey = src.convert('L').point(lambda v: 255 if v > 40 else 0)
pts = [(x, y) for y in range(0, src.height, 2) for x in range(0, src.width, 2) if grey.getpixel((x, y))]
# the smallest circle around the drawing: phones cut the icon to a circle and nothing may be lost
cx, cy, step = src.width / 2, src.height / 2, 32.0
reach = lambda x, y: max(math.hypot(px - x, py - y) for px, py in pts)
r = reach(cx, cy)
while step > 0.5:
    best = min(((reach(cx + dx, cy + dy), cx + dx, cy + dy) for dx in (-step, 0, step) for dy in (-step, 0, step)), key=lambda t: t[0])
    if best[0] < r - 1e-6: r, cx, cy = best
    else: step /= 2
def cut(image, x0, y0, size):
    out = Image.new(image.mode, (round(size), round(size))); out.paste(image, (round(-x0), round(-y0))); return out
# Android: 108 units wide, of which a circle 72 across is sure to show; the drawing takes 68 of those
full = r * 108 / 34; front = cut(src, cx - full / 2, cy - full / 2, full)
for name, k in (('mdpi', 1), ('hdpi', 1.5), ('xhdpi', 2), ('xxhdpi', 3), ('xxxhdpi', 4)):
    d = os.path.join(root, 'android/app/src/main/res/mipmap-' + name); os.makedirs(d, exist_ok=True); n = round(108 * k)
    small = front.resize((n, n), Image.LANCZOS); small.save(os.path.join(d, 'icon_front.webp'), lossless=True)
    mono = Image.new('RGBA', (n, n), (255, 255, 255, 0)); mono.putalpha(small.convert('L').point(lambda v: min(255, int(v * 1.15)))); mono.save(os.path.join(d, 'icon_mono.webp'), lossless=True)
# Windows: square with soft corners; the smallest sizes show the car alone because the name cannot be read there
def tile(x0, y0, size, n):
    big = cut(src, x0, y0, size).resize((n * 4, n * 4), Image.LANCZOS); m = Image.new('L', big.size, 0)
    ImageDraw.Draw(m).rounded_rectangle((0, 0, n * 4 - 1, n * 4 - 1), n * 4 * 0.16, fill=255); big.putalpha(m); return big.resize((n, n), Image.LANCZOS)
whole = lambda n: tile(512 - 365, 512 - 365, 730, n); car = lambda n: tile(511 - 292, 461 - 292, 584, n)
whole(512).save(os.path.join(root, 'desktop/icon.png'))
sizes = [16, 24, 32, 48, 64, 128, 256]; images = [car(n) if n <= 48 else whole(n) for n in sizes]
images[-1].save(os.path.join(root, 'desktop/icon.ico'), sizes=[(n, n) for n in sizes], append_images=images[:-1])
print('circle', round(cx), round(cy), 'radius', round(r))
