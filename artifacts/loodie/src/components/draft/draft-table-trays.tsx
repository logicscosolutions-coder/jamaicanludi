import { Crown, MessageCircle, Trophy } from 'lucide-react';
import type { DraftSide } from '@workspace/ludi-engine/draft';
import type { DraftSeriesScore } from '@/lib/draft-banter';

interface TrayProps {
  /** Which side sits on this tray */
  side: DraftSide;
  label: string;
  /** Number of opponent pieces this player has captured */
  capturedCount: number;
  /** Number of kings this player currently has on the board */
  kingsCount: number;
  activeTurn: boolean;
  seriesWins?: number;
  onProfileClick?: () => void;
}

export function DraftCapturedTray({
  side,
  label,
  capturedCount,
  kingsCount,
  activeTurn,
  seriesWins,
  onProfileClick,
}: TrayProps) {
  // Captured pieces shown in this player's tray are the OPPONENT's color
  const capturedSide: DraftSide = side === 'dark' ? 'light' : 'dark';
  const visibleDiscs = Math.min(capturedCount, 12);

  return (
    <div
      className={`mx-auto flex w-full max-w-[540px] flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 transition-colors ${
        activeTurn
          ? 'border-[#e8b952] bg-[#fffdf4] shadow-[0_4px_12px_rgba(22,59,48,0.1)]'
          : 'border-[#d2dbce] bg-card/90'
      }`}
      data-testid={`draft-tray-${side}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`h-4 w-4 shrink-0 rounded-full border-2 ${
            side === 'dark'
              ? 'bg-[#1a1410] border-[#e8b952]'
              : 'bg-[#d9342b] border-[#fff6e6] shadow-[0_0_0_1px_#163b30]'
          }`}
          aria-hidden="true"
        />
        {onProfileClick ? (
          <button
            type="button"
            onClick={onProfileClick}
            data-testid={`button-draft-profile-${side}`}
            title={`View gameplay stats & history with ${label}`}
            className="truncate text-xs font-extrabold text-[#163b30] underline decoration-[#163b30]/35 underline-offset-2 hover:text-[#0f8a43] hover:decoration-[#0f8a43] cursor-pointer"
          >
            {label}
          </button>
        ) : (
          <span className="truncate text-xs font-extrabold text-[#163b30]">{label}</span>
        )}
        {activeTurn && (
          <span className="rounded-full bg-[#163b30] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#f6c218]">
            Turn
          </span>
        )}
        {kingsCount > 0 && (
          <span
            className="inline-flex items-center gap-0.5 rounded-full bg-[#fff3cf] border border-[#e8b952] px-1.5 py-0.5 text-[10px] font-extrabold text-[#7c5600]"
            title={`${kingsCount} Flying ${kingsCount === 1 ? 'King' : 'Kings'} on the board`}
          >
            <Crown className="h-3 w-3 text-[#b8860b]" aria-hidden="true" />
            {kingsCount}
          </span>
        )}
        {typeof seriesWins === 'number' && seriesWins > 0 && (
          <span
            className="inline-flex items-center gap-0.5 rounded-full bg-[#eaf7ee] px-1.5 py-0.5 text-[10px] font-extrabold text-[#0f8a43]"
            title="Session wins"
          >
            <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
            {seriesWins}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5" aria-label={`${label} captured ${capturedCount} ${capturedCount === 1 ? 'piece' : 'pieces'}`}>
        <div className="flex items-center -space-x-1.5">
          {visibleDiscs === 0 ? (
            <span className="text-[11px] font-semibold text-foreground/45">No captures yet</span>
          ) : (
            Array.from({ length: visibleDiscs }, (_, i) => (
              <span
                key={i}
                className={`inline-block h-4 w-4 rounded-full border-[1.5px] shadow-sm ${
                  capturedSide === 'dark'
                    ? 'bg-gradient-to-br from-[#433e39] to-[#110f0d] border-[#e8b952]'
                    : 'bg-gradient-to-br from-[#ff6a5e] to-[#9b1711] border-[#fff6e6]'
                }`}
                aria-hidden="true"
              />
            ))
          )}
        </div>
        {capturedCount > 0 && (
          <span className="font-mono text-[11px] font-bold text-[#163b30]">+{capturedCount}</span>
        )}
      </div>
    </div>
  );
}

export function DraftSeriesPill({
  leftName,
  rightName,
  series,
}: {
  leftName: string;
  rightName: string;
  series: DraftSeriesScore;
}) {
  const total = series.leftWins + series.rightWins + series.draws;
  if (total === 0) return null;
  return (
    <div
      className="mx-auto flex w-full max-w-[540px] items-center justify-center gap-2 rounded-full border border-[#d4a017]/60 bg-[#fff8df] px-3 py-1 text-[11px] font-extrabold text-[#163b30]"
      data-testid="draft-series-scoreboard"
    >
      <Trophy className="h-3.5 w-3.5 text-[#b8860b]" aria-hidden="true" />
      <span>
        Series: {leftName} {series.leftWins} – {series.rightWins} {rightName}
        {series.draws > 0 ? ` (${series.draws} ${series.draws === 1 ? 'draw' : 'draws'})` : ''}
      </span>
    </div>
  );
}

export function DraftBanterBubble({
  speaker,
  text,
}: {
  speaker: string;
  text: string;
}) {
  return (
    <div
      className="mx-auto flex w-full max-w-[540px] items-center gap-2 rounded-2xl border border-[#163b30]/20 bg-[#142622] px-3.5 py-2 text-xs text-[#fff6e6] shadow-md animate-in fade-in slide-in-from-top-1 duration-200"
      role="status"
      aria-live="polite"
      data-testid="draft-banter-bubble"
    >
      <MessageCircle className="h-4 w-4 shrink-0 text-[#f6c218]" aria-hidden="true" />
      <span className="font-extrabold text-[#f6c218] shrink-0">{speaker}:</span>
      <span className="font-semibold">{text}</span>
    </div>
  );
}
