"""Export the approved logo as opaque, edge-to-edge app and shortcut icons."""
from pathlib import Path
import shutil
import subprocess
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "artifacts/loodie/public"
ICON = ROOT / "artifacts/ludi-mobile/assets/images/icon.png"
DOWNLOAD = ROOT / "generated-artifacts/jamaican-ludi-store/jamaican-ludi-app-icon-full-bleed-1024.png"
NS = "{http://www.w3.org/2000/svg}"
ET.register_namespace("", NS[1:-1])

# Preserve the approved full-canvas logo as the editable, uncropped master.
tree = ET.parse(PUBLIC / "logo.svg")
svg = tree.getroot()
if svg.get("viewBox") != "0 0 1024 1024":
    raise ValueError("The approved master changed; recheck the artwork bounds.")
background = svg.find(NS + "rect")
if background is None or background.get("fill") != "#f4f1e8":
    raise ValueError("Expected the approved cream canvas background.")

# Measured visible board bounds, including its existing bottom shadow.
# Green behind its rounded corners prevents tiny cream wedges in square icons.
svg.set("viewBox", "92 60 840 840")
background.set("fill", "#246a4e")
favicon = PUBLIC / "favicon.svg"
tree.write(favicon, encoding="unicode")

subprocess.run([
    "magick", "-background", "#246a4e", str(favicon),
    "-resize", "1024x1024", "-alpha", "off", "-colorspace", "sRGB",
    "-units", "PixelsPerInch", "-density", "72", "-depth", "8",
    f"PNG24:{ICON}",
], check=True)
subprocess.run([
    "magick", str(ICON), "-resize", "180x180", "-alpha", "off",
    "-colorspace", "sRGB", "-units", "PixelsPerInch", "-density", "72",
    "-depth", "8", f"PNG24:{PUBLIC / 'apple-touch-icon.png'}",
], check=True)
DOWNLOAD.parent.mkdir(parents=True, exist_ok=True)
shutil.copyfile(ICON, DOWNLOAD)
print("Exported opaque 1024px app icon, 180px Apple touch icon and SVG favicon.")
print("The approved full-canvas master logo remains unchanged.")
