"""Build an original, hand-cut display font inspired by the supplied carving.

The outlines are deliberately irregular rather than a tracing of any existing
typeface. Run this file from the repository root to rebuild the TTF and its
small proof image.
"""
from __future__ import annotations

import math
import random
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UPM = 1000
OUT = Path(__file__).parents[1] / "public" / "fonts"
FONT_FILE = OUT / "CarvedMarker.ttf"
PROOF_FILE = OUT / "CarvedMarker-proof.png"

# Each capital is made from a sparse, tall skeleton.  The imperfect joins and
# subtly unequal strokes are intentional: they imitate a letter cut with a
# small knife rather than a mechanically printed face.
SEGMENTS = {
    "A": [("l", 90, 0, 310, 780), ("l", 530, 0, 310, 780), ("l", 175, 300, 445, 300)],
    "B": [("l", 95, 0, 95, 780), ("arc", 95, 585, 410, 195, 90, -90), ("arc", 95, 195, 440, 195, 90, -90)],
    "C": [("arc", 335, 390, 250, 370, 45, 315)],
    "D": [("l", 95, 0, 95, 780), ("arc", 95, 390, 425, 390, 90, -90)],
    "E": [("l", 95, 0, 95, 780), ("l", 95, 780, 510, 780), ("l", 95, 395, 420, 395), ("l", 95, 0, 510, 0)],
    "F": [("l", 95, 0, 95, 780), ("l", 95, 780, 510, 780), ("l", 95, 395, 415, 395)],
    "G": [("arc", 340, 390, 255, 370, 40, 325), ("l", 330, 380, 545, 380), ("l", 545, 380, 545, 105)],
    "H": [("l", 95, 0, 95, 780), ("l", 525, 0, 525, 780), ("l", 95, 395, 525, 395)],
    "I": [("l", 100, 780, 460, 780), ("l", 280, 780, 280, 0), ("l", 100, 0, 460, 0)],
    "J": [("l", 450, 780, 450, 155), ("arc", 280, 155, 170, 155, 0, -180), ("l", 240, 780, 450, 780)],
    "K": [("l", 95, 0, 95, 780), ("l", 535, 780, 95, 365), ("l", 95, 365, 545, 0)],
    "L": [("l", 100, 780, 100, 0), ("l", 100, 0, 510, 0)],
    "M": [("l", 80, 0, 80, 780), ("l", 80, 780, 300, 360), ("l", 300, 360, 520, 780), ("l", 520, 780, 520, 0)],
    "N": [("l", 90, 0, 90, 780), ("l", 90, 780, 530, 0), ("l", 530, 0, 530, 780)],
    "O": [("arc", 310, 390, 240, 370, 0, 360)],
    "P": [("l", 95, 0, 95, 780), ("arc", 95, 585, 410, 195, 90, -90)],
    "Q": [("arc", 310, 405, 240, 365, 0, 360), ("l", 350, 260, 560, -10)],
    "R": [("l", 95, 0, 95, 780), ("arc", 95, 585, 410, 195, 90, -90), ("l", 275, 390, 535, 0)],
    "S": [("arc", 310, 585, 215, 195, 45, 180), ("arc", 310, 195, 215, 195, 180, 315)],
    "T": [("l", 55, 780, 555, 780), ("l", 305, 780, 305, 0)],
    "U": [("l", 95, 780, 95, 195), ("arc", 310, 195, 215, 195, 180, 360), ("l", 525, 195, 525, 780)],
    "V": [("l", 75, 780, 300, 0), ("l", 300, 0, 535, 780)],
    "W": [("l", 60, 780, 170, 0), ("l", 170, 0, 300, 440), ("l", 300, 440, 430, 0), ("l", 430, 0, 545, 780)],
    "X": [("l", 80, 780, 535, 0), ("l", 535, 780, 80, 0)],
    "Y": [("l", 70, 780, 300, 400), ("l", 530, 780, 300, 400), ("l", 300, 400, 300, 0)],
    "Z": [("l", 70, 780, 535, 780), ("l", 535, 780, 70, 0), ("l", 70, 0, 535, 0)],
}

