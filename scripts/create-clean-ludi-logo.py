"""Compose the clean board emblem and the Jamaican Ludi wordmark."""
from pathlib import Path
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "generated-artifacts/jamaican-ludi-store"
symbol = ET.parse(OUT / "clean-modern-board-symbol.svg").getroot()
ET.register_namespace("", "http://www.w3.org/2000/svg")
symbol.set("x", "112")
symbol.set("y", "-5")
symbol.set("width", "800")
symbol.set("height", "800")
symbol_markup = ET.tostring(symbol, encoding="unicode")

svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<title>Jamaican Ludi — clean modern logo</title>
<desc>A simplified painted Ludi board with flat counters and a Jamaican flag centre, above the name Jamaican Ludi.</desc>
<rect width="1024" height="1024" fill="#f4f1e8"/>
{symbol_markup}
<g fill="#123f30" font-family="DejaVu Sans, sans-serif" font-weight="700" text-anchor="middle">
<text x="512" y="824" font-size="77" letter-spacing="1">Jamaican</text>
<text x="512" y="957" font-size="136" letter-spacing="-3">Ludi</text>
</g>
</svg>
"""
source = OUT / "jamaican-ludi-clean-modern-logo.svg"
source.write_text(svg)
for size in [1024, 512]:
    subprocess.run(
        ["magick", "-background", "#f4f1e8", str(source), "-resize", f"{size}x{size}",
         "-alpha", "off", "-colorspace", "sRGB", "-depth", "8",
         f"PNG24:{OUT / f'jamaican-ludi-clean-modern-logo-{size}.png'}"],
        check=True,
    )
print("Created clean modern logo in editable SVG and opaque PNG formats.")
