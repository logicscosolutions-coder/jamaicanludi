/**
 * Original illustrated avatar motifs for public Quick Match tables.
 * Dependency-free SVG strings (64x64 viewBox). No external references.
 */
const frame = (bg: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><circle cx="32" cy="32" r="32" fill="${bg}"/>${body}</svg>`;

const ART: Record<string, string> = {
  sun: frame("#fbe7b0",
    `<circle cx="32" cy="32" r="27" fill="#fdf3d2"/>` +
    Array.from({ length: 12 }, (_, i) => `<path d="M32 6 L35 15 L29 15 Z" fill="${i % 2 ? "#ef843e" : "#e8b936"}" transform="rotate(${i * 30} 32 32)"/>`).join("") +
    `<circle cx="32" cy="32" r="13" fill="#f6c218" stroke="#c9801f" stroke-width="2"/>` +
    `<circle cx="27.5" cy="30" r="1.6" fill="#5a3412"/><circle cx="36.5" cy="30" r="1.6" fill="#5a3412"/>` +
    `<path d="M26.5 35.5 Q32 40 37.5 35.5" fill="none" stroke="#5a3412" stroke-width="1.8" stroke-linecap="round"/>` +
    `<circle cx="24.5" cy="34.5" r="2" fill="#ef843e" opacity=".55"/><circle cx="39.5" cy="34.5" r="2" fill="#ef843e" opacity=".55"/>`),
  palm: frame("#bfe6df",
    `<circle cx="46" cy="18" r="6" fill="#f6c218"/>` +
    `<path d="M4 46 Q32 38 60 46 L60 64 L4 64 Z" fill="#f3d79a"/>` +
    `<path d="M0 50 Q16 46 32 50 T64 50 L64 64 L0 64 Z" fill="#34a8ab" opacity=".55"/>` +
    `<path d="M31 47 Q29 34 33 22" fill="none" stroke="#8a5a2b" stroke-width="4" stroke-linecap="round"/>` +
    `<path d="M33 22 Q22 14 12 22 Q22 20 33 24 Z" fill="#22965d"/><path d="M33 22 Q44 13 54 21 Q44 19 33 24 Z" fill="#1d7a4b"/>` +
    `<path d="M33 22 Q26 27 22 36 Q28 28 34 24 Z" fill="#1d7a4b"/><path d="M33 22 Q41 27 45 35 Q39 28 32 24 Z" fill="#22965d"/>` +
    `<path d="M33 22 Q32 13 38 8 Q35 15 35 23 Z" fill="#2fae6c"/>` +
    `<circle cx="31" cy="25" r="2.2" fill="#6b4220"/><circle cx="35" cy="25.5" r="2" fill="#6b4220"/>`),
  bird: frame("#f5d6e4",
    `<path d="M50 50 Q54 40 48 34" fill="none" stroke="#22965d" stroke-width="2"/>` +
    `<path d="M44 44 Q52 38 56 46 Q50 44 47 52 Q46 46 44 44 Z" fill="#e2493d"/><circle cx="50" cy="46" r="2" fill="#f6c218"/>` +
    `<path d="M24 36 Q18 50 8 58 Q14 48 16 40 Z" fill="#242622"/><path d="M24 37 Q22 52 14 61 Q18 50 19 41 Z" fill="#3a3d38"/>` +
    `<ellipse cx="30" cy="31" rx="10" ry="7" fill="#22965d" transform="rotate(-25 30 31)"/>` +
    `<path d="M28 28 Q20 12 34 8 Q32 20 34 28 Z" fill="#34a8ab"/><path d="M30 29 Q30 16 40 14 Q36 22 34 30 Z" fill="#2c8f92"/>` +
    `<circle cx="38" cy="24" r="6" fill="#1d7a4b"/><circle cx="40" cy="23" r="1.6" fill="#fff9e8"/><circle cx="40.3" cy="23" r=".8" fill="#242622"/>` +
    `<path d="M43 24 L56 20" stroke="#242622" stroke-width="1.8" stroke-linecap="round"/>`),
  drum: frame("#f9d9b6",
    `<ellipse cx="32" cy="46" rx="18" ry="6" fill="#8a3b1f"/>` +
    `<path d="M14 22 L14 46 Q32 54 50 46 L50 22 Z" fill="#c7642c"/>` +
    `<path d="M14 26 L22 44 L30 27 L38 46 L46 27 L50 34" fill="none" stroke="#f3d79a" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M14 40 Q32 48 50 40" fill="none" stroke="#22965d" stroke-width="3"/><path d="M14 29 Q32 37 50 29" fill="none" stroke="#f6c218" stroke-width="3"/>` +
    `<ellipse cx="32" cy="22" rx="18" ry="6" fill="#f3e2c0" stroke="#8a3b1f" stroke-width="2"/>` +
    `<path d="M40 8 L30 21" stroke="#5a3412" stroke-width="3" stroke-linecap="round"/><circle cx="41" cy="7" r="3" fill="#242622"/>`),
  star: frame("#1d7a4b",
    `<circle cx="32" cy="32" r="24" fill="#22965d"/>` +
    `<circle cx="14" cy="16" r="1.4" fill="#fdf3d2"/><circle cx="50" cy="13" r="1" fill="#fdf3d2"/><circle cx="52" cy="48" r="1.3" fill="#fdf3d2"/><circle cx="11" cy="45" r="1" fill="#fdf3d2"/>` +
    `<path d="M32 11 L38 25 L53 26 L41.5 35.5 L45.5 50.5 L32 42 L18.5 50.5 L22.5 35.5 L11 26 L26 25 Z" fill="#f6c218" stroke="#c9801f" stroke-width="2" stroke-linejoin="round"/>` +
    `<path d="M32 17 L35.5 26 L32 38 Z" fill="#fdf3d2" opacity=".55"/>`),
  kite: frame("#cfe4f6",
    `<path d="M10 40 Q20 34 28 42" fill="none" stroke="#fff9e8" stroke-width="3" stroke-linecap="round" opacity=".8"/>` +
    `<path d="M32 6 L48 24 L32 44 L16 24 Z" fill="#e2493d"/>` +
    `<path d="M32 6 L48 24 L32 24 Z" fill="#f6c218"/><path d="M16 24 L32 24 L32 44 Z" fill="#22965d"/>` +
    `<path d="M32 6 L32 44 M16 24 L48 24" stroke="#242622" stroke-width="1.5"/>` +
    `<path d="M32 44 Q26 50 34 54 Q40 58 34 62" fill="none" stroke="#242622" stroke-width="1.5"/>` +
    `<path d="M29 49 L33 51 L29 53 Z" fill="#ef843e"/><path d="M33 55 L37 57 L33 59 Z" fill="#a16bd5"/>`),
  mountain: frame("#d7e6f2",
    `<circle cx="46" cy="17" r="5" fill="#fdf3d2"/>` +
    `<path d="M0 46 L18 22 L30 36 L42 18 L64 44 L64 64 L0 64 Z" fill="#3d6fa8"/>` +
    `<path d="M42 18 L48 26 L44 25 L41 28 L38 24 Z" fill="#eef4fa"/><path d="M18 22 L23 28 L19 27 L16 29 Z" fill="#eef4fa"/>` +
    `<path d="M0 52 Q16 40 32 50 T64 48 L64 64 L0 64 Z" fill="#2a5486"/>` +
    `<path d="M0 56 Q20 50 40 56 T64 55 L64 64 L0 64 Z" fill="#22965d"/>` +
    `<path d="M6 40 Q16 37 26 40" fill="none" stroke="#fff9e8" stroke-width="2.5" stroke-linecap="round" opacity=".75"/>`),
  turtle: frame("#bfe6df",
    `<path d="M8 54 Q20 50 32 54 T56 54" fill="none" stroke="#fff9e8" stroke-width="2" opacity=".7"/>` +
    `<ellipse cx="17" cy="24" rx="6" ry="3.5" fill="#8d9b36" transform="rotate(-35 17 24)"/><ellipse cx="47" cy="24" rx="6" ry="3.5" fill="#8d9b36" transform="rotate(35 47 24)"/>` +
    `<ellipse cx="19" cy="44" rx="5" ry="3" fill="#8d9b36" transform="rotate(35 19 44)"/><ellipse cx="45" cy="44" rx="5" ry="3" fill="#8d9b36" transform="rotate(-35 45 44)"/>` +
    `<ellipse cx="32" cy="13" rx="5" ry="6" fill="#8d9b36"/><circle cx="30" cy="11" r="1" fill="#242622"/><circle cx="34" cy="11" r="1" fill="#242622"/>` +
    `<ellipse cx="32" cy="34" rx="15" ry="17" fill="#1d7a4b"/>` +
    `<path d="M32 22 L39 28 L37 37 L32 41 L27 37 L25 28 Z" fill="#e8b936" stroke="#1d7a4b" stroke-width="1.5"/>` +
    `<path d="M25 28 L19 25 M39 28 L45 25 M27 37 L20 41 M37 37 L44 41 M32 41 L32 49" stroke="#e8b936" stroke-width="2" stroke-linecap="round"/>`),
};

const FALLBACK = frame("#e9e6d7", `<circle cx="32" cy="26" r="9" fill="#8a8d80"/><path d="M15 52 Q32 34 49 52 Z" fill="#8a8d80"/>`);

/** Returns a standalone SVG document string for an approved avatar id. */
export function quickAvatarSvg(id: string): string {
  return ART[id] ?? FALLBACK;
}
