"""Build the Fearless logo SVG masters in docs/brand/logo/ from constructed geometry.

The symbol is two corner chevrons, ours (blue) and theirs (orange), cut on one diagonal.
The wordmark is drawn from squared capitals slanted 12 degrees, so no font licence is involved.
Run: python scripts/build_logo.py
"""
import math
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "docs" / "brand" / "logo"

BLUE, ORANGE = "#4493f8", "#f0883e"            # app palette, for dark backgrounds
BLUE_DEEP, ORANGE_DEEP = "#1f6fd6", "#c4561a"  # light backgrounds: at least 4.4:1 against white
INK, PAPER = "#0a0a0a", "#f2f2f3"
CAP_HEIGHT = 112
SLANT = math.tan(math.radians(12))
SYMBOL_MIN, SYMBOL_MAX = 40, 216  # ink extent of the standard symbol on its 256 canvas


def letters(c):
    """Squared heavy capitals on a 112-unit cap height with 24-unit strokes; c is the top-left 45-degree cut."""
    def top_left(rest):
        return [(c, 0)] + rest + [(0, c)]

    a = max(c, 20)
    return {
        "F": (72, [top_left([(72, 0), (72, 24), (24, 24), (24, 44), (60, 44), (60, 68), (24, 68), (24, 112), (0, 112)])]),
        "E": (72, [top_left([(72, 0), (72, 24), (24, 24), (24, 44), (64, 44), (64, 68), (24, 68), (24, 88),
                             (72, 88), (72, 112), (0, 112)])]),
        "L": (68, [top_left([(24, 0), (24, 88), (68, 88), (68, 112), (0, 112)])]),
        "A": (72, [[(a, 0), (72 - a, 0), (72, a), (72, 112), (48, 112), (48, 80), (24, 80), (24, 112), (0, 112), (0, a)],
                   [(24, 28), (48, 28), (48, 56), (24, 56)]]),
        "R": (76, [top_left([(72, 0), (72, 64), (58, 64), (76, 112), (50, 112), (32, 64), (24, 64), (24, 112), (0, 112)]),
                   [(24, 24), (48, 24), (48, 40), (24, 40)]]),
        "S": (72, [top_left([(72, 0), (72, 24), (24, 24), (24, 44), (72, 44), (72, 112), (0, 112), (0, 88),
                             (48, 88), (48, 68), (0, 68)])]),
        "I": (24, [top_left([(24, 0), (24, 112), (0, 112)])]),
        "P": (72, [top_left([(72, 0), (72, 68), (24, 68), (24, 112), (0, 112)]), [(24, 24), (48, 24), (48, 44), (24, 44)]]),
        "N": (76, [top_left([(24, 0), (52, 56), (52, 0), (76, 0), (76, 112), (52, 112), (24, 56), (24, 112), (0, 112)])]),
        " ": (40, []),
    }


def fmt(points):
    return "M" + " L".join(f"{x:.2f} {y:.2f}" for x, y in points) + " Z"


def symbol(margin=40, arm=46, tip=234, blue=BLUE, orange=ORANGE, ox=0.0, oy=0.0):
    """Ours is a corner chevron whose arm tips are cut on the line x + y = tip; theirs is ours turned 180 degrees."""
    m, t = margin, arm
    ours = [(m, m), (tip - m, m), (tip - m - t, m + t), (m + t, m + t), (m + t, tip - m - t), (m, tip - m)]
    theirs = [(256 - x, 256 - y) for x, y in ours]
    move = lambda pts: [(ox + x, oy + y) for x, y in pts]
    return f'<path fill="{blue}" d="{fmt(move(ours))}"/><path fill="{orange}" d="{fmt(move(theirs))}"/>'


def word(text, x, y, scale, track, cut=0):
    glyphs, paths, cursor = letters(cut), [], x
    for ch in text:
        width, polygons = glyphs[ch]
        for polygon in polygons:
            paths.append(fmt([(cursor + (px + (CAP_HEIGHT - py) * SLANT) * scale, y + py * scale) for px, py in polygon]))
        cursor += (width + track) * scale
    return " ".join(paths), cursor - x - track * scale + CAP_HEIGHT * SLANT * scale


def name_block(x, y, ink, main=0.62, sub=0.22, gap=18):
    """FEARLESS above SERIES PLANNER; returns the SVG path, width and height."""
    d1, w1 = word("FEARLESS", x, y, main, 14, cut=16)
    d2, w2 = word("SERIES PLANNER", x, y + CAP_HEIGHT * main + gap, sub, 22)
    return f'<path fill="{ink}" fill-rule="evenodd" d="{d1} {d2}"/>', max(w1, w2), CAP_HEIGHT * main + gap + CAP_HEIGHT * sub


def write(name, width, height, body):
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / name).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:.1f} {height:.1f}" '
        f'width="{width:.0f}" height="{height:.0f}"><title>Fearless Series Planner logo</title>{body}</svg>\n')


def main():
    size = SYMBOL_MAX - SYMBOL_MIN
    clear = 46  # one arm width: the gap between symbol and name, and the minimum clear space
    for tone, (blue, orange, ink) in {"light": (BLUE_DEEP, ORANGE_DEEP, INK), "dark": (BLUE, ORANGE, PAPER)}.items():
        write(f"fearless-symbol-{tone}.svg", 256, 256, symbol(blue=blue, orange=orange))
        # Small-size cut: heavier arms and less margin so the cut and the centre hole survive at 16 px.
        write(f"fearless-symbol-small-{tone}.svg", 256, 256, symbol(margin=20, arm=62, tip=232, blue=blue, orange=orange))

        _, width, height = name_block(0, 0, ink)
        block, _, _ = name_block(size + clear, (size - height) / 2, ink)
        write(f"fearless-horizontal-{tone}.svg", size + clear + width, size,
              symbol(blue=blue, orange=orange, ox=-SYMBOL_MIN, oy=-SYMBOL_MIN) + block)

        _, width, height = name_block(0, 0, ink, main=0.8, sub=0.28, gap=22)
        full = max(width, size)
        block, _, _ = name_block((full - width) / 2, size + clear, ink, main=0.8, sub=0.28, gap=22)
        write(f"fearless-stacked-{tone}.svg", full, size + clear + height,
              symbol(blue=blue, orange=orange, ox=(full - size) / 2 - SYMBOL_MIN, oy=-SYMBOL_MIN) + block)

        block, width, height = name_block(0, 0, ink)
        write(f"fearless-wordmark-{tone}.svg", width, height, block)
    print(f"Wrote logo masters to {OUT}")


if __name__ == "__main__":
    main()
