import { useState } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Lock, RefreshCw } from 'lucide-react';
import {
  useGetQuickModerationAccess, getGetQuickModerationAccessQueryKey, useGetLeaderboardNames, getGetLeaderboardNamesQueryKey, useRemoveLeaderboardName, useGetQuickReports, getGetQuickReportsQueryKey, useReviewQuickReport,
  type GetQuickReports200,
} from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { QuickAvatar } from '@/components/quick/avatar';
import { useAccount } from '@/hooks/use-account';
import { presetText, quickError, reasonText, useAbortRequest, useAlive } from '@/lib/quick';
import '@/quick.css';

export default function AdminQuickMatchPage() {
  const account = useAccount();
  return (
    <div className="min-h-[100dvh] qm-page">
      <SiteHeader />
      <main className="qm-wrap narrow" data-testid="page-admin-quick-match">
        <header className="qm-hero compact">
          <p className="qm-kicker"><Lock size={13} aria-hidden="true" /> Owner only · private</p>
          <h1 className="qm-h1">Names and reports</h1>
          <p className="qm-note">Preset-only evidence from public tables. Marking reviewed closes the report; it does not ban, kick or notify anyone.</p>
        </header>
        {account.kind === 'signed-in' ? <Inbox key={account.userId} userId={account.userId} />
          : account.kind === 'loading' ? <div className="qm-skel" role="status" aria-label="Checking account" />
          : <Denied text={account.kind === 'unavailable' ? 'Accounts are unreachable right now.' : 'Sign in with an owner account to read reports.'} />}
      </main>
    </div>
  );
}

function Denied({ text }: { text: string }) {
  return <section className="qm-card qm-center" data-testid="state-mod-denied"><Lock size={26} aria-hidden="true" /><p className="qm-note">{text}</p><Link href="/" className="qm-btn ghost" data-testid="link-mod-home">Home</Link></section>;
}

