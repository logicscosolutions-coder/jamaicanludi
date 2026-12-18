import { and, desc, eq, inArray } from "drizzle-orm";
import {
  db,
  gameRoundsTable,
  roundResultsTable,
  draftGameRoundsTable,
  draftRoundResultsTable,
} from "@workspace/db";

export interface HeadToHeadMatch {
  id: string;
  game: "ludi" | "draughts";
  roomCode: string;
  playedAt: string;
  yourOutcome: string;
  theirOutcome: string;
  winner: "you" | "them" | "draw" | "other";
}

export interface OpponentSummary {
  name: string;
  totalGames: number;
  ludiGames: number;
  draughtsGames: number;
  yourWins: number;
  theirWins: number;
  draws: number;
  ludiRecord: {
    games: number;
    yourWins: number;
    theirWins: number;
  };
  draughtsRecord: {
    games: number;
    yourWins: number;
    theirWins: number;
    draws: number;
  };
  lastPlayedAt: string;
  lastGameKind: "ludi" | "draughts";
  recentMatches: HeadToHeadMatch[];
}

export interface GameplayHistoryResponse {
  ludiSummary: {
    roundsPlayed: number;
    firstPlaces: number;
    podiums: number;
  };
  draughtsSummary: {
    gamesPlayed: number;
    wins: number;
    draws: number;
    losses: number;
  };
  opponents: OpponentSummary[];
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function describeLudiOutcome(finishKind: string, place: number | null): string {
  if (finishKind === "home") return place ? `${ordinal(place)} place` : "All four home";
  if (finishKind === "forfeit-win") return "Won by forfeit";
  if (finishKind === "last") return place ? `${ordinal(place)} place` : "Last remaining";
  if (finishKind === "forfeited") return "Forfeited";
  return "Unfinished";
}

function describeDraftOutcome(result: string): string {
  if (result === "win") return "Won";
  if (result === "loss") return "Lost";
  if (result === "draw") return "Draw";
  if (result === "forfeit-win") return "Won by forfeit";
  if (result === "forfeited") return "Forfeited";
  return "Unfinished";
}

export async function getGameplayHistory(
  account: string,
  opponentFilter?: string,
): Promise<GameplayHistoryResponse> {
  const filterNorm = opponentFilter?.trim().toLowerCase() || "";

  // 1. Fetch user's completed Ludi results only (ignore unfinished/abandoned rounds)
  const myLudiRows = await db
    .select({
      roundId: roundResultsTable.roundId,
      playerId: roundResultsTable.playerId,
      place: roundResultsTable.place,
      finishKind: roundResultsTable.finishKind,
      roomCode: gameRoundsTable.roomCode,
      startedAt: gameRoundsTable.startedAt,
      endedAt: gameRoundsTable.endedAt,
    })
    .from(roundResultsTable)
    .innerJoin(gameRoundsTable, eq(roundResultsTable.roundId, gameRoundsTable.id))
    .where(and(eq(roundResultsTable.userId, account), eq(gameRoundsTable.finished, true)))
    .orderBy(desc(gameRoundsTable.startedAt))
    .limit(200);

  // 2. Fetch user's completed Draughts results only (ignore unfinished/abandoned rounds)
  const myDraftRows = await db
    .select({
      roundId: draftRoundResultsTable.roundId,
      playerId: draftRoundResultsTable.playerId,
      result: draftRoundResultsTable.result,
      roomCode: draftGameRoundsTable.roomCode,
      startedAt: draftGameRoundsTable.startedAt,
      endedAt: draftGameRoundsTable.endedAt,
    })
    .from(draftRoundResultsTable)
    .innerJoin(draftGameRoundsTable, eq(draftRoundResultsTable.roundId, draftGameRoundsTable.id))
    .where(and(eq(draftRoundResultsTable.userId, account), eq(draftGameRoundsTable.finished, true)))
    .orderBy(desc(draftGameRoundsTable.startedAt))
    .limit(200);

  const ludiSummary = {
    roundsPlayed: myLudiRows.length,
    firstPlaces: myLudiRows.filter(r => r.finishKind === "home" && r.place === 1).length,
    podiums: myLudiRows.filter(r => r.finishKind === "home" && r.place !== null && r.place <= 3).length,
  };

  const draughtsSummary = {
    gamesPlayed: myDraftRows.length,
    wins: myDraftRows.filter(r => r.result === "win").length,
    draws: myDraftRows.filter(r => r.result === "draw").length,
    losses: myDraftRows.filter(r => r.result === "loss").length,
  };

  const ludiRoundIds = myLudiRows.map(r => r.roundId);
  const draftRoundIds = myDraftRows.map(r => r.roundId);

  const [ludiPeers, draftPeers] = await Promise.all([
    ludiRoundIds.length
      ? db
          .select({
            roundId: roundResultsTable.roundId,
            playerId: roundResultsTable.playerId,
            displayName: roundResultsTable.displayName,
            place: roundResultsTable.place,
            finishKind: roundResultsTable.finishKind,
          })
          .from(roundResultsTable)
          .where(inArray(roundResultsTable.roundId, ludiRoundIds))
      : Promise.resolve([]),
    draftRoundIds.length
      ? db
          .select({
            roundId: draftRoundResultsTable.roundId,
            playerId: draftRoundResultsTable.playerId,
            displayName: draftRoundResultsTable.displayName,
            result: draftRoundResultsTable.result,
          })
          .from(draftRoundResultsTable)
          .where(inArray(draftRoundResultsTable.roundId, draftRoundIds))
      : Promise.resolve([]),
  ]);

  const byKey = new Map<string, OpponentSummary>();

  function upsertOpponent(name: string, match: HeadToHeadMatch) {
    const trimmed = name.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (filterNorm && key !== filterNorm) return;

    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        name: trimmed,
        totalGames: 0,
        ludiGames: 0,
        draughtsGames: 0,
        yourWins: 0,
        theirWins: 0,
        draws: 0,
        ludiRecord: { games: 0, yourWins: 0, theirWins: 0 },
        draughtsRecord: { games: 0, yourWins: 0, theirWins: 0, draws: 0 },
        lastPlayedAt: match.playedAt,
        lastGameKind: match.game,
        recentMatches: [],
      };
      byKey.set(key, entry);
    }

