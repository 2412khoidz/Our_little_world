"""Build the small ENV light-source atlas from the local CC0 packs and tracked art."""
from argparse import ArgumentParser
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src/game/environment/art/night-lights.png"
DONOR = ROOT / "public/maps/donor/hollowmere/sprites"


def read(archive, name):
    with Image.open(BytesIO(archive.read(name))) as image:
        return image.convert("RGBA")


def window_mask(name, boxes):
    with Image.open(DONOR / f"{name}.png") as source:
        original = source.convert("RGBA")
    mask = Image.new("RGBA", original.size)
    for x0, y0, x1, y1 in boxes:
        for y in range(y0, y1):
            for x in range(x0, x1):
                r, g, b, a = original.getpixel((x, y))
                if a and r > 171 and g > 115 and r > b + 44:
                    mask.putpixel((x, y), (255, min(225, 130 + g // 2), 85 + b // 3, min(255, g + 55)))
    return mask.resize((original.width // 2, original.height // 2), Image.Resampling.NEAREST)


def build(library):
    sheet = Image.new("RGBA", (256, 128))
    lantern_path = "Pixel Art Lantern Pack/Lanterns - Smaller Versions/Lantern 2/Bronze/Yellow Light/"
    with ZipFile(library / "Pixel Art Lantern Pack.zip") as lanterns:
        for slot, frame in enumerate((0, 6, 9, 12, 15)):
            sprite = read(lanterns, f"{lantern_path}Lantern 2 Small - Bronze and Yellow_{frame:03}.png")
            sheet.paste(sprite.resize((9, 14), Image.Resampling.NEAREST), (slot * 12, 0))
    with ZipFile(library / "rc_art_-_lamps.zip") as torches:
        for slot, frame in enumerate((1, 2, 3)):
            sprite = read(torches, f"RC Art - Lamps/Sprites/Torch_{frame}.png")
            sheet.paste(sprite, (slot * 8, 16))
    with ZipFile(library / "spritepilot-weather-pack.zip") as ambient:
        strip = read(ambient, "spritepilot-weather-pack/16px/fireflies-16px_strip16.png")
        for slot in range(8):
            x = slot * 32
            sheet.paste(strip.crop((x, 0, x + 16, 16)), (slot * 16, 44))
    sheet.paste(window_mask("farmhouse", [(26, 114, 45, 140), (105, 114, 130, 140)]), (80, 0))
    # Keep the cafe sign, roof and awning out of its emissive mask.
    sheet.paste(window_mask("cafe", [(74, 67, 94, 86), (101, 57, 117, 65), (101, 70, 118, 87),
                                    (121, 70, 150, 87), (83, 107, 102, 126), (141, 106, 156, 125)]), (160, 0))
    return sheet


if __name__ == "__main__":
    parser = ArgumentParser()
    parser.add_argument("--library", type=Path, default=ROOT.parent / "OLW_assets")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    result = build(args.library)
    if args.check:
        with Image.open(OUTPUT) as previous:
            if previous.size != result.size or previous.convert("RGBA").tobytes() != result.tobytes():
                raise SystemExit(f"Regenerate {OUTPUT}")
    else:
        result.save(OUTPUT, optimize=True)
