"""Puts the pictures of raw/ in ../, and joins the before and after pairs. Needs Pillow: pip install pillow

    python pairs.py "v1.2.3, 2 January 2027"      the version and the date to write over "After"
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

RAW = Path(__file__).parent / 'raw'
OUT = Path(__file__).parent.parent
BEFORE = 'v0.4.0, 29 November 2026'
PAIRS = [
    ('before-my-shifts', '01-my-shifts', 'before-after-1-my-shifts'),
    ('before-shift', '02-shift-to-answer', 'before-after-2-shift'),
    ('before-when-i-cant', '07-when-i-cant-form', 'before-after-3-when-i-cant'),
    ('before-week', '09-week', 'before-after-4-week'),
]


def font(bold, size):
    """Segoe UI, as in the pictures of 29 December 2026; where it is not installed, the font of Pillow."""
    try:
        return ImageFont.truetype('segoeuib.ttf' if bold else 'segoeui.ttf', size)
    except OSError:
        return ImageFont.load_default(size)


def pair(before, after, version):
    """The two pictures side by side, each with its version and date above; the computer's are larger."""
    wide = before.width > 1000
    margin, gap, top = (80, 80, 250) if wide else (56, 56, 200)
    title, text = (font(True, 88), font(False, 56)) if wide else (font(True, 60), font(False, 34))
    image = Image.new('RGB', (before.width + after.width + 2 * margin + gap, top + before.height + margin), 'white')
    draw = ImageDraw.Draw(image)
    for x, shot, name, line in ((margin, before, 'Before', BEFORE), (margin + before.width + gap, after, 'After', version)):
        draw.text((x, 30), name, font=title, fill=(26, 26, 26))
        draw.text((x, 30 + (118 if wide else 82)), line, font=text, fill=(80, 80, 80))
        image.paste(shot, (x, top))
        draw.rectangle((x - 2, top - 2, x + shot.width + 1, top + shot.height + 1), outline=(160, 160, 160), width=2)
    return image


if len(sys.argv) != 2:
    sys.exit(__doc__)
taken = {path.stem: Image.open(path).convert('RGB') for path in sorted(RAW.glob('*.png'))}
made = {name: image for name, image in taken.items() if name[0].isdigit()}
for before, after, name in PAIRS:
    if before in taken and after in taken:
        made[name] = pair(taken[before], taken[after], sys.argv[1])
for name, image in made.items():
    image.save(OUT / f'{name}.png', optimize=True)
    print(name, *image.size)
