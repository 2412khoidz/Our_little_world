"""Build the farm's small seasonal patches from the tracked Cabacos atlas."""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "src/game/environment/art"
TILE = 16
SHEET_WIDTH = 448
COLUMNS = SHEET_WIDTH // TILE
GRASS = (66, 130, 131, 132, 194, 195, 258)
SHORES = (474, 476, 539)
PATHS = (459, 460, 522)
TREES = ((242, 243, 306, 307), (370, 371, 434, 435), (436, 437, 500, 501, 564, 565))
FLOWERS = (96, 99, 160, 224, 228)
FENCE = (169,)
TILES = GRASS + SHORES + PATHS + sum(TREES, ()) + FLOWERS + FENCE
ROOFS = (("farmhouse", 0, 32, 160, 96), ("greenhouse", 160, 32, 192, 56), ("wishing_well", 352, 32, 64, 28))

GROUND_COLORS = "3d8847 3e8948 4da76f 5fc14c 63c74d 7bcf5c 87cf5e"
LEAF_COLORS = "193c3e 1f4d37 265c42 2e6635 3e8948 53a641 63c74d 9ac77f"
FRUIT_COLORS = "bf4b30 e53c44 f77723 faad34"
GROUND = {
    "spring": "518758 548b59 6ba785 83c578 8ccc7e a5da8a b7df91",
    "fall": "8a6843 926d46 a4824c b4a05a bbab62 d3be72 dbcb81",
    "winter": "697f92 758d9e 9fb9c9 d2e7ed dceef2 eff9f9 f7ffff",
}
LEAVES = {
    "spring": ("493b56 62475d 855871 a66b84 c9809a e69db1 f5bfc9 fff0e5",
               "305654 38715c 408364 48a273 63b681 8bcc8b aedd9c d9efbc"),
    "fall": ("4d2f3a 61373a 82433d a8523f c36547 e38453 f3a45d fbd88e",
             "543c38 795040 996840 b77d43 d69d53 f2b563 f6cd76 ffe7a3"),
    "winter": ("324753 455764 517179 6d8792 829da7 b1ccd1 deedf0 f5ffff",),
}


def rgba(color, alpha=255):
    return (*bytes.fromhex(color), alpha)


def palette(source, target):
    return dict(zip(map(bytes.fromhex, source.split()), map(bytes.fromhex, target.split()), strict=True))


def remap(image, colors):
    result = image.copy()
    pixels = result.load()
    for y in range(result.height):
        for x in range(result.width):
            r, g, b, a = pixels[x, y]
            rgb = colors.get(bytes((r, g, b))) if a else None
            if rgb is not None:
                pixels[x, y] = (*rgb, a)
    return result


def bare_tree(second):
    image = Image.new("RGBA", (32, 32))
    draw = ImageDraw.Draw(image)
    branches = [
        [(14, 28), (15, 17), (14, 10), (17, 3)],
        [(15, 21), (10, 16), (8, 10), (4, 7)],
        [(10, 16), (5, 15), (2, 12)],
        [(15, 18), (21, 13), (23, 7), (28, 4)],
        [(21, 13), (27, 12), (30, 9)],
        [(14, 13), (10, 8), (11, 3)],
    ]
    if second:
        branches[0] = [(14, 28), (16, 19), (19, 11), (19, 2)]
        branches[-1] = [(19, 11), (15, 7), (15, 3)]
    draw.ellipse((7, 26, 25, 31), fill=rgba("537181", 95))
    draw.polygon([(11, 30), (14, 21), (17, 21), (20, 29), (18, 31), (14, 30)], fill=rgba("644a50"))
    for points in branches:
        draw.line(points, fill=rgba("514354"), width=3)
        draw.line(points, fill=rgba("977266"), width=1)
    for points in ([(8, 9), (5, 7), (3, 7)], [(20, 13), (23, 10)], [(11, 28), (15, 26), (18, 27), (23, 29)]):
        draw.line(points, fill=rgba("dceff4"), width=2)
        draw.line(points, fill=rgba("f7ffff"), width=1)
    return image


