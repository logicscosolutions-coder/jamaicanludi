"""Package approved branding and clearly labeled promotional references for review.

This creates listing materials only, never an Android binary or a store submission.
Requires ImageMagick; no additional Python packages.
"""
from pathlib import Path
import json
import struct
import subprocess
import zipfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "generated-artifacts/jamaican-ludi-google-play"
SOURCE = ROOT / "generated-artifacts/jamaican-ludi-store"
DESIGNS = [
    ("01-play-together-DRAFT", "#092d25"),
    ("02-your-corner-DRAFT", "#f4f0e5"),
    ("03-born-kill-block-heaven-DRAFT", "#092d25"),
]
TITLE = "Jamaican Ludi"
SHORT = "Play Jamaican Ludi with friends, optional CPUs, and your own corner."
DESCRIPTION = """Bring the Jamaican Ludi table to your phone.

Create a private room, invite friends with a room code or link, and make your corner your own. Name it after a country, a place, or whatever comes to mind.

YOUR CORNER. YOUR PEOPLE.
Play with 2–6 players, with four seats by default. For a smaller table, the host can add optional computer players before starting, up to four total players. One person with computers can start a game too.

BORN. KILL. BLOCK. HEAVEN.
Everyone starts in base. Roll your own six to born a piece, send opponents back to base with a kill, and form blocks. Complete a lap, follow your own arrow toward Heaven, and finish with an exact count.

PLAY FOR EVERY PLACE
Celebrate first place, then keep the table playing for the remaining rankings.

PLAY AT YOUR PACE
Choose casual untimed games or optional 60-second turns before a private game begins. The host can pause and resume the table.

PRACTICE AND RETURN
Practice solo on your device. Save supported local practice and return later. Online games stay on the server; return on your original device to continue your seat.

TRACK YOUR PROGRESS
Guest play is welcome. With an optional account, keep eligible online records and accomplishments across devices. Work toward wins, move milestones, win streaks, and daily-play goals. The in-game leaderboard offers a separate, optional public-sharing choice for eligible adults.

STAY CONNECTED TO THE GAME
Send optional private feedback to help improve Jamaican Ludi.

Online rooms and account features require an internet connection. Signing in on another device does not transfer an active seat. Accomplishments count eligible online play, not local practice.
"""


def magick(*args):
    subprocess.run(["magick", *map(str, args)], check=True)


