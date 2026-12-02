export type DayActivity = { day: string; moves: number; kills: number; blocks: number; heaven: number; firstAt: Date };
export type ResolvedRound = { roundId: string; finishKind: string; place: number | null; securedAt: Date | null };
type Metric = "wins" | "finishes" | "moves" | "kills" | "blocks" | "heaven" | "bestWins" | "bestDays" | "activeDays";
type Definition = { id: string; title: string; description: string; category: "victories" | "board" | "dedication"; metric: Metric; target: number; points: number };
export const MILESTONES: Definition[] = [
  { id: "first-win", title: "First taste of victory", description: "Bring all four pieces home first in a verified online round.", category: "victories", metric: "wins", target: 1, points: 50 },
  { id: "five-wins", title: "Five-time champion", description: "Earn five normal first-place finishes online.", category: "victories", metric: "wins", target: 5, points: 100 },
  { id: "twenty-wins", title: "Table champion", description: "Earn 20 normal first-place finishes online.", category: "victories", metric: "wins", target: 20, points: 250 },
  { id: "ten-finishes", title: "Home ten times", description: "Bring all four pieces home in ten verified rounds, at any place.", category: "victories", metric: "finishes", target: 10, points: 100 },
  { id: "fifty-finishes", title: "Finish what you started", description: "Bring all four pieces home in 50 verified rounds.", category: "victories", metric: "finishes", target: 50, points: 250 },
  ...([2, 3, 5] as const).map((target, i): Definition => ({ id: `win-streak-${target}`, title: ["Back to back", "Hat-trick", "Unstoppable five"][i]!, description: `Win ${target} consecutive resolved online rounds with all four pieces home first.`, category: "victories", metric: "bestWins", target, points: [75, 150, 300][i]! })),
  ...([10, 100, 500] as const).map((target, i): Definition => ({ id: `moves-${target}`, title: ["Finding your rhythm", "Making moves", "Board veteran"][i]!, description: `Complete ${target} legal piece moves online.`, category: "board", metric: "moves", target, points: [25, 75, 200][i]! })),
  ...([1, 10, 50] as const).map((target, i): Definition => ({ id: `kills-${target}`, title: ["Back to base!", "No easy passage", "King of the kills"][i]!, description: `Send opponents' pieces back to base ${target} ${target === 1 ? "time" : "times"}.`, category: "board", metric: "kills", target, points: [25, 75, 200][i]! })),
  ...([1, 10, 25] as const).map((target, i): Definition => ({ id: `blocks-${target}`, title: ["Road closed", "Hold your corner", "Master blocker"][i]!, description: `Form a block ${target} ${target === 1 ? "time" : "times"} in committed online play.`, category: "board", metric: "blocks", target, points: [25, 75, 150][i]! })),
  ...([1, 10, 50] as const).map((target, i): Definition => ({ id: `heaven-${target}`, title: ["Heaven bound", "Flag regular", "Heaven knows your name"][i]!, description: `Bring ${target} ${target === 1 ? "piece" : "pieces"} to Heaven with an exact count.`, category: "board", metric: "heaven", target, points: [25, 75, 200][i]! })),
  ...([3, 7, 30] as const).map((target, i): Definition => ({ id: `daily-streak-${target}`, title: ["Three-day rhythm", "A week at the table", "Thirty-day regular"][i]!, description: `Make at least one legal online piece move on ${target} consecutive Jamaica calendar days.`, category: "dedication", metric: "bestDays", target, points: [50, 100, 300][i]! })),
  { id: "active-days-50", title: "Always welcome at the table", description: "Play a legal online piece move on 50 different days. They do not need to be consecutive.", category: "dedication", metric: "activeDays", target: 50, points: 200 },
];