def snow_roof(name, width, height):
    # Hand-authored drifts follow the source roofs, including a gap by the chimney.
    shapes = {
        "farmhouse": [
            ((3, 37), (14, 36), (20, 38), (18, 46), (11, 50), (4, 46)),
            ((44, 38), (53, 35), (152, 36), (156, 41), (152, 55),
             (143, 52), (136, 58), (125, 52), (110, 54), (97, 49),
             (87, 54), (72, 50), (61, 55), (50, 50), (43, 48)),
            ((5, 85), (18, 89), (35, 87), (44, 91), (66, 89), (87, 93),
             (106, 89), (128, 88), (152, 85), (155, 94), (7, 95)),
        ],
        "greenhouse": [
            ((36, 8), (40, 2), (174, 2), (181, 7), (174, 12), (164, 10),
             (149, 13), (137, 8), (114, 10), (95, 8), (78, 11), (59, 10)),
            ((17, 37), (40, 50), (158, 49), (174, 39), (186, 42), (181, 49),
             (159, 55), (36, 55), (14, 46)),
        ],
        "wishing_well": [((11, 8), (15, 4), (39, 4), (50, 7), (52, 14),
                          (42, 13), (37, 17), (29, 13), (22, 15), (12, 13))],
    }
    overlay = Image.new("RGBA", (width, height))
    draw = ImageDraw.Draw(overlay)
    for polygon in shapes[name]:
        draw.polygon(polygon, fill=rgba("b6cddd"))
        draw.polygon([(x, max(0, y - 3)) for x, y in polygon], fill=rgba("e8f4f8"))
        draw.line([(x, max(0, y - 2)) for x, y in polygon[:3]], fill=rgba("faffff"), width=2)
    path = ROOT / f"public/maps/donor/hollowmere/sprites/{name}.png"
    with Image.open(path) as source:
        mask = source.convert("RGBA").getchannel("A").crop((0, 0, width, height))
    overlay.putalpha(ImageChops.multiply(overlay.getchannel("A"), mask))
    return overlay


def make_sheet(base, season):
    height = 128 if season == "winter" else 32
    sheet = Image.new("RGBA", (SHEET_WIDTH, height))
    ground = palette(GROUND_COLORS, GROUND[season])
    leaves = [palette(LEAF_COLORS, ramp) for ramp in LEAVES[season]]
    for slot, gid in enumerate(TILES):
        x, y = (gid - 1) % 64 * TILE, (gid - 1) // 64 * TILE
        tile = base.crop((x, y, x + TILE, y + TILE))
        if gid in (*GRASS, *SHORES):
            tile = remap(tile, ground)
        elif gid in (*TREES[0], *TREES[1]) and season == "winter":
            second = gid in TREES[1]
            part = TREES[second].index(gid)
            x, y = part % 2 * TILE, part // 2 * TILE
            tile = bare_tree(second).crop((x, y, x + TILE, y + TILE))
        elif gid in sum(TREES, ()):
            ramp = leaves[min(int(gid in TREES[1] or gid in TREES[2]), len(leaves) - 1)]
            fruit = palette(FRUIT_COLORS, "a55270 d07b9a f7b4c4 ffe1cf" if season == "spring" else "873e3e b45143 e57740 f5bd61")
            tile = remap(tile, ramp | fruit)
        elif gid in PATHS and season == "winter":
            tile = remap(tile, palette("c28569 e4a672 e8b796", "9f9e9f bcb1a5 d6c8b5"))
        elif gid in FENCE and season == "winter":
            draw = ImageDraw.Draw(tile)
            for x in range(TILE):
                top = next((y for y in range(TILE) if tile.getpixel((x, y))[3] > 200), None)
                if top is not None and top < 8:
                    draw.point((x, top), fill=rgba("e1eff5"))
                    if x % 4 == 0:
                        draw.point((x, top + 1), fill=rgba("b0c7d6"))
        elif gid in FLOWERS:
            flower = {"spring": "be759a fdd4df fef4e6", "fall": "a86448 ebb258 f9d68c", "winter": "8aa6b6 b3c9d6 eff8f9"}[season]
            tile = remap(tile, leaves[-1] | palette("f77622 feae34 ffffff", flower))
        sheet.paste(tile, (slot % COLUMNS * TILE, slot // COLUMNS * TILE))
    if season == "winter":
        for name, x, y, width, roof_height in ROOFS:
            sheet.paste(snow_roof(name, width, roof_height), (x, y))
    return sheet


def main():
    cli = argparse.ArgumentParser()
    cli.add_argument("--check", action="store_true")
    check = cli.parse_args().check
    if not check:
        OUT.mkdir(parents=True, exist_ok=True)
    with Image.open(ROOT / "public/maps/donor/cabacos/ts_map.png") as image:
        base = image.convert("RGBA")
    if base.size != (1024, 1024):
        raise SystemExit("Cabacos atlas geometry changed")
    for season in GROUND:
        sheet = make_sheet(base, season)
        target = OUT / f"farm-{season}.png"
        if check:
            with Image.open(target) as existing:
                if existing.convert("RGBA").tobytes() != sheet.tobytes() or existing.size != sheet.size:
                    raise SystemExit(f"Regenerate {target}")
        else:
            sheet.save(target, optimize=True)
    manifest = {"columns": COLUMNS, "tileIds": TILES, "roofs": ROOFS}
    target = OUT / "farm-patches.json"
    if check:
        if json.loads(target.read_text()) != json.loads(json.dumps(manifest)):
            raise SystemExit(f"Regenerate {target}")
    else:
        target.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
