import { ordinal } from '@workspace/ludi-engine';
import type { ShareResultRow } from './result-model';

/** Wrap even unbroken names without cutting them off at phone-card widths. */
export function wrapCardText(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const char of Array.from(text.replace(/[\r\n\t]/g, ' '))) {
    if (line && measure(line + char) > maxWidth) {
      lines.push(line);
      line = '';
    }
    line += char;
  }
  if (line || !lines.length) lines.push(line);
  return lines;
}

/** Local raster drawing only: no URL, DOM screenshot, network or saved metadata. */
export async function resultCardFile(rows: ShareResultRow[]): Promise<File> {
  if (rows.length < 2 || rows.length > 10) throw new Error('A result card needs 2–10 players.');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image creation is not available in this browser.');
  ctx.font = 'bold 28px sans-serif';
  const layout = rows.map(row => {
    const lines = wrapCardText(row.name, 494, text => ctx.measureText(text).width);
    return { row, lines, height: 78 + lines.length * 36 };
  });
  canvas.width = 720;
  canvas.height = 200 + layout.reduce((sum, row) => sum + row.height, 0) + 84;
  ctx.fillStyle = '#fff6e6';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#0d6b3c';
  ctx.fillRect(0, 0, canvas.width, 16);
  ctx.fillStyle = '#142622';
  ctx.textBaseline = 'top';
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText('Jamaican Ludi', 36, 44);
  ctx.font = '26px sans-serif';
  ctx.fillText(rows.some(r => r.place === 1) ? 'Final online standings' : 'Table closed · no podium', 36, 108);
  let y = 182;
  for (const { row, lines, height } of layout) {
    ctx.fillStyle = row.place === 1 ? '#f9e5a0' : '#fffcf4';
    ctx.fillRect(24, y, 672, height - 8);
    ctx.fillStyle = '#142622';
    ctx.font = 'bold 25px sans-serif';
    ctx.fillText(row.place === null ? '—' : ordinal(row.place), 40, y + 22);
    // The explicit colour name also makes the result readable without colour.
    ctx.fillStyle = row.fill;
    ctx.beginPath();
    ctx.arc(142, y + 36, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#142622';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#142622';
    ctx.font = 'bold 28px sans-serif';
    lines.forEach((line, i) => ctx.fillText(line, 178, y + 20 + i * 36));
    ctx.font = '22px sans-serif';
    ctx.fillText(`${row.colorLabel} · ${row.outcome}`, 178, y + 24 + lines.length * 36);
    y += height;
  }
  ctx.fillStyle = '#142622';
  ctx.font = '22px sans-serif';
  ctx.fillText('Good game. Meet you at the next table.', 36, y + 26);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(value => value ? resolve(value) : reject(new Error('Could not create the result image.')), 'image/png');
  });
  return new File([blob], 'jamaican-ludi-result.png', { type: 'image/png' });
}

export async function shareResultFile(file: File): Promise<'shared' | 'cancelled' | 'unavailable'> {
  const data: ShareData = { files: [file], title: 'Jamaican Ludi result' };
  if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return 'unavailable';
  try {
    if (!navigator.canShare(data)) return 'unavailable';
    await navigator.share(data);
    return 'shared';
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return 'cancelled';
    throw error;
  }
}

export function downloadResultFile(file: File): void {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'jamaican-ludi-result.png';
  document.body.appendChild(anchor);
  try { anchor.click(); }
  finally {
    anchor.remove();
    // Some mobile browsers resolve downloads after the click handler returns.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