NUMBERS = {
    "0": SEGMENTS["O"], "1": [("l", 190, 635, 300, 780), ("l", 300, 780, 300, 0), ("l", 130, 0, 455, 0)],
    "2": [("arc", 300, 585, 215, 195, 155, 25), ("l", 495, 665, 80, 0), ("l", 80, 0, 520, 0)],
    "3": [("arc", 285, 585, 220, 195, 250, 110), ("arc", 285, 195, 220, 195, 250, 110)],
    "4": [("l", 470, 0, 470, 780), ("l", 70, 290, 520, 290), ("l", 70, 290, 365, 780)],
    "5": [("l", 500, 780, 105, 780), ("l", 105, 780, 105, 410), ("arc", 305, 205, 205, 205, 90, -90)],
    "6": [("arc", 315, 390, 215, 370, 50, 320), ("arc", 305, 195, 200, 190, 0, 360)],
    "7": [("l", 65, 780, 540, 780), ("l", 540, 780, 190, 0)],
    "8": [("arc", 300, 585, 205, 195, 0, 360), ("arc", 300, 195, 205, 195, 0, 360)],
    "9": [("arc", 300, 585, 205, 195, 0, 360), ("arc", 285, 390, 220, 370, 225, 130)],
}

PUNCT = {
    ".": [("dot", 290, 35)], ",": [("l", 290, 55, 245, -95)], ":": [("dot", 290, 80), ("dot", 290, 500)],
    ";": [("dot", 290, 500), ("l", 290, 75, 245, -90)], "-": [("l", 100, 385, 475, 385)],
    "!": [("l", 290, 780, 290, 180), ("dot", 290, 35)], "?": [("arc", 285, 590, 210, 190, 210, 145), ("l", 495, 570, 285, 345), ("l", 285, 345, 285, 200), ("dot", 285, 35)],
    "'": [("l", 290, 780, 255, 605)], '"': [("l", 190, 780, 160, 605), ("l", 390, 780, 360, 605)],
    "/": [("l", 80, -20, 520, 810)], "\\": [("l", 80, 810, 520, -20)],
    "(": [("arc", 380, 390, 155, 430, 105, 255)], ")": [("arc", 220, 390, 155, 430, 285, 75)],
}


def stable_rng(label: str, index: int) -> random.Random:
    return random.Random(sum((i + 1) * ord(c) for i, c in enumerate(label)) * 1009 + index)


def contour(pen: TTGlyphPen, pts):
    pen.moveTo(pts[0])
    for pt in pts[1:]:
        pen.lineTo(pt)
    pen.closePath()


def add_stroke(pen: TTGlyphPen, x1, y1, x2, y2, label, index, thickness=44):
    rng = stable_rng(label, index)
    dx, dy = x2 - x1, y2 - y1
    length = max(math.hypot(dx, dy), 1)
    nx, ny = -dy / length, dx / length
    # Slightly non-parallel edges provide the chiseled, hand-cut contour.
    a, b, c, d = [thickness / 2 + rng.uniform(-5, 5) for _ in range(4)]
    cap1, cap2 = rng.uniform(-4, 4), rng.uniform(-4, 4)
    contour(pen, [
        (round(x1 + nx * a - dx / length * cap1), round(y1 + ny * a - dy / length * cap1)),
        (round(x2 + nx * b + dx / length * cap2), round(y2 + ny * b + dy / length * cap2)),
        (round(x2 - nx * c + dx / length * cap2), round(y2 - ny * c + dy / length * cap2)),
        (round(x1 - nx * d - dx / length * cap1), round(y1 - ny * d - dy / length * cap1)),
    ])