    entry.totalGames += 1;
    if (match.game === "ludi") {
      entry.ludiGames += 1;
      entry.ludiRecord.games += 1;
      if (match.winner === "you") entry.ludiRecord.yourWins += 1;
      else if (match.winner === "them") entry.ludiRecord.theirWins += 1;
    } else {
      entry.draughtsGames += 1;
      entry.draughtsRecord.games += 1;
      if (match.winner === "you") entry.draughtsRecord.yourWins += 1;
      else if (match.winner === "them") entry.draughtsRecord.theirWins += 1;
      else if (match.winner === "draw") entry.draughtsRecord.draws += 1;
    }

    if (match.winner === "you") entry.yourWins += 1;
    else if (match.winner === "them") entry.theirWins += 1;
    else if (match.winner === "draw") entry.draws += 1;

    if (match.playedAt > entry.lastPlayedAt) {
      entry.lastPlayedAt = match.playedAt;
      entry.lastGameKind = match.game;
      entry.name = trimmed;
    }

    entry.recentMatches.push(match);
  }

  // Group Ludi head-to-head
  const myLudiByRound = new Map(myLudiRows.map(r => [r.roundId, r]));
  for (const peer of ludiPeers) {
    const mine = myLudiByRound.get(peer.roundId);
    if (!mine || peer.playerId === mine.playerId) continue;

    let winner: HeadToHeadMatch["winner"] = "other";
    if (mine.place !== null && peer.place !== null) {
      if (mine.place < peer.place) winner = "you";
      else if (peer.place < mine.place) winner = "them";
    } else if (mine.finishKind === "home" || mine.finishKind === "forfeit-win") {
      winner = "you";
    } else if (peer.finishKind === "home" || peer.finishKind === "forfeit-win") {
      winner = "them";
    }

    upsertOpponent(peer.displayName, {
      id: `ludi-${peer.roundId}-${peer.playerId}`,
      game: "ludi",
      roomCode: mine.roomCode,
      playedAt: (mine.endedAt ?? mine.startedAt).toISOString(),
      yourOutcome: describeLudiOutcome(mine.finishKind, mine.place),
      theirOutcome: describeLudiOutcome(peer.finishKind, peer.place),
      winner,
    });
  }

  // Group Draughts head-to-head
  const myDraftByRound = new Map(myDraftRows.map(r => [r.roundId, r]));
  for (const peer of draftPeers) {
    const mine = myDraftByRound.get(peer.roundId);
    if (!mine || peer.playerId === mine.playerId) continue;

    let winner: HeadToHeadMatch["winner"] = "other";
    if (mine.result === "win" || mine.result === "forfeit-win") winner = "you";
    else if (peer.result === "win" || peer.result === "forfeit-win") winner = "them";
    else if (mine.result === "draw") winner = "draw";

    upsertOpponent(peer.displayName, {
      id: `draft-${peer.roundId}-${peer.playerId}`,
      game: "draughts",
      roomCode: mine.roomCode,
      playedAt: (mine.endedAt ?? mine.startedAt).toISOString(),
      yourOutcome: describeDraftOutcome(mine.result),
      theirOutcome: describeDraftOutcome(peer.result),
      winner,
    });
  }

  const opponents = [...byKey.values()]
    .map(opp => ({
      ...opp,
      recentMatches: opp.recentMatches
        .sort((a, b) => (a.playedAt < b.playedAt ? 1 : -1))
        .slice(0, 10),
    }))
    .sort((a, b) => (a.lastPlayedAt < b.lastPlayedAt ? 1 : -1))
    .slice(0, 30);

  return {
    ludiSummary,
    draughtsSummary,
    opponents,
  };
}
