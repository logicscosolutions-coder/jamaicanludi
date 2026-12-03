/**
 * Compose two original challenge layouts around the approved, existing vector
 * board/logo. This exports static artwork only; it cannot contact Apple or
 * enable a challenge. Raster files are compact final deliverables in docs/.
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("docs/game-center/challenges/catalog.json", root), "utf8"));
const out = new URL("docs/game-center/challenges/artwork/", root);
const master = await readFile(new URL("artifacts/loodie/public/logo.svg", root), "utf8");
const match = master.match(/<svg[^>]*>([\s\S]*)<\/svg>\s*$/);
if (!match) throw new Error("The approved logo is not a complete SVG.");
// Keep the actual painted board, custom lettering and two dice intact, while
// allowing the new layout's own opaque background behind the illustration.
const logo = match[1].replace(/<rect\s+width="1024"\s+height="1024"[^>]*\/>/, "");
const escape = value => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
await mkdir(out, { recursive: true });

const text = (x, y, size, fill, value, extra = "") =>
  `<text x="${x}" y="${y}" font-family="DejaVu-Sans-Bold" font-size="${size}" fill="${fill}" ${extra}>${escape(value)}</text>`;

for (const challenge of catalog.challenges) {
  const capture = challenge.key === "back-to-base";
  const accent = capture ? "#dc5541" : "#f4c644";
  const motif = capture
    ? `<path d="M640 1600H390v-54l-94 94 94 94v-55h250" fill="#d95342"/>
       <circle cx="742" cy="1640" r="67" fill="#dc5541" stroke="#173f30" stroke-width="10"/>
       <circle cx="742" cy="1640" r="45" fill="none" stroke="#fff0c1" stroke-width="5"/>`
    : `<path d="M300 1680h480M630 1630l50-50 50 50M680 1585v155" fill="none" stroke="#168352" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/>
       <path d="m895 1565 23 46 51 8-37 36 9 51-46-24-46 24 9-51-37-36 51-8Z" fill="#e4b53a" stroke="#173f30" stroke-width="5"/>`;
  const upperSize = capture ? 222 : 202;
  const lowerSize = capture ? 300 : 245;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="3840" height="2160" viewBox="0 0 3840 2160">
<title>${escape(challenge.englishDisplayName)} — Jamaican Ludi proposed challenge artwork</title>
<desc>Static promotional illustration, not a gameplay screenshot. ${escape(challenge.englishDescription)} Prepared only; Apple challenge integration is not enabled.</desc>
<rect width="3840" height="2160" fill="#f5f0df"/>
<path d="M2400 0H3840V1900H1850Z" fill="#0c4834"/>
<path d="m2415 0-550 1900" fill="none" stroke="#f4c644" stroke-width="10"/>
<circle cx="3260" cy="500" r="1030" fill="none" stroke="#1c6145" stroke-width="130"/>
<circle cx="3260" cy="500" r="1180" fill="none" stroke="#d1ac3a" stroke-opacity=".22" stroke-width="8"/>
<path d="M192 354h1395" stroke="#173f30" stroke-opacity=".2" stroke-width="3"/>
<circle cx="220" cy="216" r="28" fill="#168352"/>
<circle cx="281" cy="216" r="28" fill="#e4b53a"/>
${text(345, 237, 58, "#123f2d", "JAMAICAN LUDI", 'letter-spacing="7"')}
${text(197, 322, 36, "#3f6554", "FRIEND CHALLENGE", 'letter-spacing="9"')}
${text(180, 689, upperSize, "#103f2e", challenge.artTitleLines[0], 'letter-spacing="-8"')}
${text(177, 995, lowerSize, "#103f2e", challenge.artTitleLines[1], 'letter-spacing="-12"')}
<rect x="194" y="1090" width="1520" height="126" rx="30" fill="#f4c644"/>
${text(239, 1175, 65, "#143f2f", challenge.artMetric, 'letter-spacing="2"')}
${text(196, 1370, 58, "#254e3a", challenge.artCopyLines[0])}
${text(196, 1460, 58, "#254e3a", challenge.artCopyLines[1])}
${motif}
<g transform="translate(2005 96) rotate(${capture ? -4 : 4} 840 840)">
  <svg width="1680" height="1680" viewBox="0 0 1024 1024">${logo}</svg>
</g>
<rect x="0" y="1875" width="3840" height="285" fill="#092f24"/>
<rect x="0" y="1875" width="3840" height="9" fill="#f4c644"/>
<circle cx="230" cy="2015" r="43" fill="${accent}"/>
${text(310, 2007, 49, "#fff0c1", "YOU + 3 COMPUTERS")}
${text(310, 2075, 36, "#b6ceba", "One signed-in player. A fixed four-player table.")}
<path d="M1990 1950v160" stroke="#487356" stroke-width="3"/>
${text(2100, 2007, 49, "#fff0c1", "STANDARD CPU FORMAT")}
${text(2100, 2075, 36, "#b6ceba", "Same difficulty. Same rules. A fresh attempt.")}
</svg>`;
  const source = new URL(challenge.artwork.replace(".png", ".svg"), out);
  const png = new URL(challenge.artwork, out);
  await writeFile(source, svg);
  execFileSync("magick", [fileURLToPath(source), "-resize", "3840x2160!",
    "-background", "#f5f0df", "-alpha", "off", "-colorspace", "sRGB",
    "-units", "PixelsPerInch", "-density", "96", "-depth", "8",
    "-define", "png:compression-level=9", `PNG24:${fileURLToPath(png)}`]);
  console.log(`Prepared ${challenge.artwork}`);
}
