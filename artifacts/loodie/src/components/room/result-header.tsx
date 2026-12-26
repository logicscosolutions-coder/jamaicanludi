import type { Room } from '@workspace/api-client-react';
import { resultModel } from './result-model';
import { colorOf } from '@/lib/game';
import './results.css';

export function TrophyMark({ fill = '#f2bd54', className }: { fill?: string; className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d="M14 6 L22 16 L32 4 L42 16 L50 6 L48 22 H16 Z" fill="#f2bd54" stroke="#142622" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M17 24 H47 V30 C47 40 40 46 32 46 C24 46 17 40 17 30 Z" fill={fill} stroke="#142622" strokeWidth="2.5" />
      <path d="M17 28 H10 C10 36 14 38 18 38 M47 28 H54 C54 36 50 38 46 38" fill="none" stroke="#142622" strokeWidth="2.5" />
      <rect x="28" y="46" width="8" height="7" fill="#142622" />
      <rect x="20" y="53" width="24" height="7" rx="2" fill="#0d6b3c" stroke="#142622" strokeWidth="2.5" />
      <text x="32" y="38" textAnchor="middle" fontFamily="Bowlby One, serif" fontSize="12" fill={colorOf(fill).ink}>1</text>
    </svg>
  );
}

/** Shared result title for online and practice tables. */
export function ResultHeader({ room }: { room: Room }) {
  const { first, ranked } = resultModel(room);
  const mode = !first ? 'closed' : first.kind === 'home' ? 'home' : 'forfeit';
  const rankedByProgress = room.status === 'finished' && ranked.some(r => r.kind === 'progress');
  const firstOnlyEnd = room.status === 'finished' && room.firstPlaceWins === true && mode === 'home';
  const stopped = !!room.endedEarly && mode !== 'home';
  const kicker = stopped ? 'Game ended early' : firstOnlyEnd ? 'First place only' : rankedByProgress ? 'Ended after 1st place' : mode === 'home' ? '1st place - all four home' : mode === 'forfeit' ? '1st place - won by forfeit' : 'Table closed';
  const title = !first ? 'Game over' : stopped ? (first.isMe ? 'You were leading!' : `${first.name} was leading!`) : first.isMe ? 'You take 1st!' : `${first.name} takes 1st!`;
  return (
    <div className="rh" data-mode={mode} data-testid="panel-result-header">
      {mode !== 'closed' && <span className="rh-shine" />}
      <div className="rh-row">
        {first && <TrophyMark fill={first.fill} className="rh-trophy" />}
        <div className="min-w-0">
          <p className="rh-kicker" data-testid="text-result-kind">{kicker}</p>
          <h2 className="rh-title" data-testid="text-winner">{title}</h2>
          <p className="rh-sub">
            {first ? <>
              <span className="rs-dot" style={{ background: first.fill }} />
              {stopped ? 'Ranked by board progress. This game does not count as a win.'
                : rankedByProgress ? 'Remaining players ranked by likelihood of winning (board progress).'
                : firstOnlyEnd ? 'The game ended here. No other places were awarded.'
                : mode === 'home' ? 'Raced every piece into Heaven.' : 'Last one standing after the others left.'}
            </> : 'No first place was recorded for this table.'}
          </p>
        </div>
      </div>
    </div>
  );
}
