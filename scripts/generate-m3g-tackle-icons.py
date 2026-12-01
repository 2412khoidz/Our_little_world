"""Create the original OLW tackle icon sheet. Run with Python and Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PALETTES = [
    ("#a27049", "#e8bc7e"), ("#668e96", "#c0f1e3"),
    ("#8f564a", "#e9a47a"), ("#759a52", "#bbda80"),
    ("#687f96", "#d6dde0"), ("#4778a2", "#90dbef"),
    ("#495879", "#b2a0da"), ("#966f58", "#f5cb83"),
    ("#a85555", "#ec927e"), ("#315f61", "#9edbe5"),
]
INK = "#28323c"


def rod(draw, index):
    dark, light = PALETTES[index]
    tip = (13, 2 + index % 3)
    draw.line([(2, 13), (4, 11), (8, 7), tip], fill=INK, width=3)
    draw.line([(2, 13), (7, 8), tip], fill=dark, width=2)
    draw.line([(6, 9), tip], fill=light)
    draw.rectangle((3, 11, 6, 12), fill=dark, outline=INK)
    draw.point(tip, fill="#fff0ca")


def spool(draw, index):
    dark, light = PALETTES[index + 3]
    draw.rounded_rectangle((3, 4, 12, 10), radius=2, fill=dark, outline=INK)
    draw.line((5, 6, 10, 6), fill=light)
    draw.line((5, 8, 11, 8), fill=light)
    draw.line([(11, 9), (13, 10), (13, 12), (10, 13), (6, 13)], fill=light)


def hook(draw, index):
    dark, light = PALETTES[index + 1]
    end = 11 + (index > 1)
    draw.line([(8, 4), (8, end), (7, end + 1), (5, end + 1), (4, end), (4, 7)],
              fill=INK, width=3)
    draw.line([(8, 4), (8, end), (7, end + 1), (5, end + 1), (4, end), (4, 8)], fill=light)
    draw.rectangle((7, 2, 9, 4), fill=dark, outline=INK)
    draw.point((8, 3), fill=light)
    draw.point((5, 8), fill=light)


def bait(draw, index):
    if index == 0:
        draw.line([(3, 10), (5, 12), (8, 11), (9, 7), (11, 5), (13, 6)], fill=INK, width=4)
        draw.line([(3, 10), (5, 12), (8, 11), (9, 7), (11, 5), (13, 6)], fill="#efaaa0", width=2)
    elif index == 1:
        draw.ellipse((5, 4, 10, 12), fill="#bb8b49", outline=INK)
        draw.line((5, 7, 2, 5), fill="#d1ddd0", width=2)
        draw.line((10, 7, 13, 5), fill="#d1ddd0", width=2)
        draw.line((5, 9, 2, 11), fill=INK)
        draw.line((10, 9, 13, 11), fill=INK)
    elif index == 2:
        draw.ellipse((3, 4, 12, 13), fill="#dcb477", outline=INK)
        draw.arc((5, 6, 10, 10), 190, 310, fill="#fff0be")
    elif index == 3:
        draw.arc((3, 3, 13, 12), 50, 335, fill=INK, width=4)
        draw.arc((3, 3, 13, 12), 45, 335, fill="#ef987c", width=2)
        draw.line((11, 9, 14, 12), fill="#f0baa0")
        draw.point((5, 5), fill=INK)
    else:
        light = "#7ad8bf" if index == 4 else "#bca4ee"
        draw.polygon([(3, 8), (6, 5), (10, 5), (13, 7), (10, 10), (5, 10)], fill=light, outline=INK)
        draw.point((10, 7), fill=INK)
        draw.line([(8, 10), (8, 12), (6, 13), (5, 12)], fill="#c8d7d3")
        if index == 5:
            draw.line((4, 7, 2, 4), fill="#f0d3ff")


sheet = Image.new("RGBA", (8 * 16, 3 * 16))
for row, first, count, paint in [(0, 0, 8, rod), (1, 0, 4, spool), (1, 4, 4, hook), (2, 0, 6, bait)]:
    for index in range(count):
        icon = Image.new("RGBA", (16, 16))
        paint(ImageDraw.Draw(icon), index)
        sheet.paste(icon, ((first + index) * 16, row * 16))

for column, palette in [(6, 8), (7, 9)]:
    icon = Image.new("RGBA", (16, 16))
    rod(ImageDraw.Draw(icon), palette)
    sheet.paste(icon, (column * 16, 2 * 16))

sheet.save(ROOT / "public/assets/farming/m3g-tackle.png")
