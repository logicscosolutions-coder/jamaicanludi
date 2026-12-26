const KEY = 'loodie:game-names:v1';
export const GAME_NAME_MAX = 30;

function read(): Record<string, string> {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, string> : {};
  } catch { return {}; }
}

/** A private nickname for a table, kept only in this browser. */
export function gameName(code: string): string {
  const name = read()[code];
  return typeof name === 'string' ? name.slice(0, GAME_NAME_MAX) : '';
}

export function saveGameName(code: string, name: string): boolean {
  const all = read();
  const clean = name.trim().slice(0, GAME_NAME_MAX);
  if (clean) all[code] = clean; else delete all[code];
  try { window.localStorage.setItem(KEY, JSON.stringify(all)); return true; }
  catch { return false; }
}
