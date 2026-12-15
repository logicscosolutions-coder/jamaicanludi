import { isWithinPlayerLimit, type Game } from "@workspace/ludi-engine";

export const UNSUPPORTED_ROOM_MESSAGE =
  "This table has more than four seats and is no longer playable. Its saved game and results have not been deleted.";

export function isPlayableRoom(mode: Game["mode"], capacity: number, playerCount: number) {
  return mode === "quick" || isWithinPlayerLimit(capacity, playerCount);
}