def verify_png(path, size, color_type):
    data = path.read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    w, h, depth, kind = struct.unpack(">IIBB", data[16:26])
    assert (w, h) == size and depth == 8 and kind == color_type, (path, w, h, depth, kind)
    magick("identify", "-regard-warnings", path)
    return {"file": str(path.relative_to(OUT)), "width": w, "height": h,
            "bytes": len(data), "format": "PNG", "color": "RGBA" if kind == 6 else "RGB"}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    refs = OUT / "reference-layouts-NOT-FINAL-SCREENSHOTS"
    refs.mkdir(exist_ok=True)
    assert len(TITLE) <= 30 and len(SHORT) <= 80 and len(DESCRIPTION) <= 4000
    manifest = []

    icon = OUT / "app-icon-512x512.png"
    magick(ROOT / "artifacts/ludi-mobile/assets/images/icon.png",
           "-resize", "512x512", "-colorspace", "sRGB", "-alpha", "set",
           "-depth", "8", "-strip", f"PNG32:{icon}")
    item = verify_png(icon, (512, 512), 6)
    assert item["bytes"] <= 1024 * 1024
    item.update(status="Approved logo resized; verify against final Android branding.",
                altText="Jamaican Ludi board logo with two dice and cream-and-gold lettering.")
    manifest.append(item)

    feature = OUT / "feature-graphic-1024x500.png"
    magick(ROOT / "generated-artifacts/jamaican-ludi-apple-creative/jamaican-ludi-header-3840x1646.png",
           "-resize", "1024x500^", "-gravity", "center", "-extent", "1024x500",
           "-alpha", "remove", "-alpha", "off", "-colorspace", "sRGB", "-depth", "8",
           "-strip", f"PNG24:{feature}")
    item = verify_png(feature, (1024, 500), 2)
    item.update(status="Approved promotional header adapted; no availability or rating claims.",
                altText="An illustrated Jamaican Ludi board with two dice beside gold Jamaican Ludi lettering on a green background.")
    manifest.append(item)

    thumbs = []
    for name, background in DESIGNS:
        svg = (SOURCE / f"{name}.svg").read_text()
        assert "Final iPhone captures required before App Store submission." in svg
        svg = svg.replace("Final iPhone captures required before App Store submission.",
                          "Final Android captures required before Google Play submission.")
        source = refs / f"{name}-ANDROID-REFERENCE.svg"
        source.write_text(svg)
        target = refs / f"{name}-ANDROID-REFERENCE-1080x1920.png"
        # Contain the original composition. Never stretch gameplay or crop text.
        magick("-background", background, source, "-resize", "1080x1920",
               "-gravity", "center", "-extent", "1080x1920", "-alpha", "remove",
               "-alpha", "off", "-colorspace", "sRGB", "-depth", "8", "-strip", f"PNG24:{target}")
        item = verify_png(target, (1080, 1920), 2)
        assert item["bytes"] < 8 * 1024 * 1024
        item.update(status="REFERENCE ONLY: browser imagery, not an Android screenshot. Do not submit as final.")
        manifest.append(item)
        thumb = OUT / f"{name}-review-thumb.png"
        magick(target, "-resize", "270x480", thumb)
        thumbs.append(thumb)
    magick(*thumbs, "+append", OUT / "promotional-layouts-REVIEW-ONLY.png")

    listing = {"locale": "en-US", "title": TITLE, "shortDescription": SHORT,
               "fullDescription": DESCRIPTION,
               "characterCounts": {"title": len(TITLE), "shortDescription": len(SHORT),
                                   "fullDescription": len(DESCRIPTION)},
               "suggestedCategory": "Game / Board — owner to confirm",
               "supportEmail": "info@logicsco.com",
               "website": "https://playjamaicanludi.com",
               "privacyPolicy": "https://playjamaicanludi.com/privacy",
               "privacyStatus": "Project notice was labeled preparation draft; final policy and data disclosures require review.",
               "status": "Draft listing for owner review; not submitted"}
    (OUT / "listing-en-US.json").write_text(json.dumps(listing, indent=2, ensure_ascii=False) + "\n")
    (OUT / "listing-en-US.txt").write_text(
        f"JAMAICAN LUDI — GOOGLE PLAY LISTING DRAFT\n\n"
        f"APP NAME ({len(TITLE)}/30 characters)\n{TITLE}\n\n"
        f"SHORT DESCRIPTION ({len(SHORT)}/80 characters)\n{SHORT}\n\n"
        f"FULL DESCRIPTION ({len(DESCRIPTION)}/4000 characters)\n{DESCRIPTION}\n"
        "Support email: info@logicsco.com\nWebsite: https://playjamaicanludi.com\n"
        "Privacy URL: https://playjamaicanludi.com/privacy\n"
        "The privacy notice and actual data practices must be finalized and reviewed before submission.\n")
    (OUT / "image-specifications.json").write_text(json.dumps(manifest, indent=2) + "\n")
    (OUT / "READ-ME-FIRST.txt").write_text("""JAMAICAN LUDI — GOOGLE PLAY LISTING REVIEW PACKAGE

CONTENTS
app-icon-512x512.png: 512x512, 32-bit PNG with alpha channel, under 1 MB.
The icon uses the owner's approved authentic-board logo. Its alpha is fully opaque.
feature-graphic-1024x500.png: 1024x500, 24-bit PNG, no alpha.
listing-en-US.txt / .json: app name, short/full description, support and website details.
image-specifications.json: dimensions, encoding, size, alt text and status.
reference-layouts-NOT-FINAL-SCREENSHOTS/: three 1080x1920 promotional reference
PNGs and editable SVGs, adapted from the approved designs without distorted boards.
promotional-layouts-REVIEW-ONLY.png: contact sheet for review, not a listing asset.

SCREENSHOT LIMITATION
The three references use browser-rendered native-companion and web-gameplay imagery.
They are NOT captures of the final Android build. Their draft labels are intentional.
Do not upload them as final screenshots. Capture the actual Android build, verify
the described features and UI, and replace reference imagery before removing labels.
No tablet, foldable, Chromebook, Android TV or Wear OS support is claimed.

CURRENT GOOGLE PLAY SPECIFICATIONS CHECKED
App icon: 512x512, 32-bit PNG with alpha, maximum 1024 KB.
Feature graphic: 1024x500, JPEG or 24-bit PNG without alpha.
Phone images: 2-8 PNG/JPEG screenshots, up to 8 MB each, sides 320-3840 px.
This package uses 1080x1920 (9:16) for the reference layouts.
Name <=30 characters; short description <=80; full description <=4000.
Dimensions alone do not establish compliance, accurate gameplay or acceptance.
Source: https://support.google.com/googleplay/android-developer/answer/9866151?hl=en

RELEASE REVIEW STILL REQUIRED
- Final signed Android App Bundle and actual Android-device verification.
- Verify the package identity against any existing Play Console app before release.
- Final privacy policy, Data safety questionnaire and provider data collection.
- Content rating, target audience, children/families policies and app access details.
- Confirm support contact, category, pricing, countries and all advertised features.
- Keep public Quick Match and photos out of listing claims while release-gated.
- No Apple Game Center or Google Play Games integration is claimed.
- Store images/listing materials do not resolve the Android build/publishing limitation.
- Do not include credentials in any listing field or handoff.

This package contains no Android binary. Nothing was built, uploaded, submitted,
priced or published to Google Play. No app settings or account credentials changed.
""")
    archive = OUT / "jamaican-ludi-google-play-listing-package.zip"
    packaged = [p for p in OUT.rglob("*") if p.is_file()
                and p.suffix != ".zip" and not p.name.endswith("-review-thumb.png")]
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
        for path in sorted(packaged):
            bundle.write(path, path.relative_to(OUT))
    with zipfile.ZipFile(archive) as bundle:
        assert bundle.testzip() is None
    print(json.dumps({"listingCharacters": listing["characterCounts"],
                      "verifiedImages": len(manifest), "packagedFiles": len(packaged),
                      "archive": str(archive.relative_to(ROOT))}, indent=2))


if __name__ == "__main__":
    main()
