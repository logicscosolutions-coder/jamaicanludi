"""Draw a reference-inspired Jamaican Ludi board for the modern logo."""
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "generated-artifacts/jamaican-ludi-store"
C = {"green": "#128256", "red": "#e34b3e", "gold": "#f3c548", "black": "#142d23"}
U = 680 / 18
parts = []


def rect(x, y, width, height, fill, stroke="#183f30", sw=1.6, radius=0):
    return (f'<rect x="{x:.3f}" y="{y:.3f}" width="{width:.3f}" height="{height:.3f}" '
            f'rx="{radius}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"/>')


# A continuous frame and four full-sized corner yards, not separated app tiles.
parts.append(rect(0, 8, 720, 712, "#173e30", sw=0, radius=14))
parts.append(rect(0, 0, 720, 712, "#246a4e", sw=0, radius=14))
parts.append(rect(12, 12, 696, 696, C["gold"], sw=0, radius=5))
parts.append(rect(20, 20, 680, 680, C["black"], sw=0))
for gx, gy, color in [(0, 0, "green"), (12, 0, "red"),
                       (12, 12, "green"), (0, 12, "red")]:
    parts.append(rect(20 + gx * U, 20 + gy * U, 6 * U, 6 * U, C[color]))

# The photos' distinctive long painted bars, with coloured square tracks at
# either side, are preserved. This is decorative artwork, not game geometry.
bands = ["red", "green", "gold", "red", "green", "gold"]
left = ["gold", "green", "red", "gold", "green", "red"]
right = ["green", "red", "gold", "green", "red", "gold"]
for angle in [0, 90, 180, 270]:
    parts.append(f'<g transform="rotate({angle} 360 360)">')
    for i in range(6):
        y = 20 + i * U
        parts.append(rect(20 + 6 * U, y, U, U, C[left[i]]))
        parts.append(rect(20 + 7 * U, y, 4 * U, U, C[bands[i]]))
        parts.append(rect(20 + 11 * U, y, U, U, C[right[i]]))
    parts.append("</g>")

a, b = 20 + 6 * U, 20 + 12 * U
parts.append(rect(a, a, b-a, b-a, "#14251f", sw=0))
parts.append(f'<path d="M{a} {a}H{b}L360 360Z M{a} {b}H{b}L360 360Z" fill="{C["green"]}"/>')
parts.append(f'<path d="M{a} {a}L{b} {b}M{b} {a}L{a} {b}" stroke="{C["gold"]}" stroke-width="15"/>')
parts.append(rect(a, a, b-a, b-a, "none", C["black"], 1.6))

# Small, flat wooden-style discs; never tall chess-like pawns.
for x, y, color in [(124, 124, "gold"), (596, 124, "black"),
                     (596, 596, "red"), (124, 596, "green")]:
    parts.append(f'<circle cx="{x}" cy="{y+3}" r="18" fill="#102d22"/>')
    parts.append(f'<circle cx="{x}" cy="{y}" r="18" fill="{C[color]}" stroke="#f5e8b3" stroke-width="1.8"/>')
    parts.append(f'<circle cx="{x}" cy="{y}" r="12" fill="none" stroke="#f5e8b3" stroke-width="0.8"/>')

board = "".join(parts)
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<title>Jamaican Ludi — authentic board, modern logo</title>
<desc>A continuous framed Jamaican Ludi board with broad painted strips, coloured edge squares, large corner yards, flat counters, and a Jamaican flag centre.</desc>
<rect width="1024" height="1024" fill="#f4f1e8"/>
<g transform="translate(152 34)">{board}</g>
<g fill="#123f30" font-family="DejaVu Sans, sans-serif" font-weight="700" text-anchor="middle">
<text x="512" y="842" font-size="77" letter-spacing="1">Jamaican</text>
<text x="512" y="967" font-size="126" letter-spacing="-3">Ludi</text>
</g>
</svg>"""
OUT.mkdir(parents=True, exist_ok=True)
source = OUT / "jamaican-ludi-authentic-modern-logo.svg"
source.write_text(svg)
for size in [1024, 512]:
    subprocess.run(
        ["magick", "-background", "#f4f1e8", str(source), "-resize", f"{size}x{size}",
         "-alpha", "off", "-colorspace", "sRGB", "-depth", "8",
         f"PNG24:{OUT / f'jamaican-ludi-authentic-modern-logo-{size}.png'}"],
        check=True,
    )
print("Created the authentic-board logo in SVG and PNG.")
