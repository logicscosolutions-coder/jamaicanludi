export interface HeadToHeadMatch {
  id: string;
  game: 'ludi' | 'draughts';
  roomCode: string;
  playedAt: string;
  yourOutcome: string;
  theirOutcome: string;
  winner: 'you' | 'them' | 'draw' | 'other';
}

export interface OpponentSummary {
  name: string;
  totalGames: number;
  ludiGames: number;
  draughtsGames: number;
  yourWins: number;
  theirWins: number;
  draws: number;
  ludiRecord?: {
    games: number;
    yourWins: number;
    theirWins: number;
  };
  draughtsRecord?: {
    games: number;
    yourWins: number;
    theirWins: number;
    draws: number;
  };
  lastPlayedAt: string;
  lastGameKind: 'ludi' | 'draughts';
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

const API_BASE = `${import.meta.env.BASE_URL}api`;

export async function fetchGameplayHistory(opponent?: string): Promise<GameplayHistoryResponse> {
  const qs = opponent ? `?opponent=${encodeURIComponent(opponent)}` : '';
  const res = await fetch(`${API_BASE}/me/gameplay-history${qs}`, {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  const data = await res.json().catch(() => ({})) as GameplayHistoryResponse & { error?: string };
  if (!res.ok) {
    const err = new Error(data.error || 'Could not load gameplay history.') as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}
