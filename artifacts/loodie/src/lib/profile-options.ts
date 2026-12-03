export const AGE_BANDS = [
  ['18_24', '18 to 24'], ['25_34', '25 to 34'], ['35_44', '35 to 44'],
  ['45_54', '45 to 54'], ['55_64', '55 to 64'], ['65_plus', '65 or older'],
] as const;

export const GENDERS = [
  ['woman', 'Woman'], ['man', 'Man'], ['non_binary', 'Non-binary'],
  ['another_identity', 'Another identity'], ['prefer_not_to_say', 'Prefer not to say'],
] as const;

export function labelFor(list: readonly (readonly [string, string])[], v: string | null): string {
  if (!v) return 'Not shared';
  return list.find(([k]) => k === v)?.[1] ?? v;
}

let cached: { code: string; name: string }[] | null = null;
export function countryOptions(): { code: string; name: string }[] {
  if (cached) return cached;
  const out: { code: string; name: string }[] = [];
  try {
    const dn = new Intl.DisplayNames(undefined, { type: 'region', fallback: 'none' });
    for (let i = 65; i <= 90; i++) for (let j = 65; j <= 90; j++) {
      const code = String.fromCharCode(i, j);
      if (code === 'EU' || code === 'UN' || code === 'EZ' || code === 'QO' || code.startsWith('X') && code !== 'XK' || code === 'ZZ') continue;
      const name = dn.of(code);
      if (name && name !== code) out.push({ code, name });
    }
  } catch { /* fall through */ }
  if (out.length === 0) out.push({ code: 'JM', name: 'Jamaica' });
  out.sort((a, b) => a.name.localeCompare(b.name));
  cached = out;
  return out;
}

export function countryName(code: string | null): string {
  if (!code) return 'Not shared';
  return countryOptions().find((c) => c.code === code)?.name ?? code;
}
