const PALETTE: Record<string, { fill: string; ink: string; label: string }> = {
  red: { fill: '#d9342b', ink: '#fff6e6', label: 'Red' },
  green: { fill: '#0f8a43', ink: '#fff6e6', label: 'Green' },
  yellow: { fill: '#f6c218', ink: '#1a1410', label: 'Yellow' },
  gold: { fill: '#f6c218', ink: '#1a1410', label: 'Gold' },
  blue: { fill: '#1f6fd1', ink: '#fff6e6', label: 'Blue' },
  orange: { fill: '#f07c1b', ink: '#1a1410', label: 'Orange' },
  purple: { fill: '#7a3ea8', ink: '#fff6e6', label: 'Purple' },
  pink: { fill: '#e8559a', ink: '#1a1410', label: 'Pink' },
  teal: { fill: '#13a39a', ink: '#1a1410', label: 'Teal' },
  white: { fill: '#f4ecd8', ink: '#1a1410', label: 'White' },
  black: { fill: '#2a221c', ink: '#fff6e6', label: 'Black' },
  brown: { fill: '#8a5a2b', ink: '#fff6e6', label: 'Brown' },
  cyan: { fill: '#2bb6d9', ink: '#1a1410', label: 'Cyan' },
  lime: { fill: '#8cc63f', ink: '#1a1410', label: 'Lime' },
  magenta: { fill: '#c42d8a', ink: '#fff6e6', label: 'Magenta' },
  navy: { fill: '#22356f', ink: '#fff6e6', label: 'Navy' },
  maroon: { fill: '#7d1f2a', ink: '#fff6e6', label: 'Maroon' },
};

export function colorOf(color: string) {
  const key = color.toLowerCase().trim();
  if (PALETTE[key]) return PALETTE[key];
  return { fill: color, ink: '#1a1410', label: color.charAt(0).toUpperCase() + color.slice(1) };
}

export function errorMessage(err: unknown): string {
  if (!err) return 'Something went wrong.';
  const e = err as { data?: unknown; message?: string; status?: number };
  const d = e.data as { error?: string; message?: string } | string | null | undefined;
  if (typeof d === 'string' && d) return d;
  if (d && typeof d === 'object') {
    if (d.error) return d.error;
    if (d.message) return d.message;
  }
  if (e.status === 0 || /fetch/i.test(e.message ?? '')) return 'Could not reach the table. Check your connection.';
  return e.message || 'Something went wrong.';
}

export function errorStatus(err: unknown): number | undefined {
  return (err as { status?: number } | null)?.status;
}

export const piecesHome = (pieces: number[], L: number) => pieces.filter((p) => p >= L + 5).length;