function Inbox({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const alive = useAlive();
  const access = useGetQuickModerationAccess({ query: { queryKey: [...getGetQuickModerationAccessQueryKey(), userId], staleTime: 0, gcTime: 0, retry: false, refetchOnMount: 'always' } });
  const key = [...getGetQuickReportsQueryKey(), userId] as const;
  const reports = useGetQuickReports({ query: { queryKey: key, enabled: access.data?.canRead === true, gcTime: 0, staleTime: 0, retry: 1, refetchInterval: 30_000 } });
  const review = useReviewQuickReport({ request: useAbortRequest() });
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (access.isLoading) return <div className="qm-skel" role="status" aria-label="Checking access" />;
  if (access.isError) return <section className="qm-card" role="alert">Access could not be checked. <button type="button" className="qm-link" onClick={() => void access.refetch()} data-testid="button-retry-mod-access">Retry</button></section>;
  if (!access.data?.canRead) return <Denied text="This inbox is private to the owner." />;

  async function markReviewed(id: string) {
    setErr(null); setBusyId(id);
    try {
      await review.mutateAsync({ id, data: { resolved: true } });
      if (!alive.current) return;
      qc.setQueryData<GetQuickReports200>(key, old => old ? { reports: old.reports.map(r => r.id === id ? { ...r, resolvedAt: new Date().toISOString() } : r) } : old);
      void reports.refetch();
    } catch (e) { if (alive.current) { setErr(quickError(e)); void reports.refetch(); } }
    finally { if (alive.current) setBusyId(null); }
  }

  const names = <LeaderboardNames userId={userId} />;
  if (reports.isLoading) return <div className="qm-stack" role="status" aria-label="Loading reports">{[0, 1, 2].map(i => <div key={i} className="qm-skel tallish" />)}</div>;
  if (reports.isError || !reports.data) return <section className="qm-card" role="alert" data-testid="state-mod-error">Reports could not load. <button type="button" className="qm-link" onClick={() => void reports.refetch()} data-testid="button-retry-reports"><RefreshCw size={14} /> Retry</button></section>;
  const list = reports.data.reports;
  const open = list.filter(r => !r.resolvedAt).length;
  return (
    <div className="qm-stack">
      {names}
      <h2 className="qm-h2">Quick Match reports</h2>
      <p className="qm-note" data-testid="text-mod-counts">{open} open · {list.length - open} reviewed · kept 30 days</p>
      {err && <p className="qm-msg err" role="alert">{err}</p>}
      {list.length === 0 && <section className="qm-card qm-center" data-testid="state-mod-empty"><CheckCircle2 size={28} aria-hidden="true" /><p className="font-bold">No reports.</p><p className="qm-note">The tables are being kind to each other.</p></section>}
      {list.map(r => (
        <article key={r.id} className={`qm-card qm-report-card${r.resolvedAt ? ' done' : ''}`} data-testid={`card-report-${r.id}`}>
          <header>
            <span className="qm-reason">{reasonText(r.reason)}</span>
            <time className="qm-note small" dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString()}</time>
          </header>
          <p><b data-testid={`text-report-target-${r.id}`}>{r.targetAlias}</b> <span className="qm-note">reported by</span> <b>{r.reporterAlias}</b></p>
          {r.evidence.length > 0 ? <ol className="qm-evidence">
            {r.evidence.map(m => <li key={m.id}><QuickAvatar id={m.avatarId} label="" size={24} /><b>{m.alias}</b> {presetText(m.presetId)} <time className="qm-note small">{new Date(m.createdAt).toLocaleTimeString()}</time></li>)}
          </ol> : <p className="qm-note small">No message evidence attached.</p>}
          <footer>
            {r.resolvedAt ? <span className="qm-note small" data-testid={`text-report-reviewed-${r.id}`}>Reviewed {new Date(r.resolvedAt).toLocaleString()}</span>
              : <button type="button" className="qm-btn sea" disabled={busyId === r.id} onClick={() => void markReviewed(r.id)} data-testid={`button-review-${r.id}`}>{busyId === r.id ? 'Saving…' : 'Mark reviewed'}</button>}
          </footer>
        </article>
      ))}
    </div>
  );
}

function LeaderboardNames({ userId }: { userId: string }) {
  const names = useGetLeaderboardNames({ query: { queryKey: [...getGetLeaderboardNamesQueryKey(), userId], gcTime: 0, staleTime: 0, retry: 1 } });
  const remove = useRemoveLeaderboardName({ request: useAbortRequest() });
  const [err, setErr] = useState<string | null>(null);

  async function takeDown(board: 'ludi' | 'draughts', name: string) {
    if (!window.confirm(`Remove "${name}" from the public leaderboard? Their private records stay.`)) return;
    setErr(null);
    try { await remove.mutateAsync({ data: { board, name } }); }
    catch (e) { setErr(quickError(e)); }
    void names.refetch();
  }

  return (
    <section className="qm-card" data-testid="card-leaderboard-names">
      <h2 className="qm-h2">Leaderboard names</h2>
      {names.isLoading ? <p className="qm-note" role="status">Loading names…</p>
        : names.isError || !names.data ? <p role="alert">Names could not load. <button type="button" className="qm-link" onClick={() => void names.refetch()}>Retry</button></p>
        : names.data.names.length === 0 ? <p className="qm-note">No one is on a leaderboard yet.</p>
        : <ul>{names.data.names.map(n => <li key={`${n.board}:${n.name}`} className="flex items-center justify-between gap-3 py-2">
            <span><b>{n.name}</b> <span className="qm-note small">{n.board === 'ludi' ? 'Ludi' : 'Draughts'}</span></span>
            <button type="button" className="qm-link" disabled={remove.isPending} onClick={() => void takeDown(n.board, n.name)} data-testid={`button-remove-name-${n.board}-${n.name}`}>Remove</button>
          </li>)}</ul>}
      {err && <p className="qm-msg err" role="alert">{err}</p>}
    </section>
  );
}
