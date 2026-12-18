import type { Room } from '@workspace/api-client-react';
import { ordinal } from '@workspace/ludi-engine';
import { FINISH_LABEL, resultModel, type ResultRow } from './result-model';
import { TrophyMark } from './result-header';
import './results.css';

/** Never infer finishing order from piece counts or from seat order. */
export function Standings({
  room,
  compact = false,
  canEndEarly = false,
  onEndEarly,
}: {
  room: Room;
  compact?: boolean;
  canEndEarly?: boolean;
  onEndEarly?: () => void;
}) {
  const { ranked, rows, first, nextPlace } = resultModel(room);
  if (compact) {
    if (!first) return null;
    const mine = ranked.find(r => r.isMe);
    return (
      <section className="rs-live" data-testid="panel-live-placings" aria-label="Game placings">
        <div className="rs-live-first" data-testid={`placing-${first.id}`}>
          <TrophyMark fill={first.fill} className="w-7 h-7 shrink-0" />
          <span className="rs-pill">1st</span>
          <b>{first.isMe ? 'You' : first.name}</b>
          {first.departed && <span className="text-[11px] opacity-75">(left, place kept)</span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rs-live-next" role="status">
            {mine && mine.place !== 1 ? `You: ${ordinal(mine.place!)} / ` : ''}Playing for {ordinal(nextPlace)}
          </span>
          {canEndEarly && onEndEarly && (
            <button
              type="button"
              onClick={onEndEarly}
              data-testid="button-end-after-first"
              title="End the game now and rank remaining players by their board progress"
              className="rounded-full border border-[#163b30] bg-[#163b30] px-2.5 py-1 text-[11px] font-extrabold text-[#fff6e6] hover:bg-[#0f8a43] transition-colors cursor-pointer"
            >
              End game now
            </button>
          )}
        </div>
        {ranked.length > 1 && <div className="rs-mini">
          {ranked.slice(1).map(r => (
            <span key={r.id} data-testid={`placing-${r.id}`}>
              <span className="rs-pill" style={{ background: '#fff7e0' }}>{ordinal(r.place!)}</span>
              <span className="rs-dot" style={{ background: r.fill }} /><em>{r.isMe ? 'You' : r.name}</em>
            </span>
          ))}
        </div>}
      </section>
    );
  }

  const podium = [ranked[1], ranked[0], ranked[2]].filter((r): r is ResultRow => !!r);
  return (
    <section className="rs-final" data-testid="panel-final-placings" aria-label="Game placings">
      {ranked.length === 0 && <p className="rs-honest">This table closed before anyone finished, so there is no podium.</p>}
      {podium.length > 0 && (
        <div className="rs-podium" aria-hidden="true">
          {[2, 1, 3].map(place => {
            const r = ranked[place - 1];
            if (!r) return <div key={place} />;
            return (
              <div key={r.id} className="rs-step" data-place={place}>
                <span className="rs-token" style={{ background: r.fill }}>
                  {place === 1 && <TrophyMark className="w-8 h-8" />}
                </span>
                <span className="rs-name">{r.isMe ? 'You' : r.name}</span>
                <span className="rs-block">{place}</span>
              </div>
            );
          })}
          <span className="rs-podium-base" />
        </div>
      )}
      <ol className="rs-list">
        {rows.map((r, i) => (
          <li key={r.id} className="rs-row" data-place={r.place ?? ''} data-kind={r.kind} data-me={r.isMe}
            style={{ animationDelay: `${0.05 * i}s` }} data-testid={`placing-${r.id}`}>
            <span className="rs-place">{r.place ? ordinal(r.place) : r.kind === 'forfeited' ? 'DNF' : '--'}</span>
            <span className="rs-dot" style={{ background: r.fill }} title={r.colorLabel} />
            <span className="rs-who"><span>{r.name}</span>{r.isMe && <span className="rs-you">YOU</span>}</span>
            <span className="rs-kind">
              {r.kind === 'progress' && typeof r.progressPct === 'number'
                ? `${r.homeCount ? `${r.homeCount}/4 home · ` : ''}${r.progressPct}% progress`
                : FINISH_LABEL[r.kind]}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
