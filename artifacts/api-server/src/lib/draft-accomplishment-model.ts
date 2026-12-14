export type DraftDayActivity = {
  day: string;
  moves: number;
  captures: number;
  kings: number;
  firstAt: Date;
};

export type DraftResolvedGame = {
  roundId: string;
  result: string;
  securedAt: Date | null;
};

type Metric = "wins" | "games" | "moves" | "captures" | "kings" | "bestWins" | "bestDays" | "activeDays";
type Category = "victories" | "board" | "dedication";
type Definition = { id: string; title: string; description: string; category: Category; metric: Metric; target: number; points: number };

export const DRAFT_MILESTONES: Definition[] = [
  { id: "draft-first-win", title: "First Draughts victory", description: "Win a verified online Draughts game.", category: "victories", metric: "wins", target: 1, points: 50 },
  { id: "draft-five-wins", title: "Five-time champion", description: "Win five verified online Draughts games.", category: "victories", metric: "wins", target: 5, points: 100 },
  { id: "draft-twenty-wins", title: "Board master", description: "Win 20 verified online Draughts games.", category: "victories", metric: "wins", target: 20, points: 250 },
  { id: "draft-ten-games", title: "Ten games played", description: "Complete ten online Draughts games, including draws.", category: "victories", metric: "games", target: 10, points: 100 },
  { id: "draft-fifty-games", title: "Always ready for a match", description: "Complete 50 online Draughts games, including draws.", category: "victories", metric: "games", target: 50, points: 250 },
  ...([2, 3, 5] as const).map((target, i): Definition => ({
    id: `draft-win-streak-${target}`,
    title: ["Back-to-back Draughts", "Three in a row", "Unstoppable five"][i]!,
    description: `Win ${target} consecutive verified online Draughts games.`,
    category: "victories", metric: "bestWins", target, points: [75, 150, 300][i]!,
  })),
  ...([10, 100, 500] as const).map((target, i): Definition => ({
    id: `draft-moves-${target}`,
    title: ["Finding your rhythm", "Making moves", "Board veteran"][i]!,
    description: `Complete ${target} legal human moves in online Draughts games.`,
    category: "board", metric: "moves", target, points: [25, 75, 200][i]!,
  })),
  ...([1, 10, 50] as const).map((target, i): Definition => ({
    id: `draft-captures-${target}`,
    title: ["First capture", "Sharp eye", "Capture specialist"][i]!,
    description: `Capture ${target} opposing pieces in verified online games.`,
    category: "board", metric: "captures", target, points: [25, 75, 200][i]!,
  })),
  ...([1, 5, 25] as const).map((target, i): Definition => ({
    id: `draft-kings-${target}`,
    title: ["Crowned at last", "King maker", "Royal procession"][i]!,
    description: `Crown ${target} of your pieces in verified online games.`,
    category: "board", metric: "kings", target, points: [25, 75, 200][i]!,
  })),
  ...([3, 7, 30] as const).map((target, i): Definition => ({
    id: `draft-day-streak-${target}`,
    title: ["Three-day rhythm", "A week at the board", "Thirty-day regular"][i]!,
    description: `Make a legal human move on ${target} consecutive Jamaica calendar days.`,
    category: "dedication", metric: "bestDays", target, points: [50, 100, 300][i]!,
  })),
  { id: "draft-active-days-50", title: "A familiar face at the board", description: "Make legal online Draughts moves on 50 different days.", category: "dedication", metric: "activeDays", target: 50, points: 200 },
];

const DAY_MS = 86_400_000;

