"""Export the approved promotional layouts without changing their designs."""

from pathlib import Path
import json
import struct
import subprocess
import zipfile


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "generated-artifacts/jamaican-ludi-store"
OUTPUT = ROOT / "generated-artifacts/jamaican-ludi-apple-images"
DESIGNS = (
    ("01-play-together", "#092d25"),
    ("02-your-corner", "#f4f0e5"),
    ("03-born-kill-block-heaven", "#092d25"),
)
SIZES = (
    ("iphone-large-1320x2868", 1320, 2868),
    ("iphone-6.5-inch-1242x2688", 1242, 2688),
    ("iphone-medium-1179x2556", 1179, 2556),
)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    files = []
    manifest = []
    for folder, width, height in SIZES:
        destination = OUTPUT / folder
        destination.mkdir(exist_ok=True)
        for name, background in DESIGNS:
            source = SOURCE / f"{name}-DRAFT.png"
            if not source.is_file():
                raise FileNotFoundError(source)
            target = destination / f"{name}-{width}x{height}.png"
            # Contain the complete original: never stretch the board or crop text.
            subprocess.run(
                [
                    "magick", str(source), "-auto-orient",
                    "-resize", f"{width}x{height}",
                    "-background", background, "-gravity", "center",
                    "-extent", f"{width}x{height}",
                    "-alpha", "remove", "-alpha", "off",
                    "-colorspace", "sRGB", "-strip",
                    f"PNG24:{target}",
                ],
                check=True,
            )
            data = target.read_bytes()
            assert data[:8] == b"\x89PNG\r\n\x1a\n"
            actual_width, actual_height, depth, color_type = struct.unpack(
                ">IIBB", data[16:26]
            )
            assert (actual_width, actual_height) == (width, height)
            assert depth == 8 and color_type == 2, "Expected opaque RGB PNG"
            subprocess.run(["magick", "identify", "-regard-warnings", str(target)], check=True)
            files.append(target)
            manifest.append({
                "file": str(target.relative_to(OUTPUT)),
                "width": width,
                "height": height,
                "format": "PNG",
                "color": "RGB",
                "alpha": False,
                "status": "Resized promotional mockup; not verified native screenshot",
            })

    readme = OUTPUT / "READ-ME-FIRST.txt"
    readme.write_text(
        "JAMAICAN LUDI — THREE INDIVIDUAL PROMOTIONAL IMAGES\n\n"
        "The same three approved designs are provided in each size folder.\n"
        "Choose one folder matching the iPhone display section in App Store Connect;\n"
        "do not upload all three sizes into the same section.\n\n"
        "iphone-large-1320x2868: accepted large Dynamic Island iPhone portrait size.\n"
        "iphone-6.5-inch-1242x2688: accepted large Face ID / 6.5-inch portrait size.\n"
        "iphone-medium-1179x2556: accepted medium Dynamic Island iPhone portrait size.\n\n"
        "Every image is a separate opaque, 8-bit RGB PNG. Original proportions,\n"
        "complete text and artwork are preserved; no stretching or content cropping.\n\n"
        "IMPORTANT: These are size-correct promotional mockups, not verified captures\n"
        "of the final native iPhone build. The original design-preview / not-a-native-\n"
        "screenshot footer is intentionally unchanged. Before final store submission,\n"
        "replace the reference app imagery with matching captures from the final\n"
        "native build, verify the advertised appearance/features, and then remove\n"
        "draft labels. Dimensions alone do not guarantee Apple review approval.\n"
        "No images were uploaded to Apple and no app configuration was changed.\n\n"
        "Apple screenshot dimensions:\n"
        "https://developer.apple.com/help/app-store-connect/reference/"
        "app-information/screenshot-specifications\n",
        encoding="utf-8",
    )
    manifest_file = OUTPUT / "image-specifications.json"
    manifest_file.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    archive = OUTPUT / "jamaican-ludi-three-images-apple-sizes.zip"
    with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
        for item in [*files, readme, manifest_file]:
            bundle.write(item, item.relative_to(OUTPUT))
    with zipfile.ZipFile(archive) as bundle:
        assert bundle.testzip() is None
        assert sum(name.endswith(".png") for name in bundle.namelist()) == 9
    print(f"Verified {len(files)} PNGs and archive: {archive.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
