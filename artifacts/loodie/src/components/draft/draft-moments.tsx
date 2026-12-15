import { Crown } from 'lucide-react';
import type { DraftCoord, DraftPiece, DraftSide } from '@workspace/ludi-engine/draft';
import './draft-moments.css';

export type DraftMomentKind = 'capture' | 'huff' | 'king' | 'win';

export interface DraftMoment {
  id: string;
  kind: DraftMomentKind;
  title: string;
  text: string;
  side: DraftSide;
  at?: DraftCoord;
  removedPiece?: DraftPiece;
}

const CAPTURE_SPARKS = Array.from({ length: 10 }, (_, i) => {
  const a = (i / 10) * Math.PI * 2;
  const r = 85 + (i % 3) * 28;
  return {
    dx: Math.cos(a) * r,
    dy: Math.sin(a) * r,
    fill: ['#f6c218', '#f2584c', '#fff7e0'][i % 3],
    d: (i % 3) * 0.04,
  };
});

const KING_SPARKS = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  const r = 110 + (i % 3) * 35;
  return {
    dx: Math.cos(a) * r,
    dy: Math.sin(a) * r,
    fill: ['#f6c218', '#0f8a43', '#fff7e0'][i % 3],
    d: (i % 4) * 0.05,
  };
});

const WIN_CONFETTI = Array.from({ length: 24 }, (_, i) => ({
  x: 24 + ((i * 67) % 750),
  d: (i % 6) * 0.08,
  rot: (i * 53) % 360,
  fill: ['#f6c218', '#0f8a43', '#142622', '#fff7e0', '#f2584c'][i % 5],
}));

function toVisualCoord(coord: DraftCoord, flipped: boolean): { vr: number; vc: number } {
  return flipped ? { vr: 7 - coord.r, vc: 7 - coord.c } : { vr: coord.r, vc: coord.c };
}

export function DraftMomentBanner({ moment }: { moment: DraftMoment }) {
  return (
    <div
      key={moment.id}
      className="dm-notice"
      data-kind={moment.kind}
      data-testid="draft-moment-banner"
      role="status"
      aria-live="polite"
    >
      <span className="dm-shine" aria-hidden="true" />
      <span
        className="dm-chip"
        style={{ background: moment.side === 'dark' ? '#1a1410' : '#d9342b' }}
        aria-hidden="true"
      />
      <span className="dm-title">{moment.title}</span>
      <span className="dm-text">{moment.text}</span>
    </div>
  );
}

