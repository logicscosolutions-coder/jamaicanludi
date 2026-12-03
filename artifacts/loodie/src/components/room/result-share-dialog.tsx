import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Download, Loader2, Share2, ShieldCheck } from 'lucide-react';
import type { Room } from '@workspace/api-client-react';
import { ordinal } from '@workspace/ludi-engine';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { PaintButton } from '@/components/paint';
import { resultModel, shareResultRows } from './result-model';
import { resultCardFile, shareResultFile, downloadResultFile } from './result-card';
import './results.css';
import './result-share.css';

type Status = 'idle' | 'sharing' | 'shared' | 'cancelled' | 'unavailable' | 'error';

interface Props { room: Room; open: boolean; onOpenChange: (open: boolean) => void; }

/** Parent remounts with a fresh key on every open, so selections/state reset and the room is frozen. */
export function ResultShareDialog({ room, open, onOpenChange }: Props) {
  const [snapshot] = useState(() => structuredClone(room));
  const choices = useMemo(() => resultModel(snapshot).rows, [snapshot]);
  const [included, setIncluded] = useState<ReadonlySet<string>>(() => new Set());
  const rows = useMemo(() => shareResultRows(snapshot, included), [snapshot, included]);
  const [prepared, setPrepared] = useState<{ rows: typeof rows; file: File; url: string } | null>(null);
  // A name change invalidates the previous file synchronously, not after an effect.
  const file = prepared?.rows === rows ? prepared.file : null;
  const url = prepared?.rows === rows ? prepared.url : null;
  const [buildError, setBuildError] = useState(false);
  const [status, setStatus] = useState<Status>('idle');

  useEffect(() => {
    let live = true;
    let objectUrl: string | null = null;
    setPrepared(null); setBuildError(false); setStatus('idle');
    resultCardFile(rows).then(f => {
      if (!live) return;
      objectUrl = URL.createObjectURL(f);
      setPrepared({ rows, file: f, url: objectUrl });
    }).catch(() => { if (live) setBuildError(true); });
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [rows]);

  const toggle = (id: string) => setIncluded(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  // Synchronous up to the helper call so the browser still sees the user gesture.
  const share = () => {
    if (!file) return;
    setStatus('sharing');
    shareResultFile(file).then(r => setStatus(r), () => setStatus('error'));
  };
  const download = () => {
    if (!file) return;
    try { downloadResultFile(file); }
    catch { setStatus('error'); }
  };

  const message: Record<Status, string> = {
    idle: '', sharing: 'Opening your share sheet...', shared: 'Share sheet finished.',
    cancelled: 'Sharing cancelled. Nothing was sent.',
    unavailable: 'Sharing is not available on this device. Download the image instead.',
    error: 'Could not share or download the image. Please try again, or use Download image if sharing failed.',
  };
  const isAlert = status === 'error' || status === 'unavailable';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rsd sticker" data-testid="dialog-share-result">
        <header className="rsd-head">
          <span className="rh-kicker">Review before sharing</span>
          <DialogTitle className="rsd-title">Share the result</DialogTitle>
          <DialogDescription className="rsd-desc">
            Nothing leaves this device until you choose Share or Download. Room codes and invite links are never included.
          </DialogDescription>
        </header>
        <div className="paint-stripe h-1.5" />

        <div className="rsd-body">
          <fieldset className="rsd-names">
            <legend className="rsd-label">Include display names?</legend>
            <p className="rsd-note"><ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              Display names can identify people. Unchecked players appear as Player 1, Player 2 and so on.</p>
            {choices.map((c, i) => (
              <label key={c.id} className="rsd-choice" data-testid={`toggle-share-name-${i}`}>
                <input type="checkbox" checked={included.has(c.id)} disabled={status === 'sharing'} onChange={() => toggle(c.id)} />
                <span className="rs-dot" style={{ background: c.fill }} aria-hidden="true" />
                <span className="rsd-choice-name">{c.name}</span>
                <span className="rsd-alias">{included.has(c.id) ? 'Named' : `Player ${i + 1}`}</span>
              </label>
            ))}
          </fieldset>

          <section aria-label="What will be shared">
            <p className="rsd-label">Exactly what goes out</p>
            <ol className="rs-list" data-testid="list-share-preview">
              {rows.map((r, i) => (
                <li key={i} className="rs-row" data-place={r.place ?? ''} style={{ animation: 'none' }} data-testid={`row-share-preview-${i}`}>
                  <span className="rs-place">{r.place ? ordinal(r.place) : '--'}</span>
                  <span className="rs-dot" style={{ background: r.fill }} aria-hidden="true" />
                  <span className="rs-who"><span>{r.name}</span><span className="rsd-colour">{r.colorLabel}</span></span>
                  <span className="rs-kind">{r.outcome}</span>
                </li>
              ))}
            </ol>
            <div className="rsd-image" aria-busy={!url && !buildError}>
              {url ? <img src={url} alt="Result card image that will be shared" data-testid="img-share-preview" />
                : buildError ? <p role="alert" className="rsd-msg" data-kind="error"><AlertTriangle className="w-4 h-4" /> Could not draw the image. Try changing a choice or reopen.</p>
                : <div className="rsd-skel" data-testid="status-share-building"><span className="sr-only">Drawing image</span></div>}
            </div>
          </section>

          {status !== 'idle' && (
            <p className="rsd-msg" data-kind={isAlert ? 'error' : 'info'} role={isAlert ? 'alert' : 'status'} data-testid="status-share-result">
              {isAlert && <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />}{message[status]}
            </p>
          )}

          <div className="rsd-actions">
            <PaintButton tone="gold" onClick={share} disabled={!file || status === 'sharing'} className="min-h-[44px]" data-testid="button-share-result">
              {status === 'sharing' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />} Share image
            </PaintButton>
            <PaintButton tone="paper" onClick={download} disabled={!file} className="min-h-[44px]" data-testid="button-download-result">
              <Download className="w-4 h-4" /> Download image
            </PaintButton>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
