import { useState } from 'react';
import { Check, Crown, Download, Share2, Trophy } from 'lucide-react';
import type { DraftSeriesScore } from '@/lib/draft-banter';

interface Props {
  headline: string;
  subtitle: string;
  leftName: string;
  rightName: string;
  leftCaptures: number;
  rightCaptures: number;
  series: DraftSeriesScore;
  shareUrl: string;
  isChampionWin?: boolean;
}

function renderVictoryCardPng(props: Props): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Background Jamaican green gradient
    const bg = ctx.createLinearGradient(0, 0, 1080, 600);
    bg.addColorStop(0, '#123328');
    bg.addColorStop(0.62, '#164736');
    bg.addColorStop(1, '#142622');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 1080, 600);

    // Gold diagonal accent stripe
    ctx.fillStyle = '#f6c218';
    ctx.beginPath();
    ctx.moveTo(740, 0);
    ctx.lineTo(800, 0);
    ctx.lineTo(620, 600);
    ctx.lineTo(560, 600);
    ctx.closePath();
    ctx.fill();

    // Inner gold frame
    ctx.strokeStyle = '#e8b952';
    ctx.lineWidth = 6;
    ctx.strokeRect(26, 26, 1028, 548);

    // Header kicker
    ctx.fillStyle = '#f6c218';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('JAMAICAN DRAUGHTS · VERANDAH RESULT', 64, 96);

    // Main headline
    ctx.fillStyle = '#fffdf5';
    ctx.font = '900 62px sans-serif';
    ctx.fillText(props.headline.slice(0, 28), 64, 184);

    // Subtitle
    ctx.fillStyle = '#d7e6dc';
    ctx.font = '600 28px sans-serif';
    ctx.fillText(props.subtitle.slice(0, 56), 64, 238);

    // Score card box
    ctx.fillStyle = 'rgba(20, 38, 34, 0.85)';
    ctx.fillRect(64, 290, 952, 165);
    ctx.strokeStyle = '#e8b952';
    ctx.lineWidth = 3;
    ctx.strokeRect(64, 290, 952, 165);

    ctx.fillStyle = '#f6c218';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('CAPTURES', 96, 338);
    ctx.fillStyle = '#fffdf5';
    ctx.font = '800 38px sans-serif';
    ctx.fillText(`${props.leftName}: ${props.leftCaptures}   ·   ${props.rightName}: ${props.rightCaptures}`, 96, 392);

    const seriesTotal = props.series.leftWins + props.series.rightWins + props.series.draws;
    if (seriesTotal > 0) {
      ctx.fillStyle = '#b2d866';
      ctx.font = 'bold 24px sans-serif';
      const drawTxt = props.series.draws > 0 ? ` (${props.series.draws} draws)` : '';
      ctx.fillText(`SESSION SERIES: ${props.leftName} ${props.series.leftWins} – ${props.series.rightWins} ${props.rightName}${drawTxt}`, 96, 434);
    }

    // Footer invite CTA
    ctx.fillStyle = '#fff7e0';
    ctx.font = '600 22px sans-serif';
    ctx.fillText('Think you can take the table? Flip the board and play Jamaican Draughts.', 64, 526);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export function DraftVictoryCard(props: Props) {
  const [copied, setCopied] = useState(false);

  const seriesTotal = props.series.leftWins + props.series.rightWins + props.series.draws;
  const shareText = [
    `${props.headline} — ${props.subtitle}`,
    `Captures: ${props.leftName} ${props.leftCaptures} – ${props.rightCaptures} ${props.rightName}`,
    seriesTotal > 0 ? `Series: ${props.leftName} ${props.series.leftWins} – ${props.series.rightWins} ${props.rightName}` : null,
    `Challenge me at Jamaican Draughts: ${props.shareUrl}`,
  ].filter(Boolean).join('\n');

  async function handleShare() {
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'Jamaican Draughts Result',
          text: shareText,
          url: props.shareUrl,
        });
        return;
      } catch { /* fallback to clipboard */ }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2400);
    } catch { /* ignore */ }
  }

  function handleDownload() {
    const dataUrl = renderVictoryCardPng(props);
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'jamaican-draughts-result.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  return (
    <section
      className="mx-auto w-full max-w-[540px] overflow-hidden rounded-2xl border-2 border-[#163b30] bg-gradient-to-br from-[#123328] via-[#164736] to-[#142622] p-4 text-[#fffdf5] shadow-[0_14px_28px_rgba(20,38,34,0.28)]"
      data-testid="draft-victory-card"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#f6c218]">
            {props.isChampionWin ? <Crown className="h-3.5 w-3.5" /> : <Trophy className="h-3.5 w-3.5" />}
            Jamaican Draughts · Brag Card
          </p>
          <h3 className="font-display text-2xl leading-tight text-[#fffdf5]">{props.headline}</h3>
          <p className="text-xs text-[#cfe5d7]">{props.subtitle}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e8b952]/50 bg-[#142622]/75 px-3.5 py-2.5 text-xs">
        <span className="font-bold text-[#fff6e6]">
          Captures: <span className="text-[#f6c218]">{props.leftName} {props.leftCaptures}</span> · {props.rightName} {props.rightCaptures}
        </span>
        {seriesTotal > 0 && (
          <span className="font-mono text-[11px] font-bold text-[#b2d866]">
            Series {props.series.leftWins}–{props.series.rightWins}
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void handleShare()}
          data-testid="button-share-draft-card"
          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#f6c218] px-3.5 py-2 text-xs font-extrabold text-[#142622] shadow-sm hover:bg-[#ffd043] cursor-pointer"
        >
          {copied ? <Check className="h-4 w-4 text-[#0f8a43]" /> : <Share2 className="h-4 w-4" />}
          {copied ? 'Result copied!' : 'Share victory card'}
        </button>
        <button
          type="button"
          onClick={handleDownload}
          data-testid="button-download-draft-card"
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-[#e8b952]/60 bg-[#142622]/70 px-3.5 py-2 text-xs font-extrabold text-[#fffdf5] hover:bg-[#142622] cursor-pointer"
        >
          <Download className="h-4 w-4 text-[#f6c218]" />
          Save PNG
        </button>
      </div>
    </section>
  );
}
