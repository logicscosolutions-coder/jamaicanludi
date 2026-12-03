import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCcw } from 'lucide-react';
import { useCancelQuickMatch, getGetQuickMatchQueryKey } from '@workspace/api-client-react';
import { quickError, useAbortRequest, useAlive } from '@/lib/quick';

/** Finished public table: placings stay above; Play again releases the old assignment, then opens explicit entry. */
export function QuickFinishedPanel({ onLeave, busy }: { onLeave: () => void; busy: boolean }) {
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const alive = useAlive();
  const cancel = useCancelQuickMatch({ request: useAbortRequest() });
  const [err, setErr] = useState<string | null>(null);
  async function again() {
    setErr(null);
    try {
      await cancel.mutateAsync({ data: {} });
      if (!alive.current) return;
      await qc.invalidateQueries({ queryKey: getGetQuickMatchQueryKey() });
      navigate('/quick-match');
    } catch (e) { if (alive.current) setErr(quickError(e, 'Could not confirm your old seat was released. Try again.')); }
  }
  return (
    <div className="qm-finish" data-testid="panel-quick-finished">
      <p className="qm-kicker">Good game, table.</p>
      <p className="qm-note small">Placings above are final. Starting again picks a brand-new table; nobody is queued for you.</p>
      <div className="qm-actions">
        <button type="button" className="qm-btn sea" disabled={cancel.isPending} onClick={() => void again()} data-testid="button-quick-play-again-room"><RotateCcw size={16} /> {cancel.isPending ? 'Releasing…' : 'Play again'}</button>
        <Link href="/" className="qm-btn ghost" data-testid="link-quick-finished-home">Home</Link>
        <button type="button" className="qm-link" disabled={busy} onClick={onLeave} data-testid="button-quick-leave-finished">Leave table</button>
      </div>
      {err && <p className="qm-msg err" role="alert">{err}</p>}
    </div>
  );
}
