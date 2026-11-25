import type { GameMoment, MomentKind } from '@/lib/game-moments';
import { colorOf } from '@/lib/game';
import './game-moments.css';

const TITLES: Record<MomentKind, string> = { kill: 'KILL!', block: 'BLOCK!', heaven: 'HEAVEN!', win: 'WINNER!' };

export function MomentNotice({ moment, inFlow }: { moment: GameMoment; inFlow?: boolean }) {
  return (
    <div key={moment.id} className={`gm-notice${inFlow ? ' gm-inflow' : ''}`} data-kind={moment.kind} data-testid="moment-banner" aria-hidden="true">
      <span className="gm-shine" />
      <span className="gm-chip" style={{ background: colorOf(moment.color).fill }} />
      <span className="gm-title">{TITLES[moment.kind]}</span>
      <span className="gm-text">{moment.text}</span>
      {moment.preview && <span className="gm-tag">Effect preview</span>}
    </div>
  );
}

export function momentAnnouncement(m: GameMoment | null) {
  if (!m) return '';
  return `${m.preview ? 'Effect preview only. ' : ''}${TITLES[m.kind]} ${m.text}`;
}

const SPARKS = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2;
  const r = 150 + (i % 3) * 40;
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r, fill: ['#f2bd54', '#0d6b3c', '#142622'][i % 3], d: (i % 4) * 0.08 };
});

export function MomentBoardEffect({ moment }: { moment: GameMoment }) {
  const fill = colorOf(moment.color).fill;
  const big = moment.kind === 'heaven' || moment.kind === 'win';
  return (
    <div key={moment.id} className={`gm-board gm-${big ? 'heaven' : moment.kind}`} aria-hidden="true" data-testid="moment-board-effect">
      <svg viewBox="0 0 600 600">
        {moment.kind === 'kill' && <>
          <circle className="gm-ring" cx="300" cy="300" r="70" />
          <circle className="gm-ring b" cx="300" cy="300" r="70" />
          <path className="gm-slash" d="M215 215 L385 385" />
          <path className="gm-slash" d="M385 215 L215 385" style={{ animationDelay: '.15s, .3s' }} />
        </>}
        {moment.kind === 'block' && <>
          <circle className="gm-ring" cx="300" cy="300" r="90" />
          <circle className="gm-ring b" cx="300" cy="300" r="90" />
          <g className="gm-shield">
            <path d="M300 220 L370 246 V300 C370 344 340 372 300 388 C260 372 230 344 230 300 V246 Z" fill={fill} stroke="#fff7e0" strokeWidth="8" />
            <path d="M300 250 V360 M262 300 H338" stroke="#fff7e0" strokeWidth="7" strokeLinecap="round" />
          </g>
        </>}
        {big && <>
          <g className="gm-rays">
            <path d="M300 300 L0 0 H130 Z M300 300 L600 600 H470 Z M300 300 L600 0 V130 Z M300 300 L0 600 V470 Z" fill="#0d6b3c" opacity=".55" />
            <path d="M300 300 L0 0 L0 60 Z M300 300 L600 600 L600 540 Z M300 300 L600 0 L540 0 Z M300 300 L0 600 L60 600 Z" fill="#f2bd54" />
            <path d="M300 300 L130 0 H470 Z M300 300 L130 600 H470 Z" fill="#f2bd54" opacity=".28" />
          </g>
          <circle className="gm-ring" cx="300" cy="300" r="60" />
          <circle className="gm-ring b" cx="300" cy="300" r="60" />
          <circle className="gm-ring c" cx="300" cy="300" r="60" />
          {SPARKS.map((s, i) => (
            <rect key={i} className="gm-spark" x="293" y="293" width="14" height={moment.kind === 'win' ? 22 : 14} rx="3" fill={s.fill}
              style={{ ['--dx' as string]: `${s.dx}px`, ['--dy' as string]: `${s.dy}px`, animationDelay: `${s.d + 0.2}s` }} />
          ))}
        </>}
      </svg>
    </div>
  );
}

export function MomentPreviewTools({ onPreview }: { onPreview: (k: MomentKind) => void }) {
  return (
    <details className="gm-preview-tools" data-testid="panel-effect-preview">
      <summary data-testid="toggle-effect-preview">Effect previews (optional)</summary>
      <p>Visual previews only. They do not change the game or the dice.</p>
      <div className="gm-preview-row">
        {(['kill', 'block', 'heaven'] as const).map(k => (
          <button key={k} type="button" onClick={() => onPreview(k)} data-testid={`button-preview-${k}`}>
            Preview {k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
      </div>
    </details>
  );
}
