"""Create Apple header/search artwork from the approved Jamaican Ludi artwork."""

from copy import deepcopy
from pathlib import Path
import json
import struct
import subprocess
import xml.etree.ElementTree as ET
import zipfile


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "generated-artifacts/jamaican-ludi-apple-creative"
SOURCE = ROOT / "artifacts/loodie/public/logo.svg"
SVG_NS = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG_NS)
SPECS = (
    {
        "name": "jamaican-ludi-header-3840x1646",
        "size": (3840, 1646),
        "safe": (1097, 493, 1646, 661),
        "board": (1172, 502, 590, 590),
        "wordmark": (1802, 552, 870, 455),
        "tagline": (1840, 1094, 28),
    },
    {
        "name": "jamaican-ludi-search-result-3840x2560",
        "size": (3840, 2560),
        "safe": (836, 765, 2168, 1030),
        "board": (877, 801, 960, 960),
        "wordmark": (1900, 1005, 1040, 544),
        "tagline": (1936, 1650, 34),
    },
)


def element(tag, **attributes):
    return ET.Element(
        f"{{{SVG_NS}}}{tag}",
        {name.replace("_", "-"): str(value) for name, value in attributes.items()},
    )


def board_art(original, x, y, width, height):
    # Reuse exact approved board paths and both dice, without the icon's square
    # background or overlapping wordmark. Canonical app icon stays untouched.
    art = element("svg", x=x, y=y, width=width, height=height, viewBox="70 45 890 805")
    for node in original:
        if node.tag == f"{{{SVG_NS}}}defs" or node.tag == f"{{{SVG_NS}}}g":
            art.append(deepcopy(node))
    return art


def wordmark_art(original, x, y, width, height):
    # The approved lettering is all vector paths, avoiding font substitutions.
    art = deepcopy(next(node for node in original if node.tag == f"{{{SVG_NS}}}svg"))
    art.attrib.update(x=str(x), y=str(y), width=str(width), height=str(height))
    return art


