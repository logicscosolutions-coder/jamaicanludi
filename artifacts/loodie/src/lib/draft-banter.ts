import type { DraftDifficulty } from '@workspace/ludi-engine/draft';

export type BanterTrigger =
  | 'cpu_capture'
  | 'player_capture'
  | 'cpu_king'
  | 'player_king'
  | 'cpu_huff'
  | 'cpu_win'
  | 'player_win';

const PERSONA_NAME: Record<DraftDifficulty, string> = {
  easy: 'Verandah Warm-up',
  standard: 'Yard Regular',
  hard: 'Corner Boss',
  champion: 'Grand Master',
};

const LINES: Record<DraftDifficulty, Record<BanterTrigger, readonly string[]>> = {
  easy: {
    cpu_capture: ['Got one! Watch the corners.', 'Nice warm-up — took that man.'],
    player_capture: ['Wicked move! You caught me napping.', 'Clean take! Keep going.'],
    cpu_king: ['Crown me! Flying King on deck.', 'Made it across — King time!'],
    player_king: ['Respect! You crowned a Flying King.', 'Big move — watch that King fly!'],
    cpu_huff: ['Careful! You left a take open.', 'Mandatory capture — had to lift that one.'],
    cpu_win: ['Good game! Run it back anytime.', 'Close table — fancy a rematch?'],
    player_win: ['Well played! Ready for Standard?', 'You swept the verandah! Big win.'],
  },
  standard: {
    cpu_capture: ['A suh! Hand over that man.', 'Clean jump — one less on the board.'],
    player_capture: ['Alright, alright — nice eye!', 'Yuh sharp! I’ll get that back.'],
    cpu_king: ['King deh yah! Watch every diagonal.', 'Flying King unlocked — mind yuh back!'],
    player_king: ['Big crown! Now the real game starts.', 'Respect — Flying King on the board!'],
    cpu_huff: ['Missed the take — off the board!', 'Can’t skip a jump in the yard!'],
    cpu_win: ['Yard regular takes the set! Rematch?', 'Board locked! Ready to run it back?'],
    player_win: ['Big victory! You own this verandah.', 'Clean win — Corner Boss is waiting!'],
  },
  hard: {
    cpu_capture: ['Walked right into the trap.', 'Every square counts — mine now.'],
    player_capture: ['Not bad… let’s see how you hold it.', 'Good take. Don’t blink next turn.'],
    cpu_king: ['Corner Boss crowned! Full diagonal control.', 'Flying King online — nowhere to hide.'],
    player_king: ['Earned that crown. Let’s trade kings!', 'Sharp play — respect the crown.'],
    cpu_huff: ['Skipped a capture? That piece is mine.', 'No free passes at the corner table.'],
    cpu_win: ['Corner Boss holds the table. Run it back!', 'Tough battle — try that line again.'],
    player_win: ['Respect! You beat the Corner Boss.', 'Serious play — Grand Master is next!'],
  },
  champion: {
    cpu_capture: ['Calculated. One piece down.', 'Precision take — watch the next two moves.'],
    player_capture: ['Strong read. Let’s test your endgame.', 'Sharp eye — worthy of a Grand Master table.'],
    cpu_king: ['Grand Master crowned. Every diagonal is live.', 'Flying King on the board — defend carefully.'],
    player_king: ['Impressive. A Flying King against the Grand Master!', 'Well earned crown — let’s see the finish.'],
    cpu_huff: ['Missed capture — Grand Master takes the penalty.', 'Mandatory capture enforced. Focus up.'],
    cpu_win: ['Grand Master prevails. Ready for round two?', 'Championship line — come back stronger!'],
    player_win: ['UNBELIEVABLE! You defeated the Grand Master!', 'New Yard Champion! Share that victory card!'],
  },
};

export function cpuPersonaName(difficulty: DraftDifficulty): string {
  return PERSONA_NAME[difficulty];
}

export function pickCpuBanter(difficulty: DraftDifficulty, trigger: BanterTrigger, seed: number): { speaker: string; text: string } {
  const pool = LINES[difficulty][trigger];
  const idx = Math.abs(seed) % pool.length;
  return {
    speaker: PERSONA_NAME[difficulty],
    text: pool[idx],
  };
}

export interface DraftSeriesScore {
  leftWins: number;
  rightWins: number;
  draws: number;
}

const SERIES_PREFIX = 'loodie:draft:series:';

export function readDraftSeries(key: string): DraftSeriesScore {
  try {
    const raw = window.sessionStorage.getItem(`${SERIES_PREFIX}${key}`);
    if (!raw) return { leftWins: 0, rightWins: 0, draws: 0 };
    const parsed = JSON.parse(raw) as Partial<DraftSeriesScore>;
    return {
      leftWins: typeof parsed.leftWins === 'number' && parsed.leftWins >= 0 ? parsed.leftWins : 0,
      rightWins: typeof parsed.rightWins === 'number' && parsed.rightWins >= 0 ? parsed.rightWins : 0,
      draws: typeof parsed.draws === 'number' && parsed.draws >= 0 ? parsed.draws : 0,
    };
  } catch {
    return { leftWins: 0, rightWins: 0, draws: 0 };
  }
}

export function recordDraftSeriesResult(
  key: string,
  outcome: 'left' | 'right' | 'draw',
): DraftSeriesScore {
  const current = readDraftSeries(key);
  const next: DraftSeriesScore = {
    leftWins: current.leftWins + (outcome === 'left' ? 1 : 0),
    rightWins: current.rightWins + (outcome === 'right' ? 1 : 0),
    draws: current.draws + (outcome === 'draw' ? 1 : 0),
  };
  try {
    window.sessionStorage.setItem(`${SERIES_PREFIX}${key}`, JSON.stringify(next));
  } catch { /* ignore storage restrictions */ }
  return next;
}
