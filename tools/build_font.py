"""Check or rebuild the small fallback font used by the game and monitor."""

import argparse
import re
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src/rally-han.woff2"
HAN = re.compile(r"[\u3000-\u303F\u4E00-\u9FFF\uFF01-\uFF60]")


def required_chars():
    files = [ROOT / "index.html", ROOT / "monitor/index.html"]
    for folder in ("src", "server", "monitor"):
        files.extend((ROOT / folder).glob("*.js"))
    return {ord(ch) for path in files for ch in HAN.findall(path.read_text(encoding="utf8"))}


def check_missing(missing):
    if missing:
        raise SystemExit("Missing glyphs: " + "".join(map(chr, sorted(missing))))


def build(source, missing):
    license_path = source / "LICENSE"
    if not license_path.is_file():
        raise SystemExit("Install @fontsource-variable/noto-sans-sc as described in docs/development.md")
    glyphs = {".notdef": TTGlyphPen(None).glyph()}
    metrics = {".notdef": (1000, 0)}
    cmap = {}
    for path in sorted((source / "files").glob("*-normal.woff2")):
        with TTFont(path) as font:
            original = font.getBestCmap()
            found = missing.intersection(original)
            if not found:
                continue
            if font["head"].unitsPerEm != 1000:
                raise ValueError(f"Unexpected units per em in {path}")
            glyph_set = font.getGlyphSet(location={"wght": 610})
            for cp in sorted(found):
                name = f"uni{cp:04X}"
                glyph = glyph_set[original[cp]]
                pen = TTGlyphPen(glyph_set)
                glyph.draw(pen)
                outline = pen.glyph()
                if outline.isComposite():
                    raise ValueError(f"Unexpected composite glyph {name}")
                outline.recalcBounds(font["glyf"])
                cmap[cp] = name
                metrics[name] = (round(glyph.width), outline.xMin)
                glyphs[name] = outline
            missing -= found
        if not missing:
            break
    check_missing(missing)

    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=955, descent=-245)
    fb.setupNameTable({
        "familyName": "Rally Han",
        "styleName": "Regular",
        "fullName": "Rally Han Regular",
        "psName": "RallyHan-Regular",
        "copyright": "Google Inc. - subset of Noto Sans SC for Rally Rush",
        "licenseDescription": license_path.read_text(encoding="utf8"),
    })
    fb.setupOS2(sTypoAscender=880, sTypoDescender=-120, usWinAscent=1120, usWinDescent=288)
    fb.setupPost()
    fb.font.flavor = "woff2"
    fb.save(OUTPUT)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check existing font coverage without writing")
    parser.add_argument("--source", type=Path,
                        default=ROOT / ".artifacts/fonts/node_modules/@fontsource-variable/noto-sans-sc")
    args = parser.parse_args()
    chars = required_chars()
    if not args.check:
        build(args.source, chars.copy())
    with TTFont(OUTPUT) as font:
        check_missing(chars.difference(font.getBestCmap()))
    print(f"Covered all {len(chars)} required characters")
