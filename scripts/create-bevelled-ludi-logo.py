"""Add two dice and an overlaid bevelled wordmark to the authentic board."""
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "generated-artifacts/jamaican-ludi-store"
ET.register_namespace("", "http://www.w3.org/2000/svg")
source = ET.parse(OUT / "jamaican-ludi-authentic-modern-logo.svg").getroot()
board = source.find("{http://www.w3.org/2000/svg}g")
if board is None:
    raise ValueError("The source board artwork is missing.")
board.set("transform", "translate(92 60) scale(1.1666667)")
board_svg = ET.tostring(board, encoding="unicode")


def wordmark(label, y, size, gradient):
    common = (f'x="512" text-anchor="middle" font-family="DejaVu Sans, sans-serif" '
              f'font-size="{size}" font-weight="700" stroke-linejoin="round"')
    return (
        f'<text {common} y="{y+12}" fill="#092f22" stroke="#092f22" stroke-width="17">{label}</text>'
        f'<text {common} y="{y+6}" fill="#9a651f" stroke="#123e2d" stroke-width="13">{label}</text>'
        f'<text {common} y="{y}" fill="url(#{gradient})" stroke="#0d3829" stroke-width="11">{label}</text>'
        f'<text {common} y="{y}" fill="url(#{gradient})" stroke="#fff2b8" stroke-width="1.3">{label}</text>'
    )


def die(x, y, angle, six=False):
    pips = [(35, 35), (99, 35), (35, 99), (99, 99)]
    pips += [(35, 67), (99, 67)] if six else [(67, 67)]
    circles = "".join(f'<circle cx="{px}" cy="{py}" r="9" fill="#123e2f"/>' for px, py in pips)
    return (
        f'<g transform="translate({x} {y}) rotate({angle} 67 67)">'
        '<rect x="2" y="12" width="134" height="134" rx="24" fill="#173d2d" opacity=".65"/>'
        '<rect x="0" y="7" width="134" height="134" rx="24" fill="#b18a44" stroke="#143c2d" stroke-width="3"/>'
        '<rect x="0" y="0" width="134" height="134" rx="24" fill="url(#ivory)" stroke="#fff6d6" stroke-width="3"/>'
        f'{circles}</g>'
    )


svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<title>Jamaican Ludi — board, two dice and bevelled lettering</title>
<desc>A traditional painted Jamaican Ludi board with the name raised over the centre and two ivory dice below the lettering.</desc>
<defs>
<linearGradient id="cream" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
<stop offset="0" stop-color="#fffdf0"/><stop offset=".46" stop-color="#fff4c9"/>
<stop offset=".52" stop-color="#e9c772"/><stop offset="1" stop-color="#fff0b9"/>
</linearGradient>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
<stop offset="0" stop-color="#fff4ad"/><stop offset=".4" stop-color="#ffdd61"/>
<stop offset=".51" stop-color="#d59c28"/><stop offset="1" stop-color="#f7ce53"/>
</linearGradient>
<linearGradient id="ivory" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
<stop offset="0" stop-color="#fffef4"/><stop offset=".6" stop-color="#fff5db"/>
<stop offset="1" stop-color="#e9d9a5"/>
</linearGradient>
</defs>
<rect width="1024" height="1024" fill="#f4f1e8"/>
{board_svg}
{wordmark("Jamaican", 427, 126, "cream")}
{wordmark("Ludi", 608, 192, "gold")}
{die(354, 722, -12)}
{die(533, 722, 12, six=True)}
</svg>"""
target = OUT / "jamaican-ludi-two-dice-bevelled-logo.svg"
target.write_text(svg)
for size in [1024, 512]:
    subprocess.run(
        ["magick", "-background", "#f4f1e8", str(target), "-resize", f"{size}x{size}",
         "-alpha", "off", "-colorspace", "sRGB", "-depth", "8",
         f"PNG24:{OUT / f'jamaican-ludi-two-dice-bevelled-logo-{size}.png'}"],
        check=True,
    )
print("Created the two-dice logo with overlaid bevelled lettering.")
