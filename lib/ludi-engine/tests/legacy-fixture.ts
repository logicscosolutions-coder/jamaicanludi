import { COLORS, createGame, type Game } from "../src/index.ts";

/** Test-only reconstruction of snapshots made BEFORE the four-player policy.
 * Never add a legacy-mode switch to the production creation API. */
export function legacyLobby(count: number, guestFor = (i: number) => `seat-${i}`, code = "LEGACY", seated = count): Game {
  if (count < 5 || count > 10) throw new Error("Legacy fixture expects 5–10 seats.");
  const game = createGame(code, "Player 0", 4, guestFor(0), "Jamaica");
  game.homeEntranceBlock = false;
  delete game.firstPlaceWins;
  const host = game.players[0];
  game.capacity = count;
  game.players = Array.from({ length: seated }, (_, i) => ({
    ...structuredClone(host), id: i === 0 ? host.id : `${host.id}-${i}`,
    name: `Player ${i}`, color: COLORS[i], pieces: [-1, -1, -1, -1],
  }));
  game.members = Object.fromEntries(game.players.map((p, i) => [p.id, guestFor(i)]));
  return game;
}
export function legacyPlaying(count: number, guestFor = (i: number) => `seat-${i}`, code = "LEGACY"): Game {
  const game = legacyLobby(count, guestFor, code);
  game.status = "playing";
  game.trackLength = count * 13;
  return game;
}
