import { X } from 'lucide-react';
import type { GameMoment, MomentKind } from '@/lib/game-moments';
import { colorOf } from '@/lib/game';
import { TrophyMark } from '@/components/room/result-header';
import './game-moments.css';
import type { useMomentFeedback } from '@/hooks/use-moment-feedback';

export function MomentFeedbackControls({ feedback, turnAlert }: { feedback: ReturnType<typeof useMomentFeedback>; turnAlert: { enabled: boolean; change: (on: boolean) => void } }) {
  return <details className="gm-preview-tools" data-testid="panel-moment-feedback">
    <summary>Sound and vibration (optional)</summary>
    <p>Your turn alert starts on. Game moment effects start off. Choices stay in this browser, separate from your game save.</p>
    <div className="flex flex-wrap gap-4 py-2">
      <label><input type="checkbox" checked={turnAlert.enabled} data-testid="checkbox-turn-alert"
        onChange={e => turnAlert.change(e.target.checked)} /> Ping and vibrate on my turn</label>
      <label><input type="checkbox" checked={feedback.preferences.sound}
        onChange={e => feedback.changePreference('sound', e.target.checked)} /> Game moment sounds</label>
      <label><input type="checkbox" checked={feedback.preferences.vibration} disabled={!feedback.vibrationAvailable}
        onChange={e => feedback.changePreference('vibration', e.target.checked)} /> Game moment vibration</label>
      <label><input type="checkbox" checked={feedback.muted}
        onChange={e => feedback.changeMute(e.target.checked)} /> Mute all feedback</label>
    </div>
    <p>Only new Kill, Block, Heaven and 1st place moments use feedback. Device volume and browser restrictions still apply.</p>
    {!feedback.vibrationAvailable && <p>Vibration is unavailable in this browser.</p>}
    {feedback.reducedMotion && <p role="status">Reduced motion is on: game moment sound and vibration are paused.</p>}
    {feedback.muted && <p role="status">All sound and vibration are muted.</p>}
  </details>;
}

const TITLES: Record<MomentKind, string> = { kill: 'KILL!', block: 'BLOCK!', heaven: 'HEAVEN!', win: '1ST PLACE!' };

export function MomentNotice({ moment, inFlow, onDismiss }: { moment: GameMoment; inFlow?: boolean; onDismiss?: () => void }) {
  if (moment.kind === 'win') {
    const c = colorOf(moment.color);
    return (
      <div key={moment.id} className="gm-win" data-testid="moment-banner" data-kind="win">
        <span className="gm-shine" />
        <TrophyMark fill={c.fill} className="gm-win-trophy" />
        <div className="gm-win-body">
          <p className="gm-win-kicker">1st place{moment.preview && <span className="gm-tag">Preview only</span>}</p>
          <p className="gm-win-name" data-testid="text-moment-winner">{moment.actorName}</p>
          <p className="gm-win-text">{moment.preview ? 'Preview only - this does not change the game.' : 'First home to Heaven. The race for the next places goes on.'}</p>
        </div>
        {onDismiss && <button type="button" className="gm-dismiss" onClick={onDismiss} aria-label="Dismiss first place celebration" data-testid="button-dismiss-moment"><X size={18} /></button>}
      </div>
    );
  }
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
  const pre = m.preview ? 'Effect preview only. ' : '';
  if (m.kind === 'win') return `${pre}1st place: ${m.actorName} finished first.`;
  return `${pre}${TITLES[m.kind]} ${m.text}`;
}

const SPARKS = Array.from({ length: 14 }, (_, i) => {
  const a = (i / 14) * Math.PI * 2;
  const r = 150 + (i % 3) * 40;
  return { dx: Math.cos(a) * r, dy: Math.sin(a) * r, fill: ['#f2bd54', '#0d6b3c', '#142622'][i % 3], d: (i % 4) * 0.08 };
});
const CONFETTI = Array.from({ length: 22 }, (_, i) => ({
  x: 20 + ((i * 53) % 560), d: (i % 6) * 0.09, rot: (i * 47) % 360, fill: ['#f2bd54', '#0d6b3c', '#142622', '#fff7e0'][i % 4],
}));

export function MomentBoardEffect({ moment }: { moment: GameMoment }) {
  const fill = colorOf(moment.color).fill;
  const win = moment.kind === 'win';
  const big = moment.kind === 'heaven' || win;
  return (
    <div key={moment.id} className={`gm-board gm-${big ? 'heaven' : moment.kind}${win ? ' gm-winfx' : ''}`} aria-hidden="true" data-testid="moment-board-effect">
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
            <rect key={i} className="gm-spark" x="293" y="293" width="14" height={win ? 22 : 14} rx="3" fill={s.fill}
              style={{ ['--dx' as string]: `${s.dx}px`, ['--dy' as string]: `${s.dy}px`, animationDelay: `${s.d + 0.2}s` }} />
          ))}
        </>}
        {win && <>
          {CONFETTI.map((c, i) => (
            <rect key={`c${i}`} className="gm-confetti" x={c.x} y="-20" width="10" height="18" rx="2" fill={c.fill}
              style={{ ['--r' as string]: `${c.rot}deg`, animationDelay: `${c.d}s` }} />
          ))}
          <g className="gm-crown">
            <circle cx="300" cy="300" r="74" fill="#142622" stroke="#f2bd54" strokeWidth="8" />
            <path d="M258 318 L250 270 L276 290 L300 258 L324 290 L350 270 L342 318 Z" fill="#f2bd54" stroke="#fff7e0" strokeWidth="4" strokeLinejoin="round" />
            <rect x="258" y="322" width="84" height="12" rx="4" fill={fill} stroke="#fff7e0" strokeWidth="3" />
          </g>
        </>}
      </svg>
    </div>
  );
}

export function MomentPreviewTools({ onPreview, onResultsPreview }: { onPreview: (k: MomentKind) => void; onResultsPreview?: () => void }) {
  return (
    <details className="gm-preview-tools" data-testid="panel-effect-preview">
      <summary data-testid="toggle-effect-preview">Effect previews (optional)</summary>
      <p>Effect previews only, including sound and vibration if enabled and not muted. They never save results, earn achievements or report completions, and do not change the game or dice.</p>
      <div className="gm-preview-row">
        {(['kill', 'block', 'heaven'] as const).map(k => (
          <button key={k} type="button" onClick={() => onPreview(k)} data-testid={`button-preview-${k}`}>
            Preview {k[0].toUpperCase() + k.slice(1)}
          </button>
        ))}
        <button type="button" className="gm-preview-win" onClick={() => onPreview('win')} data-testid="button-preview-win">
          Preview 1st place
        </button>
        {onResultsPreview && <button type="button" onClick={onResultsPreview} data-testid="button-preview-results">
          Preview rankings (sample only)
        </button>}
      </div>
    </details>
  );
}
