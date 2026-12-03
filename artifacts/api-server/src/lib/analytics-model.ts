import { createHash } from "node:crypto";

export const adultAgeBands = ["18_24", "25_34", "35_44", "45_54", "55_64", "65_plus"] as const;
export const genders = ["woman", "man", "non_binary", "another_identity", "prefer_not_to_say"] as const;
const regionNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
export function validCountry(value: string | null): boolean {
  return value === null || (
    /^[A-Z]{2}$/.test(value) && !["ZZ", "EU", "UN", "QO", "XA", "XB"].includes(value)
    && regionNames.of(value) !== undefined
  );
}
export const jamaicaDay = (date = new Date()) => new Date(date.getTime() - 5 * 3600_000).toISOString().slice(0, 10);
export const presenceToken = (identity: string, now = new Date()) =>
  createHash("sha256").update(`ludi-presence:${jamaicaDay(now)}:${identity}`).digest("hex");
export function realReportDay(value: string, now = new Date()): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
    && value <= now.toISOString().slice(0, 10)
    && value >= "2000-01-01";
}
export function reportRowsValid(rows: { date: string }[], now = new Date()): boolean {
  return rows.length > 0 && rows.length <= 90
    && new Set(rows.map(r => r.date)).size === rows.length
    && rows.every(r => realReportDay(r.date, now));
}
export function smallGroupCounts(values: (string | null)[]) {
  const groups = new Map<string, number>();
  for (const value of values) {
    const label = value ?? "Not provided";
    groups.set(label, (groups.get(label) ?? 0) + 1);
  }
  const result: { label: string; count: number }[] = [];
  let suppressed = 0;
  for (const [label, count] of groups) {
    if (count < 5) suppressed += count;
    else result.push({ label, count });
  }
  if (suppressed) result.push({ label: "Small groups (combined)", count: suppressed });
  return result.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}