def add_arc(pen: TTGlyphPen, cx, cy, rx, ry, start, end, label, index):
    steps = max(4, int(abs(end - start) / 20))
    points = []
    for n in range(steps + 1):
        angle = math.radians(start + (end - start) * n / steps)
        points.append((cx + rx * math.cos(angle), cy + ry * math.sin(angle)))
    for n, (a, b) in enumerate(zip(points, points[1:])):
        add_stroke(pen, *a, *b, label, index * 50 + n, 42)


def draw_glyph(label: str, pieces):
    pen = TTGlyphPen(None)
    for index, part in enumerate(pieces):
        kind, *values = part
        if kind == "l":
            add_stroke(pen, *values, label, index)
        elif kind == "arc":
            add_arc(pen, *values, label, index)
        elif kind == "dot":
            x, y = values
            add_arc(pen, x, y, 25, 25, 0, 360, label, index)
    return pen.glyph()


def build():
    OUT.mkdir(parents=True, exist_ok=True)
    charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;-!?'/\\()"
    glyph_order = [".notdef"] + ["space" if ch == " " else "uni%04X" % ord(ch) for ch in charset]
    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    metrics = {".notdef": (580, 0)}
    cmap = {}
    for ch in charset:
        name = "space" if ch == " " else "uni%04X" % ord(ch)
        cmap[ord(ch)] = name
        if ch == " ":
            glyphs[name], metrics[name] = TTGlyphPen(None).glyph(), (280, 0)
            continue
        pieces = SEGMENTS.get(ch.upper()) if ch.isalpha() else NUMBERS.get(ch, PUNCT.get(ch, []))
        glyphs[name] = draw_glyph(ch, pieces)
        # Lowercase is intentionally a compact, all-cap carving style.
        metrics[name] = (590 if ch.upper() in "MW" else 565, 25)

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(glyph_order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=850, descent=-180)
    fb.setupNameTable({
        "familyName": "Carved Marker", "styleName": "Regular", "fullName": "Carved Marker Regular",
        "uniqueFontIdentifier": "CarvedMarker-Regular-2026", "psName": "CarvedMarker-Regular",
        "designer": "Original font generated for this project", "description": "An original irregular, hand-carved display typeface.",
        "licenseDescription": "Free for personal and project use. No warranty.",
    })
    fb.setupOS2(sTypoAscender=850, sTypoDescender=-180, usWinAscent=850, usWinDescent=180)
    fb.setupPost(italicAngle=0)
    fb.setupMaxp()
    fb.save(FONT_FILE)
    make_proof()
    print(FONT_FILE)


def make_proof():
    """Render a quick specimen with a carved-sign colour treatment."""
    from PIL import Image, ImageDraw, ImageFont

    image = Image.new("RGB", (1500, 660), "#8f6b45")
    draw = ImageDraw.Draw(image)
    # Subtle horizontal grain is only for the proof, not embedded in the TTF.
    for y in range(0, 660, 7):
        draw.line((0, y, 1500, y + 14), fill="#83603f", width=2)
    font = ImageFont.truetype(str(FONT_FILE), 104)
    compact_font = ImageFont.truetype(str(FONT_FILE), 76)
    title = ImageFont.truetype(str(FONT_FILE), 50)
    lines = ["BROWN DOGS", "JUMP PAST 25", "BLESSED ARE THOSE"]
    y = 100
    for line_number, line in enumerate(lines):
        line_font = compact_font if line_number == 2 else font
        box = draw.textbbox((0, 0), line, font=line_font)
        x = (1500 - (box[2] - box[0])) // 2
        draw.text((x + 4, y + 5), line, font=line_font, fill="#b38a5d")
        draw.text((x, y), line, font=line_font, fill="#2d2118")
        y += 160
    draw.text((572, 575), "CARVED MARKER", font=title, fill="#392719")
    image.save(PROOF_FILE)


if __name__ == "__main__":
    build()
