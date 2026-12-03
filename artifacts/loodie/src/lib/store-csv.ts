import type { StoreDownloadRow } from '@workspace/api-client-react';

export const STORE_CSV_TEMPLATE = 'date,firstTimeDownloads,redownloads\n2025-01-01,0,0\n';
export const MAX_ROWS = 90;

export interface ParsedStoreCsv { rows: StoreDownloadRow[]; errors: string[] }

/** Minimal RFC4180 line parser: quoted fields, escaped quotes. */
function splitLine(line: string): string[] | null {
  const out: string[] = []; let cur = ''; let q = false; let closed = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else { q = false; closed = true; } }
      else cur += c;
    } else if (closed) {
      if (c === ',') { out.push(cur); cur = ''; closed = false; }
      else if (!/\s/.test(c)) return null;
    } else if (c === '"') { if (cur.trim() !== '') return null; q = true; }
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  if (q) return null;
  out.push(cur);
  return out.map((s) => s.trim());
}

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return s >= '2000-01-01' && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function todayUtc(): string { return new Date().toISOString().slice(0, 10); }

export function parseStoreCsv(text: string): ParsedStoreCsv {
  const errors: string[] = []; const rows: StoreDownloadRow[] = [];
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\n|\r/);
  let header: string[] | null = null; const seen = new Set<string>();
  // Server rule: no dates after today's UTC date. The report time zone is recorded separately as metadata only.
  const maxDate = todayUtc();
  lines.forEach((raw, idx) => {
    const n = idx + 1;
    if (raw.trim() === '') return;
    const cells = splitLine(raw);
    if (!cells) { errors.push(`Line ${n}: unbalanced quotes.`); return; }
    if (cells.some((c) => /^[=+\-@\t\r]/.test(c))) { errors.push(`Line ${n}: formula-like value is not allowed.`); return; }
    if (!header) {
      header = cells;
      if (cells.join(',') !== 'date,firstTimeDownloads,redownloads') errors.push('Header must be exactly: date,firstTimeDownloads,redownloads');
      return;
    }
    if (cells.length !== 3) { errors.push(`Line ${n}: expected 3 columns, found ${cells.length}.`); return; }
    const [date, a, b] = cells;
    if (!validDate(date)) { errors.push(`Line ${n}: "${date}" is not a real YYYY-MM-DD date.`); return; }
    if (date > maxDate) { errors.push(`Line ${n}: ${date} is in the future (today is ${todayUtc()} UTC).`); return; }
    if (seen.has(date)) { errors.push(`Line ${n}: duplicate date ${date}.`); return; }
    const nums = [a, b].map((v) => (/^\d+$/.test(v) ? Number(v) : NaN));
    if (nums.some((v) => !Number.isSafeInteger(v) || v > 100000000)) { errors.push(`Line ${n}: counts must be whole numbers from 0 to 100000000.`); return; }
    seen.add(date);
    rows.push({ date, firstTimeDownloads: nums[0], redownloads: nums[1] });
  });
  if (!header) errors.push('The file is empty.');
  else if (rows.length === 0 && errors.length === 0) errors.push('No data rows found.');
  if (rows.length > MAX_ROWS) errors.push(`At most ${MAX_ROWS} days per import (found ${rows.length}).`);
  rows.sort((x, y) => x.date.localeCompare(y.date));
  return { rows, errors };
}

export function csvCell(v: string | number | null): string {
  if (v === null) return '';
  let s = String(v);
  if (/^\s*[=+\-@]/.test(s) || /^[\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function isValidTimeZone(tz: string): boolean {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return tz.length > 0 && tz.length <= 60; } catch { return false; }
}
