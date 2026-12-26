import type { Game } from "@workspace/ludi-engine";

export type FinishKind = "home" | "forfeit-win" | "last" | "forfeited" | "unfinished";

export function seatAccessAllowed(owner: string | null | undefined, account: string | null) {
  return !owner || owner === account;
}

/** The engine's committed order, never a nickname, seat number or client claim. */
export function personalOutcomes(game: Game) {
  const order = game.finishOrder ?? [];
  return game.players.map(player => {
    // A game stopped early awards no wins or places on anyone's record,
    // except to players who had already brought every piece home.
    if (game.endedEarly && !player.pieces.every(pos => pos === game.trackLength + 5)) {
      return { playerId: player.id, place: null, finishKind: (game.departed.includes(player.id) ? "forfeited" : "unfinished") as FinishKind };
    }
    const index = order.indexOf(player.id);
    const place = index < 0 ? null : index + 1;
    let finishKind: FinishKind = "unfinished";
    if (place !== null) {
      if (player.pieces.every(pos => pos === game.trackLength + 5)) finishKind = "home";
      else if (place === 1) finishKind = "forfeit-win";
      else finishKind = "last";
    } else if (game.departed.includes(player.id)) finishKind = "forfeited";
    return { playerId: player.id, place, finishKind };
  });
}

export function achievementProgress(wins: number, finishes: number, winDates: Date[], finishDates: Date[]) {
  return [
    { id: "first-win", title: "First taste of victory", description: "Bring all four pieces home first in a verified online game.", count: wins, target: 1, dates: winDates },
    { id: "five-wins", title: "Five-time champion", description: "Earn five normal first-place wins online.", count: wins, target: 5, dates: winDates },
    { id: "ten-finishes", title: "Home ten times", description: "Bring all four pieces home in ten verified online games, at any place.", count: finishes, target: 10, dates: finishDates },
  ].map(({ count, dates, ...badge }) => ({
    ...badge, progress: Math.min(count, badge.target),
    earnedAt: count >= badge.target ? dates[badge.target - 1]?.toISOString() ?? null : null,
  }));
}
