"""Fit custom vector lettering onto the board without hiding its flag centre."""
from copy import deepcopy
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "generated-artifacts/jamaican-ludi-store"
NS = "{http://www.w3.org/2000/svg}"
ET.register_namespace("", NS[1:-1])
previous = ET.parse(OUT / "jamaican-ludi-two-dice-bevelled-logo.svg").getroot()
wordmark = ET.parse(OUT / "custom-jamaican-ludi-wordmark.svg").getroot()
groups = previous.findall(NS + "g")
if len(groups) != 3:
    raise ValueError("Expected a board and two dice in the previous artwork.")
board = deepcopy(groups[0])
dice = []
for group, x, y, angle in [(groups[1], 652, 128, -12), (groups[2], 767, 225, 12)]:
    die = deepcopy(group)
    die.set("transform", f"rotate({angle} 67 67)")
    dice.append(
        f'<g transform="translate({x} {y}) scale(.78)">'
        + ET.tostring(die, encoding="unicode") + "</g>"
    )
wordmark.set("x", "152")
wordmark.set("y", "513")
wordmark.set("width", "720")
wordmark.set("height", "377")
wordmark.set("viewBox", "18 125 478 250")
wordmark.set("preserveAspectRatio", "xMidYMid meet")
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<title>Jamaican Ludi — refined custom lettering</title>
<desc>A traditional Jamaican Ludi board with two ivory dice in the upper-right corner and a compact custom-lettered name over the lower half, revealing more of the central flag.</desc>
{ET.tostring(previous.find(NS + "defs"), encoding="unicode")}
<rect width="1024" height="1024" fill="#f4f1e8"/>
{ET.tostring(board, encoding="unicode")}
{"".join(dice)}
{ET.tostring(wordmark, encoding="unicode")}
</svg>"""
target = OUT / "jamaican-ludi-refined-lettering-logo.svg"
target.write_text(svg)
for size in [1024, 512]:
    subprocess.run(
        ["magick", "-background", "#f4f1e8", str(target), "-resize", f"{size}x{size}",
         "-alpha", "off", "-colorspace", "sRGB", "-depth", "8",
         f"PNG24:{OUT / f'jamaican-ludi-refined-lettering-logo-{size}.png'}"],
        check=True,
    )
print("Created the refined logo with custom vector lettering.")