const DAY = 86_400_000;
/** Jamaica is UTC−5 year-round. Device time and changing device zones cannot award days. */
export function jamaicaDay(at: Date) { return new Date(at.getTime() - 5 * 3_600_000).toISOString().slice(0, 10); }
function dayNumber(day: string) { return Date.parse(`${day}T00:00:00Z`) / DAY; }
function shiftDay(day: string, offset: number) { return new Date((dayNumber(day) + offset) * DAY).toISOString().slice(0, 10); }

export function accomplishmentProgress(days: DayActivity[], rounds: ResolvedRound[], awards: Map<string, Date>, now: Date) {
  const today = jamaicaDay(now);
  const sortedDays = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const resolved = rounds.filter(r => r.securedAt && r.finishKind !== "unfinished")
    .sort((a, b) => a.securedAt!.getTime() - b.securedAt!.getTime() || a.roundId.localeCompare(b.roundId));
  const metrics: Record<Metric, number> = { wins: 0, finishes: 0, moves: 0, kills: 0, blocks: 0, heaven: 0, bestWins: 0, bestDays: 0, activeDays: sortedDays.length };
  const historicalDates = new Map<string, Date>();
  const crossed = (metric: Metric, at: Date) => {
    for (const goal of MILESTONES) if (goal.metric === metric && metrics[metric] >= goal.target && !historicalDates.has(goal.id)) historicalDates.set(goal.id, at);
  };
  let currentWins = 0;
  for (const r of resolved) {
    if (r.finishKind === "home") { metrics.finishes++; crossed("finishes", r.securedAt!); }
    if (r.finishKind === "home" && r.place === 1) { metrics.wins++; currentWins++; crossed("wins", r.securedAt!); }
    else currentWins = 0; // Last place, departure and forfeit wins all end a competitive win streak.
    metrics.bestWins = Math.max(metrics.bestWins, currentWins);
    crossed("bestWins", r.securedAt!);
  }
  let consecutive = 0;
  let previous: string | null = null;
  for (const d of sortedDays) {
    for (const key of ["moves", "kills", "blocks", "heaven"] as const) metrics[key] += d[key];
    consecutive = previous && dayNumber(d.day) - dayNumber(previous) === 1 ? consecutive + 1 : 1;
    metrics.bestDays = Math.max(metrics.bestDays, consecutive);
    previous = d.day;
  }
  const currentDays = previous === today || previous === shiftDay(today, -1) ? consecutive : 0;
  const activity = sortedDays.find(d => d.day === today);
  const milestones = MILESTONES.map(({ metric, ...goal }) => ({
    ...goal, progress: Math.min(goal.target, metrics[metric]),
    earnedAt: (awards.get(goal.id) ?? historicalDates.get(goal.id))?.toISOString() ?? null,
  }));
  const earned = milestones.filter(m => m.earnedAt);
  const points = earned.reduce((sum, m) => sum + m.points, 0);
  return {
    summary: { points, level: Math.floor(points / 250) + 1, earned: earned.length, total: milestones.length },
    totals: { moves: metrics.moves, kills: metrics.kills, blocks: metrics.blocks, heaven: metrics.heaven, activeDays: metrics.activeDays, wins: metrics.wins, finishes: metrics.finishes },
    streaks: { currentWins, bestWins: metrics.bestWins, currentDays, bestDays: metrics.bestDays },
    daily: {
      day: today, timeZone: "America/Jamaica", resetAt: new Date(Date.parse(`${today}T00:00:00-05:00`) + DAY).toISOString(),
      playedToday: !!activity,
      week: Array.from({ length: 7 }, (_, i) => { const day = shiftDay(today, i - 6); return { day, active: sortedDays.some(d => d.day === day) }; }),
      goals: [
        { id: "daily-moves", title: "Make five moves", progress: Math.min(activity?.moves ?? 0, 5), target: 5 },
        { id: "daily-kill", title: "Send one piece back to base", progress: Math.min(activity?.kills ?? 0, 1), target: 1 },
        { id: "daily-heaven", title: "Bring one piece to Heaven", progress: Math.min(activity?.heaven ?? 0, 1), target: 1 },
      ],
    },
    milestones,
  };
}