export function DraftMomentBoardEffect({
  moment,
  flipped = false,
}: {
  moment: DraftMoment;
  flipped?: boolean;
}) {
  const visual = moment.at ? toVisualCoord(moment.at, flipped) : { vr: 3.5, vc: 3.5 };
  const cx = moment.at ? visual.vc * 100 + 50 : 400;
  const cy = moment.at ? visual.vr * 100 + 50 : 400;

  return (
    <>
      {moment.removedPiece && moment.at && (
        <div
          key={`ghost-${moment.id}`}
          className="dm-vanish-wrap"
          style={{
            transform: `translate3d(${visual.vc * 100}%, ${visual.vr * 100}%, 0)`,
          }}
          aria-hidden="true"
        >
          <span
            className={`dm-vanish-disc ${
              moment.removedPiece.side === 'dark'
                ? 'bg-gradient-to-br from-[#3a3632] to-[#141210] border-[#e8b952]'
                : 'bg-gradient-to-br from-[#f2584c] to-[#b51f18] border-[#fff6e6]'
            }`}
          >
            {moment.removedPiece.king && (
              <Crown
                className={`h-[52%] w-[52%] ${
                  moment.removedPiece.side === 'dark' ? 'text-[#f6c218]' : 'text-[#fff6e6]'
                }`}
              />
            )}
          </span>
        </div>
      )}

      <div
        key={`fx-${moment.id}`}
        className={`dm-board-fx dm-fx-${moment.kind}`}
        aria-hidden="true"
        data-testid="draft-moment-effect"
      >
        <svg viewBox="0 0 800 800">
          {(moment.kind === 'capture' || moment.kind === 'huff') && (
            <>
              <circle className="dm-ring" cx={cx} cy={cy} r="44" />
              <circle className="dm-ring b" cx={cx} cy={cy} r="44" />
              <path className="dm-slash" d={`M${cx - 48} ${cy - 48} L${cx + 48} ${cy + 48}`} />
              <path
                className="dm-slash"
                d={`M${cx + 48} ${cy - 48} L${cx - 48} ${cy + 48}`}
                style={{ animationDelay: '0.07s, 0.18s' }}
              />
              <path className="dm-slash accent" d={`M${cx - 48} ${cy - 48} L${cx + 48} ${cy + 48}`} />
              <path
                className="dm-slash accent"
                d={`M${cx + 48} ${cy - 48} L${cx - 48} ${cy + 48}`}
                style={{ animationDelay: '0.07s, 0.18s' }}
              />
              {CAPTURE_SPARKS.map((s, i) => (
                <rect
                  key={i}
                  className="dm-spark"
                  x={cx - 7}
                  y={cy - 7}
                  width="14"
                  height="14"
                  rx="3"
                  fill={s.fill}
                  style={{
                    ['--dx' as string]: `${s.dx}px`,
                    ['--dy' as string]: `${s.dy}px`,
                    animationDelay: `${s.d}s`,
                  }}
                />
              ))}
            </>
          )}

          {moment.kind === 'king' && (
            <>
              <g className="dm-rays">
                {Array.from({ length: 8 }, (_, i) => {
                  const a1 = (i / 8) * Math.PI * 2;
                  const a2 = a1 + Math.PI / 14;
                  const r = 210;
                  return (
                    <path
                      key={i}
                      d={`M${cx} ${cy} L${cx + Math.cos(a1) * r} ${cy + Math.sin(a1) * r} L${cx + Math.cos(a2) * r} ${cy + Math.sin(a2) * r} Z`}
                      fill={i % 2 === 0 ? '#f6c218' : '#0f8a43'}
                      opacity="0.65"
                    />
                  );
                })}
              </g>
              <circle className="dm-ring" cx={cx} cy={cy} r="52" />
              <circle className="dm-ring b" cx={cx} cy={cy} r="52" />
              <circle className="dm-ring c" cx={cx} cy={cy} r="52" />
              {KING_SPARKS.map((s, i) => (
                <rect
                  key={i}
                  className="dm-spark"
                  x={cx - 7}
                  y={cy - 7}
                  width="14"
                  height="14"
                  rx="3"
                  fill={s.fill}
                  style={{
                    ['--dx' as string]: `${s.dx}px`,
                    ['--dy' as string]: `${s.dy}px`,
                    animationDelay: `${s.d + 0.08}s`,
                  }}
                />
              ))}
              <g className="dm-crown-pop" transform={`translate(${cx - 46}, ${cy - 46})`}>
                <circle cx="46" cy="46" r="44" fill="#142622" stroke="#f6c218" strokeWidth="6" />
                <path
                  d="M20 58 L15 30 L32 42 L46 22 L60 42 L77 30 L72 58 Z"
                  fill="#f6c218"
                  stroke="#fff7e0"
                  strokeWidth="3"
                  strokeLinejoin="round"
                />
                <rect x="20" y="61" width="52" height="8" rx="3" fill="#0f8a43" stroke="#fff7e0" strokeWidth="2" />
              </g>
            </>
          )}

          {moment.kind === 'win' && (
            <>
              <g className="dm-rays">
                <path
                  d="M400 400 L0 0 H180 Z M400 400 L800 800 H620 Z M400 400 L800 0 V180 Z M400 400 L0 800 V620 Z"
                  fill="#0f8a43"
                  opacity="0.45"
                />
                <path
                  d="M400 400 L0 0 L0 90 Z M400 400 L800 800 L800 710 Z M400 400 L800 0 L710 0 Z M400 400 L0 800 L90 800 Z"
                  fill="#f6c218"
                  opacity="0.7"
                />
              </g>
              <circle className="dm-ring" cx="400" cy="400" r="85" />
              <circle className="dm-ring b" cx="400" cy="400" r="85" />
              <circle className="dm-ring c" cx="400" cy="400" r="85" />
              {WIN_CONFETTI.map((c, i) => (
                <rect
                  key={i}
                  className="dm-confetti"
                  x={c.x}
                  y="-24"
                  width="13"
                  height="22"
                  rx="3"
                  fill={c.fill}
                  style={{
                    ['--r' as string]: `${c.rot}deg`,
                    animationDelay: `${c.d}s`,
                  }}
                />
              ))}
              <g className="dm-crown-pop" transform="translate(320, 320)">
                <circle cx="80" cy="80" r="76" fill="#142622" stroke="#f6c218" strokeWidth="8" />
                <path
                  d="M36 98 L28 52 L56 72 L80 40 L104 72 L132 52 L124 98 Z"
                  fill="#f6c218"
                  stroke="#fff7e0"
                  strokeWidth="4"
                  strokeLinejoin="round"
                />
                <rect
                  x="36"
                  y="103"
                  width="88"
                  height="12"
                  rx="4"
                  fill={moment.side === 'dark' ? '#1a1410' : '#d9342b'}
                  stroke="#fff7e0"
                  strokeWidth="3"
                />
              </g>
            </>
          )}
        </svg>
      </div>
    </>
  );
}
