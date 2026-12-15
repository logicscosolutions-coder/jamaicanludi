/** Jamaican Ludi games support two to four players. */
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 4;

export function isWithinPlayerLimit(capacity: number, playerCount: number) {
  return capacity <= MAX_PLAYERS && playerCount <= MAX_PLAYERS;
}