def compose(spec, original):
    width, height = spec["size"]
    center_y = height // 2
    root = ET.fromstring(
        f'<svg xmlns="{SVG_NS}" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}">'
        '<defs>'
        '<radialGradient id="creative-glow" cx=".51" cy=".43" r=".72">'
        '<stop offset="0" stop-color="#176b4a"/>'
        '<stop offset=".48" stop-color="#0b3e30"/>'
        '<stop offset="1" stop-color="#041e19"/>'
        '</radialGradient>'
        '<linearGradient id="creative-gold" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#ffe19a" stop-opacity=".02"/>'
        '<stop offset=".5" stop-color="#d7ad49" stop-opacity=".55"/>'
        '<stop offset="1" stop-color="#b88625" stop-opacity=".04"/>'
        '</linearGradient>'
        '</defs>'
        '<rect width="100%" height="100%" fill="url(#creative-glow)"/>'
        f'<path d="M-500 {center_y+930} L1200 -480 M2530 {height+400} '
        f'L4300 {center_y-1100}" fill="none" stroke="#1a5a43" stroke-width="320"/>'
        f'<path d="M-500 {center_y+930} L1200 -480 M2530 {height+400} '
        f'L4300 {center_y-1100}" fill="none" stroke="url(#creative-gold)" stroke-width="11"/>'
        f'<circle cx="1920" cy="{center_y}" r="1510" fill="none" '
        'stroke="#dabb69" stroke-opacity=".11" stroke-width="2"/>'
        f'<circle cx="1920" cy="{center_y}" r="1440" fill="none" '
        'stroke="#dabb69" stroke-opacity=".05" stroke-width="2"/>'
        '</svg>'
    )
    # Auxiliary board-inspired tilework remains outside the essential art safe
    # area, so devices may crop it without losing the name, board or dice.
    tiles = element("g", opacity=".14", transform=f"translate(0 {center_y-500})")
    colors = ("#f0cf6b", "#278358", "#d85f4f", "#0b211a")
    for side, start in enumerate((-115, 3250)):
        for row in range(8):
            for column in range(5):
                tiles.append(element(
                    "rect", x=start + column * 135, y=row * 135,
                    width=119, height=119, rx=13,
                    fill=colors[(row + column + side) % len(colors)],
                    transform=f"rotate(-14 {start+270} 500)",
                ))
    root.append(tiles)
    # A restrained lower shadow grounds the illustration without inventing UI.
    bx, by, bw, bh = spec["board"]
    root.append(element(
        "ellipse", cx=bx + bw / 2, cy=by + bh - 20,
        rx=bw * .41, ry=20, fill="#00130e", opacity=".32",
    ))
    root.append(board_art(original, *spec["board"]))
    root.append(wordmark_art(original, *spec["wordmark"]))
    tx, ty, font_size = spec["tagline"]
    tagline = element(
        "text", x=tx, y=ty, fill="#ecdcaa", font_size=font_size,
        font_family="DejaVu Sans", font_weight="bold", letter_spacing="5",
    )
    tagline.text = "YOUR CORNER. YOUR PEOPLE."
    root.append(tagline)
    return root


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    original = ET.parse(SOURCE).getroot()
    manifest = []
    pngs = []
    for spec in SPECS:
        x, y, sw, sh = spec["safe"]
        for subject in ("board", "wordmark"):
            ax, ay, aw, ah = spec[subject]
            assert x <= ax and y <= ay
            assert ax + aw <= x + sw and ay + ah <= y + sh
        svg = OUT / (spec["name"] + ".svg")
        png = svg.with_suffix(".png")
        ET.ElementTree(compose(spec, original)).write(
            svg, encoding="utf-8", xml_declaration=True
        )
        subprocess.run([
            "magick", "-background", "#06271e", str(svg),
            "-alpha", "remove", "-alpha", "off", "-colorspace", "sRGB",
            "-strip", f"PNG24:{png}",
        ], check=True)
        data = png.read_bytes()
        width, height, depth, color_type = struct.unpack(">IIBB", data[16:26])
        assert (width, height) == spec["size"]
        assert depth == 8 and color_type == 2
        subprocess.run(["magick", "identify", "-regard-warnings", str(png)], check=True)
        manifest.append({
            "file": png.name, "width": width, "height": height,
            "format": "PNG", "color": "sRGB, 8-bit RGB, no alpha",
            "safe_area": dict(zip(("x", "y", "width", "height"), spec["safe"])),
        })
        pngs.append(png)

    readme = OUT / "UPLOAD-INSTRUCTIONS.txt"
    readme.write_text(
        "JAMAICAN LUDI — APPLE CREATIVE ASSETS\n\n"
        "Product page header:\n"
        "jamaican-ludi-header-3840x1646.png\n"
        "3840 x 1646 pixels, opaque RGB PNG.\n\n"
        "Search results creative image:\n"
        "jamaican-ludi-search-result-3840x2560.png\n"
        "3840 x 2560 pixels, opaque RGB PNG (3:2).\n\n"
        "These are brand illustrations for Apple's CREATIVE ASSET placements,\n"
        "not portrait screenshots, app-preview videos, or a replacement app icon.\n"
        "Upload each file to its corresponding header/search-results placement.\n"
        "Use the actual file download, not a saved thumbnail or contact sheet.\n"
        "The board, two dice and lettering reuse the approved vector artwork.\n"
        "Essential artwork is within Apple's placement-specific safe areas.\n"
        "Preview crops in App Store Connect before submitting for Apple's review.\n"
        "No upload, submission, publishing or native app changes were performed.\n\n"
        "Apple specifications:\n"
        "https://developer.apple.com/help/app-store-connect/reference/"
        "app-information/creative-assets-specifications\n",
        encoding="utf-8",
    )
    manifest_file = OUT / "creative-asset-specifications.json"
    manifest_file.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    archive = OUT / "jamaican-ludi-apple-header-and-search.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        for path in [*pngs, readme, manifest_file]:
            bundle.write(path, path.name)
    with zipfile.ZipFile(archive) as bundle:
        assert bundle.testzip() is None
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
