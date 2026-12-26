import type { Game, PublicRoom } from "./index.ts";
import { MAX_PLAYERS } from "./limits.ts";

export type CompletionEvent = NonNullable<PublicRoom["completionEvents"]>[number];

// A start is a real lobby -> playing commit, never an observation of a game
// already in progress. The legacy receipt envelope also carries start events.
export function committedStarts(before: Game, after: Game, mode: CompletionEvent["mode"]): CompletionEvent[] {
  if (before.status !== "lobby" || after.status !== "playing"
      || after.players.length < 2 || after.players.length > MAX_PLAYERS) return [];
  return [{
    name: "ludi_game_started", player_count: after.players.length, mode,
    has_cpu: after.players.some(p => !!p.isCpu), outcome: "normal",
  }];
}

// Pure transition detection, called only by commit owners, never by simulate(),
// legal-move searches, publicGame(), rendering, or snapshot restoration.
export function committedCompletions(before: Game, after: Game, mode: CompletionEvent["mode"]): CompletionEvent[] {
  if (before.status !== "playing" || after.status === "lobby" || after.endedEarly) return [];
  const count = after.players.length;
  if (count < 2 || count > 10) return [];
  const data = {
    player_count: count,
    mode,
    has_cpu: after.players.some(p => !!p.isCpu),
    outcome: after.departed.some(id => !after.finishOrder?.includes(id)) ? "forfeit" as const : "normal" as const,
  };
  const results: CompletionEvent[] = [];
  const first = after.players.find(p => p.id === after.finishOrder?.[0]);
  // A last-survivor award is not a player bringing all four pieces home.
  if (!before.winnerId && !before.finishOrder?.length && first?.pieces.every(p => p === after.trackLength + 5)) {
    results.push({ name: "ludi_first_place", ...data });
  }
  if (after.status === "finished") results.push({ name: "ludi_game_completed", ...data });
  return results;
}