/** Jamaica remains UTC−5 year-round; device timezone changes do not affect progress. */
export function jamaicaDraftDay(at: Date): string {
  return new Date(at.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
}

function dayNumber(day: string) { return Date.parse(`${day}T00:00:00Z`) / DAY_MS; }
function shiftDay(day: string, offset: number) { return new Date((dayNumber(day) + offset) * DAY_MS).toISOString().slice(0, 10); }

export function draftAccomplishmentProgress(
  activity: DraftDayActivity[],
  games: DraftResolvedGame[],
  awards: Map<string, Date>,
  now: Date,
) {
  const today = jamaicaDraftDay(now);
  const sortedDays = [...activity].sort((a, b) => a.day.localeCompare(b.day));
  const resolved = games.filter(g => g.securedAt && g.result !== "unfinished")
    .sort((a, b) => a.securedAt!.getTime() - b.securedAt!.getTime() || a.roundId.localeCompare(b.roundId));
  const metrics: Record<Metric, number> = {
    wins: 0, games: 0, moves: 0, captures: 0, kings: 0,
    bestWins: 0, bestDays: 0, activeDays: sortedDays.length,
  };
  const historicalDates = new Map<string, Date>();
  const crossed = (metric: Metric, at: Date) => {
    for (const goal of DRAFT_MILESTONES) {
      if (goal.metric === metric && metrics[metric] >= goal.target && !historicalDates.has(goal.id)) historicalDates.set(goal.id, at);
    }
  };
  let currentWins = 0;
  for (const game of resolved) {
    if (["win", "loss", "draw"].includes(game.result)) {
      metrics.games++;
      crossed("games", game.securedAt!);
    }
    if (game.result === "win") {
      metrics.wins++;
      currentWins++;
      crossed("wins", game.securedAt!);
    } else {
      currentWins = 0;
    }
    metrics.bestWins = Math.max(metrics.bestWins, currentWins);
    crossed("bestWins", game.securedAt!);
  }
  let consecutive = 0;
  let previous: string | null = null;
  for (const d of sortedDays) {
    metrics.moves += d.moves;
    metrics.captures += d.captures;
    metrics.kings += d.kings;
    consecutive = previous && dayNumber(d.day) - dayNumber(previous) === 1 ? consecutive + 1 : 1;
    metrics.bestDays = Math.max(metrics.bestDays, consecutive);
    previous = d.day;
  }
  const currentDays = previous === today || previous === shiftDay(today, -1) ? consecutive : 0;
  const activityToday = sortedDays.find(d => d.day === today);
  const milestones = DRAFT_MILESTONES.map(({ metric, ...goal }) => ({
    ...goal,
    progress: Math.min(goal.target, metrics[metric]),
    earnedAt: (awards.get(goal.id) ?? historicalDates.get(goal.id))?.toISOString() ?? null,
  }));
  const earned = milestones.filter(m => m.earnedAt);
  const points = earned.reduce((sum, m) => sum + m.points, 0);
  return {
    summary: { points, level: Math.floor(points / 250) + 1, earned: earned.length, total: milestones.length },
    totals: {
      moves: metrics.moves, captures: metrics.captures, kings: metrics.kings,
      activeDays: metrics.activeDays, wins: metrics.wins, finishes: metrics.games,
    },
    streaks: { currentWins, bestWins: metrics.bestWins, currentDays, bestDays: metrics.bestDays },
    daily: {
      day: today,
      timeZone: "America/Jamaica",
      resetAt: new Date(Date.parse(`${today}T00:00:00-05:00`) + DAY_MS).toISOString(),
      playedToday: (activityToday?.moves ?? 0) > 0,
      week: Array.from({ length: 7 }, (_, i) => {
        const day = shiftDay(today, i - 6);
        return { day, active: sortedDays.some(d => d.day === day) };
      }),
      goals: [
        { id: "draft-daily-moves", title: "Make five moves", progress: Math.min(activityToday?.moves ?? 0, 5), target: 5 },
        { id: "draft-daily-capture", title: "Capture one piece", progress: Math.min(activityToday?.captures ?? 0, 1), target: 1 },
        { id: "draft-daily-king", title: "Crown one king", progress: Math.min(activityToday?.kings ?? 0, 1), target: 1 },
      ],
    },
    milestones,
  };
}
