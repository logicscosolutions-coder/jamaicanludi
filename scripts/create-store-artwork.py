"""Create review artwork from captured app previews; not native submission screenshots."""
import base64
import html
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "generated-artifacts/jamaican-ludi-store"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
W, H = 1179, 2556


def run(*args):
    subprocess.run(["magick", *map(str, args)], check=True)


def text(x, y, value, size=40, color="#f5f1e5", bold=False):
    return (
        f'<text x="{x}" y="{y}" font-family="DejaVu Sans" '
        f'font-weight="{700 if bold else 400}" font-size="{size}" '
        f'fill="{color}">{html.escape(value)}</text>'
    )


def image(path, x, y, width, height):
    data = base64.b64encode(path.read_bytes()).decode()
    return (
        f'<image x="{x}" y="{y}" width="{width}" height="{height}" '
        f'href="data:image/png;base64,{data}"/>'
    )


def background(light=False):
    bg, stroke = ("#f4f0e5", "#d9d5bd") if light else ("#092d25", "#245044")
    return (
        f'<rect width="{W}" height="{H}" fill="{bg}"/>'
        f'<path d="M-300 1900L1480 650M-300 2250L1480 1000" '
        f'stroke="{stroke}" stroke-width="2" fill="none"/>'
        f'<circle cx="1120" cy="1820" r="640" stroke="{stroke}" '
        'stroke-width="2" fill="none"/>'
    )


def brand(light=False):
    color = "#153e31" if light else "#f5f1e5"
    return image(OUT / "icon-1024.png", 88, 96, 84, 84) + text(
        198, 150, "JAMAICAN LUDI", 34, color, True
    )


def footer(light=False):
    color = "#5b6e61" if light else "#b8c9b9"
    return (
        text(88, 2440, "DESIGN PREVIEW  /  NOT A NATIVE SCREENSHOT", 25, color, True)
        + text(88, 2488, "Final iPhone captures required before App Store submission.", 25, color)
    )


def render(filename, body):
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" '
        f'viewBox="0 0 {W} {H}">{body}</svg>'
    )
    source = OUT / (filename + ".svg")
    source.write_text(svg)
    run("-background", "none", source, "-alpha", "off", "-colorspace", "sRGB",
        "-depth", "8", f"PNG24:{OUT / (filename + '.png')}")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    run(ROOT / "artifacts/ludi-mobile/assets/images/icon.png", "-resize", "1024x1024^", "-gravity", "center",
        "-extent", "1024x1024", "-alpha", "off", "-colorspace", "sRGB",
        "-depth", "8", f"PNG24:{OUT / 'icon-1024.png'}")
    home = OUT / "captures/native-home-reference.jpg"
    play = OUT / "captures/web-gameplay-reference.jpg"
    run(home, "-crop", "366x366+18+365", "+repage", OUT / "board-detail.png")
    run(home, "-resize", "710x1544!", OUT / "home-screen.png")
    run(play, "-crop", "377x98+13+550", "+repage", OUT / "dice-detail.png")

    body = background() + brand()
    body += text(88, 314, "THE FAMILY TABLE, REIMAGINED", 29, "#e8be53", True)
    body += text(80, 468, "Good times.", 115, bold=True)
    body += text(80, 602, "Great game.", 115, "#e8be53", True)
    body += text(88, 704, "Bring Jamaican Ludi to your phone.", 43, "#cedace")
    body += '<rect x="108" y="840" width="970" height="970" rx="84" fill="#061e19"/>'
    body += image(OUT / "board-detail.png", 78, 802, 1024, 1024)
    body += text(88, 1980, "YOUR CORNER. YOUR PEOPLE.", 38, "#e8be53", True)
    body += text(88, 2070, "Private rooms for 2–6 players.", 46, bold=True)
    body += text(88, 2150, "Four seats by default. Invite by code or link.", 35, "#cedace")
    body += text(88, 2268, "01  /  PLAY TOGETHER", 29, "#e8be53", True)
    render("01-play-together-DRAFT", body + footer())

    body = background(True) + brand(True)
    body += text(88, 320, "A LITTLE FRIENDLY COMPETITION", 28, "#17694d", True)
    body += text(80, 464, "Pull up", 120, "#123c2f", True)
    body += text(80, 600, "a seat.", 120, "#123c2f", True)
    body += text(88, 694, "Name your corner. Make it your own.", 41, "#52675a")
    body += '<rect x="213" y="776" width="758" height="1592" rx="104" fill="#c7cebc"/>'
    body += '<rect x="201" y="756" width="758" height="1592" rx="104" fill="#112d25"/>'
    body += image(OUT / "home-screen.png", 225, 780, 710, 1544)
    body += text(88, 2401, "02  /  MAKE YOURSELF AT HOME", 27, "#17694d", True)
    render("02-your-corner-DRAFT", body + footer(True))

    body = background() + brand()
    body += text(88, 318, "THE MOVES YOU KNOW AND LOVE", 29, "#e8be53", True)
    body += text(80, 466, "Born. Kill.", 111, bold=True)
    body += text(80, 602, "Block. Heaven.", 101, "#e8be53", True)
    body += text(88, 708, "Roll your six. Start your journey.", 43, "#cedace")
    body += image(OUT / "board-detail.png", 78, 800, 1024, 1024)
    body += image(OUT / "dice-detail.png", 100, 1855, 979, 254)
    body += text(88, 2215, "Practice solo with optional computers.", 41, bold=True)
    body += text(88, 2300, "03  /  GET READY FOR YOUR NEXT TABLE", 27, "#e8be53", True)
    render("03-born-kill-block-heaven-DRAFT", body + footer())

    thumbs = []
    for name in ["01-play-together-DRAFT", "02-your-corner-DRAFT", "03-born-kill-block-heaven-DRAFT"]:
        thumb = OUT / (name + "-thumb.png")
        run(OUT / (name + ".png"), "-resize", "354x768", thumb)
        thumbs.append(thumb)
    run(*thumbs, "+append", OUT / "preview-gallery.png")
    (OUT / "README.txt").write_text(
        "JAMAICAN LUDI — STORE ARTWORK REVIEW PACK\n\n"
        "icon-1024.png: approved opaque RGB 1024×1024 PNG icon, no pre-rounded outer corners.\n"
        "01/02/03 DRAFT images: opaque RGB 1179×2556 PNG promotional layout concepts.\n"
        "preview-gallery.png: quick side-by-side review sheet.\n\n"
        "IMPORTANT: These are design drafts, NOT native iPhone screenshots. They use actual "
        "browser-rendered app previews (native companion home and web practice). The board "
        "is the app's labelled sample preview, not an actual multiplayer session. Replace "
        "the reference imagery with screenshots from the final native iPhone build, check "
        "that all features and appearance match that build, and remove draft labels only "
        "after verification. Do not upload this draft set as final screenshots.\n\n"
        "The approved icon is applied to the mobile app source, website branding and these "
        "promotional headers. Existing installed native apps need a new native build before "
        "their launcher icon changes. No app submission or publication was performed. "
        "No ratings, store badges or availability claims are used.\n\n"
        "Apple screenshot dimensions source:\n"
        "https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications\n"
    )
    print("Created icon, three review concepts, and a preview gallery in", OUT)


if __name__ == "__main__":
    main()
