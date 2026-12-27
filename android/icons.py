"""Makes the Android icons from the site's (app/public/brand). Needs Pillow: python3 android/icons.py"""
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent
res = root / "app/src/main/res"
owl = Image.open(root.parent / "app/public/brand/icon-512.png").convert("RGBA")
owl = owl.crop(owl.getbbox())
YELLOW = (255, 216, 77, 255)


def fit(size, share, bg=(0, 0, 0, 0), art=owl):
    out = Image.new("RGBA", (size, size), bg)
    k = size * share / max(art.size)
    a = art.resize((round(art.width * k), round(art.height * k)), Image.LANCZOS)
    out.alpha_composite(a, ((size - a.width) // 2, (size - a.height) // 2))
    return out


def save(im, folder, name):
    (res / folder).mkdir(parents=True, exist_ok=True)
    im.save(res / folder / name, optimize=True)


# One colour, for notifications and themed icons: the shape without its light parts (face and eyes).
px = owl.load()
one = Image.new("RGBA", owl.size)
for y in range(owl.height):
    for x in range(owl.width):
        r, g, b, a = px[x, y]
        light = r > 200 and g > 100 and b > 90
        one.putpixel((x, y), (255, 255, 255, 0 if light else a))

for name, k in {"mdpi": 1, "hdpi": 1.5, "xhdpi": 2, "xxhdpi": 3, "xxxhdpi": 4}.items():
    save(fit(round(108 * k), 0.56), f"mipmap-{name}", "ic_launcher_foreground.png")
    old = fit(round(48 * k) * 4, 0.70, YELLOW)
    mask = Image.new("L", old.size)
    ImageDraw.Draw(mask).rounded_rectangle([old.width * .04, old.width * .04, old.width * .96, old.width * .96], old.width * .2, fill=255)
    old.putalpha(mask)
    save(old.resize((round(48 * k),) * 2, Image.LANCZOS), f"mipmap-{name}", "ic_launcher.png")
    save(fit(round(108 * k), 0.50, art=one), f"drawable-{name}", "ic_monochrome.png")
    save(fit(round(24 * k), 0.95, art=one), f"drawable-{name}", "ic_notification.png")
    save(fit(round(288 * k), 0.50), f"drawable-{name}", "splash_icon.png")
    save(fit(round(200 * k), 0.90), f"drawable-{name}", "splash.png")
store = root / "store"
store.mkdir(exist_ok=True)
fit(512, 0.68, YELLOW).convert("RGB").save(store / "icono-512.png", optimize=True)
