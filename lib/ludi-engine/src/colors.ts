export const COLORS = ["#e2493d", "#22965d", "#e8b936", "#242622", "#a16bd5", "#ef843e", "#d359a1", "#34a8ab", "#8d9b36", "#7958c6"] as const;
type CornerColor = typeof COLORS[number];

// Compare saved identities without rewriting older rooms or their positions.
export function colorIdentity(color: string): string {
  const key = color.trim().toLowerCase();
  const aliases: Record<string, string> = {
    red: COLORS[0]!, green: COLORS[1]!, gold: COLORS[2]!, yellow: COLORS[2]!,
    black: COLORS[3]!, "#3480ce": COLORS[3]!,
  };
  return aliases[key] ?? key;
}

export function cornerColors(capacity: number): CornerColor[] {
  return capacity > 4 ? COLORS.slice() : COLORS.slice(0, 4);
}

export function firstAvailableColor(capacity: number, players: { color: string }[], preferredColor?: string): string {
  if (preferredColor && cornerColors(capacity).some(c => c === preferredColor)
    && !players.some(p => colorIdentity(p.color) === preferredColor)) return preferredColor;
  const color = cornerColors(capacity).find(c => !players.some(p => colorIdentity(p.color) === c));
  if (!color) throw new Error("No available corner colour.");
  return color;
}
