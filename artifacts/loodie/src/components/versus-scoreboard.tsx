import type { OpponentSummary } from '@/lib/gameplay-history-api';

type Winner = OpponentSummary['recentMatches'][number]['winner'];

const FORM: Record<Winner, { letter: string; label: string; className: string }> = {
  you: { letter: 'W', label: 'You won', className: 'bg-[#19a353] text-white' },
  them: { letter: 'L', label: 'You lost', className: 'bg-[#d9342b] text-white' },
  draw: { letter: 'D', label: 'Draw', className: 'bg-[#f6c218] text-[#1a1410]' },
  other: { letter: '–', label: 'No point', className: 'bg-white/15 text-white' },
};

function Fighter({ name, color, leading }: { name: string; color: string; leading: boolean }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1.5">
      <span className="relative">
        {leading && <span className="absolute -top-4 left-1/2 -translate-x-1/2 text-lg leading-none" aria-hidden="true">👑</span>}
        <span className={`flex h-16 w-16 items-center justify-center rounded-full border-4 font-display text-3xl text-white ${leading ? 'border-[#f6c218] shadow-[0_0_18px_rgba(246,194,24,.6)]' : 'border-white/25'}`}
          style={{ background: color }} aria-hidden="true">{[...name.trim()][0]?.toUpperCase() ?? '?'}</span>
      </span>
      <span className="max-w-full truncate text-sm font-extrabold">{name}</span>
    </div>
  );
}

/** Head-to-head scoreboard. Without history it shows the match-up at 0–0. */
export function VersusScoreboard({ name, opponent, showScore = true }: { name: string; opponent?: OpponentSummary; showScore?: boolean }) {
  const mine = opponent?.yourWins ?? 0;
  const theirs = opponent?.theirWins ?? 0;
  const draws = opponent?.draws ?? 0;
  const lead = mine - theirs;
  const verdict = !opponent ? 'First showdown'
    : lead > 0 ? `You lead by ${lead}`
    : lead < 0 ? `${name} leads by ${-lead}`
    : 'Dead even';
  // Matches arrive newest first.
  const matches = opponent?.recentMatches ?? [];
  const holder = matches[0]?.winner;
  let streak = 0;
  while (streak < matches.length && matches[streak]!.winner === holder) streak++;
  const streakText = streak < 2 ? null
    : holder === 'you' ? `🔥 You've won the last ${streak}`
    : holder === 'them' ? `🔥 ${name} has won the last ${streak}`
    : null;
  const form = matches.slice(0, 5).reverse();

  return (
    <div className="overflow-hidden rounded-2xl bg-[linear-gradient(115deg,#0d5c34_0%,#10261f_50%,#7d201b_100%)] p-4 text-[#fffdf5]" data-testid="card-versus">
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 pt-3">
        <Fighter name="You" color="#19a353" leading={lead > 0} />
        <div className="pb-7 text-center">
          {showScore && (
            <p className="font-display text-5xl leading-none tabular-nums" aria-label={`Score: you ${mine}, ${name} ${theirs}`}>
              {mine}<span className="px-1.5 text-white/40">–</span>{theirs}
            </p>
          )}
          <p className="mt-1 font-display text-lg italic text-[#f6c218]">VS</p>
        </div>
        <Fighter name={name} color="#d9342b" leading={lead < 0} />
      </div>

      {showScore && (
        <div className="mt-3 text-center">
          <p className="font-display text-xl text-[#f6c218]" data-testid="text-versus-verdict">{verdict}</p>
          {streakText && <p className="mt-0.5 text-sm font-bold">{streakText}</p>}
          {!opponent && <p className="mt-0.5 text-xs text-white/75">Finish a game together while signed in to put the first point on the board.</p>}
        </div>
      )}

      {opponent && (
        <>
          {mine + theirs > 0 && (
            <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-white/15" aria-hidden="true">
              <div className="bg-[#2fd173]" style={{ width: `${(mine / (mine + theirs)) * 100}%` }} />
              <div className="flex-1 bg-[#ff5a4f]" />
            </div>
          )}
          {form.length > 0 && (
            <div className="mt-3 flex items-center justify-center gap-1.5">
              <span className="mr-1 text-[10px] font-extrabold uppercase tracking-wider text-white/70">Your last {form.length}</span>
              {form.map(m => (
                <span key={m.id} title={FORM[m.winner].label} aria-label={FORM[m.winner].label}
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-extrabold ${FORM[m.winner].className}`}>{FORM[m.winner].letter}</span>
              ))}
            </div>
          )}
          <p className="mt-3 text-center text-[11px] text-white/70">
            One point for each game where you finish higher{draws > 0 ? ` · ${draws} ${draws === 1 ? 'draw' : 'draws'}` : ''}
          </p>
        </>
      )}
    </div>
  );
}
