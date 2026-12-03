import { colorIdentity } from '@workspace/ludi-engine';

// Explicit colour keys keep symbols stable across seats, rematches and old rooms.
const identifiers: Record<string, { name: string; path: string }> = {
  '#e2493d': { name: 'Star', path: 'M12 3 14.8 8.7 21 9.6 16.5 14 17.6 20.2 12 17.3 6.4 20.2 7.5 14 3 9.6 9.2 8.7Z' },
  '#22965d': { name: 'Circle', path: 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16' },
  '#e8b936': { name: 'Triangle', path: 'M12 4 21 20H3Z' },
  '#242622': { name: 'Diamond', path: 'M12 3 21 12 12 21 3 12Z' },
  '#a16bd5': { name: 'Cross', path: 'M9 3H15V9H21V15H15V21H9V15H3V9H9Z' },
  '#ef843e': { name: 'Square', path: 'M4 4H20V20H4Z' },
  '#d359a1': { name: 'Heart', path: 'M12 21 4 13C-2 6 7 0 12 7 17 0 26 6 20 13Z' },
  '#34a8ab': { name: 'Moon', path: 'M19 18A9 9 0 1 1 10 3 8 8 0 0 0 19 18Z' },
  '#8d9b36': { name: 'Bars', path: 'M4 4H9V20H4ZM15 4H20V20H15Z' },
  '#7958c6': { name: 'Hexagon', path: 'M7 3H17L22 12 17 21H7L2 12Z' },
};

export function playerIdentifier(color: string) {
  return identifiers[colorIdentity(color)] ?? null;
}
