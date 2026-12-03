/** Original vector achievement art; no third-party photography or player data. */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
const catalog = JSON.parse(await readFile(new URL("docs/game-center/catalog.json", root), "utf8"));
const out = new URL("docs/game-center/artwork/", root);
await mkdir(out, { recursive: true });
const escape = s => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
const disc = (x, y, fill = "#f2c94c") => `<ellipse cx="${x}" cy="${y + 12}" rx="70" ry="29" fill="#061e18"/><circle cx="${x}" cy="${y}" r="67" fill="${fill}" stroke="#fff2bc" stroke-width="8"/><circle cx="${x}" cy="${y}" r="50" fill="none" stroke="#153e30" stroke-width="5"/>`;
const number = n => `<text x="512" y="595" text-anchor="middle" font-family="DejaVu-Sans-Bold" font-size="230" fill="#fff1c7">${n}</text>`;
const motifs = {
  "first-win": `<path d="M410 365h204v135q0 110-102 110T410 500Z M410 390H350v70q0 70 80 70 M614 390h60v70q0 70-80 70 M512 610v70 M435 690h154" fill="#f2c94c" stroke="#fff1c7" stroke-width="15" stroke-linejoin="round"/>`,
  "five-wins": `${disc(365, 440)}${disc(655, 440)}${disc(365, 620)}${disc(655, 620)}${disc(512, 530)}`,
  "twenty-wins": number("20"),
  "kills-1": `${disc(616, 565, "#e34d3e")}<path d="M610 400H410v-55L310 455l100 110v-60h155" fill="#f2c94c" stroke="#fff1c7" stroke-width="12" stroke-linejoin="round"/>`,
  "blocks-1": `${disc(425, 570, "#149368")}${disc(595, 570, "#149368")}<path d="M370 390h284" stroke="#fff1c7" stroke-width="26" stroke-linecap="round"/><path d="M410 360v65 M512 360v65 M614 360v65" stroke="#f2c94c" stroke-width="18"/>`,
  "heaven-1": `<path d="m512 335 53 112 124 17-90 87 21 124-108-59-108 59 21-124-90-87 124-17Z" fill="#f2c94c" stroke="#fff1c7" stroke-width="12"/><path d="m449 517 44 44 83-97" fill="none" stroke="#0e6547" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"/>`,
  "win-streak-2": `${disc(415, 550)}${disc(610, 550)}<path d="M455 540h112 M545 515l25 25-25 25" fill="none" stroke="#fff1c7" stroke-width="16" stroke-linecap="round" stroke-linejoin="round"/><path d="m512 340 16 35 39 5-28 27 7 39-34-19-34 19 7-39-28-27 39-5Z" fill="#f2c94c"/>`,
  "daily-streak-7": `<rect x="350" y="370" width="324" height="300" rx="28" fill="#f2c94c" stroke="#fff1c7" stroke-width="12"/><path d="M350 435h324 M424 340v65 M600 340v65" stroke="#fff1c7" stroke-width="18" stroke-linecap="round"/><text x="512" y="615" text-anchor="middle" font-family="DejaVu-Sans-Bold" font-size="180" fill="#123e2c">7</text>`,
};
for (const a of catalog.achievements) {
  const laurels = [-1, 1].map(side => [0, 1, 2, 3, 4, 5].map(i => {
    const x = 512 + side * (260 + i * 10), y = 710 - i * 60;
    return `<ellipse cx="${x}" cy="${y}" rx="18" ry="37" fill="#dba837" transform="rotate(${side * 35} ${x} ${y})"/>`;
  }).join("")).join("");
  const tiles = Array.from({ length: 9 }, (_, i) => {
    const p = 175 + i * 75, color = ["#147352", "#dcb842", "#ac4235"][i % 3];
    return `<rect x="${p}" y="117" width="68" height="90" fill="${color}"/><rect x="${p}" y="817" width="68" height="90" fill="${color}"/>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<title>${escape(a.name)} — Jamaican Ludi achievement</title>
<rect width="1024" height="1024" fill="#092d23"/>
<circle cx="512" cy="512" r="474" fill="#104b38" stroke="#dba837" stroke-width="8"/>
${tiles}<path d="M117 280h90v464h-90ZM817 280h90v464h-90Z" fill="#147352"/>
<circle cx="512" cy="512" r="352" fill="#0a3024" stroke="#f2c94c" stroke-width="10"/>
${laurels}${motifs[a.milestoneId]}
<text x="512" y="255" text-anchor="middle" font-family="DejaVu-Sans-Bold" font-size="38" letter-spacing="5" fill="#f2c94c">JAMAICAN LUDI</text>
<text x="512" y="795" text-anchor="middle" font-family="DejaVu-Sans-Bold" font-size="32" fill="#fff1c7">${escape(a.name.toUpperCase())}</text>
</svg>`;
  const source = new URL(a.artwork.replace(".png", ".svg"), out);
  const image = new URL(a.artwork, out);
  await writeFile(source, svg);
  // 96 ppi keeps PNG pixels-per-meter rounding safely above Apple's 72 ppi floor.
  execFileSync("magick", ["-background", "#092d23", fileURLToPath(source), "-resize", "1024x1024",
    "-alpha", "off", "-colorspace", "sRGB", "-units", "PixelsPerInch", "-density", "96",
    "-depth", "8", `PNG24:${fileURLToPath(image)}`]);
}
console.log("Exported eight original 1024×1024 RGB achievement images at 96 ppi.");
