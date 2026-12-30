import { colorIdentity } from '@workspace/ludi-engine';

// Explicit colour keys keep letters stable across seats, rematches and old rooms.
const letters: Record<string, string> = {
  '#e2493d': 'A', '#22965d': 'B', '#e8b936': 'C', '#242622': 'D',
  // Colours only found in older saved games.
  '#a16bd5': 'E', '#ef843e': 'F', '#d359a1': 'G', '#34a8ab': 'H', '#8d9b36': 'I', '#7958c6': 'J',
};

export function playerIdentifier(color: string) {
  const name = letters[colorIdentity(color)];
  return name ? { name } : null;
}
