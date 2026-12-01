import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, ChevronsLeft, ChevronRight, Lock, RefreshCw, ThumbsDown, ThumbsUp } from 'lucide-react';
import {
  useGetFeedbackAccess, getGetFeedbackAccessQueryKey,
  useGetFeedbackInbox, getGetFeedbackInboxQueryKey,
} from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { useAccount } from '@/hooks/use-account';

function fmt(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function Panel({ title, children, testId }: { title: string; children: ReactNode; testId: string }) {
  return (
    <div className="ib-panel" role="status" data-testid={testId}>
      <Lock className="w-6 h-6 mx-auto text-[#156a4b]" aria-hidden="true" />
      <h2>{title}</h2>
      {children}
    </div>
  );
}

function Skeleton() {
  return <div className="ib-list" aria-label="Loading feedback" role="status">{[0, 1, 2].map((i) => <div key={i} className="ib-skel" />)}</div>;
}

function Inbox({ userId }: { userId: string }) {
  const [cursors, setCursors] = useState<string[]>([]);
  const before = cursors[cursors.length - 1];
  const params = before ? { before } : undefined;
  const access = useGetFeedbackAccess({
    query: { queryKey: [...getGetFeedbackAccessQueryKey(), userId], gcTime: 0, retry: false },
  });
  const inbox = useGetFeedbackInbox(params, {
    query: { queryKey: [...getGetFeedbackInboxQueryKey(params), userId], gcTime: 0, staleTime: 0, retry: false, enabled: access.data?.canRead === true },
  });

  if (access.isLoading) return <Skeleton />;
  if (access.isError) {
    return <Panel title="Could not check access" testId="status-inbox-access-error"><p>Try again in a moment.</p>
      <button type="button" className="fb-btn mt-3" onClick={() => void access.refetch()} data-testid="button-retry-access"><RefreshCw className="w-4 h-4" aria-hidden="true" /> Retry</button></Panel>;
  }
  if (access.data && !access.data.configured) {
    return <Panel title="Inbox not set up yet" testId="status-inbox-unconfigured">
      <p>This inbox stays locked until the app owner sets the <code>FEEDBACK_OWNER_EMAIL</code> server setting to their verified account email. Nobody can claim it from this page.</p>
    </Panel>;
  }
  if (!access.data?.canRead) {
    return <Panel title="This inbox is private" testId="status-inbox-denied"><p>Only the creator's verified account can read player feedback.</p></Panel>;
  }

  const status = (inbox.error as { status?: number } | null)?.status;
  return (
    <>
      <div className="fb-row mb-4" style={{ marginTop: 0 }}>
        {cursors.length > 0 && (
          <button type="button" className="fb-btn ghost" onClick={() => setCursors([])} data-testid="button-inbox-newest"><ChevronsLeft className="w-4 h-4" aria-hidden="true" /> Newest</button>
        )}
        {cursors.length > 1 && (
          <button type="button" className="fb-btn ghost" onClick={() => setCursors((c) => c.slice(0, -1))} data-testid="button-inbox-previous">Previous</button>
        )}
        <button type="button" className="fb-btn ghost" onClick={() => void inbox.refetch()} disabled={inbox.isFetching} data-testid="button-inbox-refresh" aria-label="Refresh feedback">
          <RefreshCw className={inbox.isFetching ? 'w-4 h-4 fb-spin' : 'w-4 h-4'} aria-hidden="true" /> {inbox.isFetching && !inbox.isLoading ? 'Refreshing' : 'Refresh'}
        </button>
      </div>
      {inbox.isLoading ? <Skeleton /> : inbox.isError ? (
        status === 403 || status === 401 ? (
          <Panel title="This inbox is private" testId="status-inbox-denied"><p>Your account cannot read this inbox.</p></Panel>
        ) : (
          <Panel title={status === 503 ? 'Account check unavailable' : 'Could not load feedback'} testId="status-inbox-error">
            <p>{status === 503 ? 'Sign-in verification is not reachable right now.' : 'Something went wrong fetching notes.'}</p>
            <button type="button" className="fb-btn mt-3" onClick={() => void inbox.refetch()} data-testid="button-retry-inbox"><RefreshCw className="w-4 h-4" aria-hidden="true" /> Retry</button>
          </Panel>
        )
      ) : !inbox.data || inbox.data.items.length === 0 ? (
        <Panel title={cursors.length ? 'No older notes' : 'No feedback yet'} testId="status-inbox-empty"><p>{cursors.length ? 'You have reached the first note.' : 'When players send a thumb or a note, it lands here, newest first.'}</p></Panel>
      ) : (
        <>
          <ul className="ib-list" data-testid="list-feedback">
            {inbox.data.items.map((item) => (
              <li key={item.id} className="ib-item" data-testid={`row-feedback-${item.id}`}>
                <span className="ib-badge" data-r={item.rating} aria-label={item.rating === 'up' ? 'Thumbs up' : 'Thumbs down'} role="img">
                  {item.rating === 'up' ? <ThumbsUp className="w-5 h-5" aria-hidden="true" /> : <ThumbsDown className="w-5 h-5" aria-hidden="true" />}
                </span>
                <div>
                  <time className="ib-time" dateTime={item.submittedAt}>{fmt(item.submittedAt)}</time>
                  {item.comment ? <p className="ib-comment">{item.comment}</p> : <p className="ib-empty-c">No comment, just a thumb.</p>}
                </div>
              </li>
            ))}
          </ul>
          {inbox.data.nextCursor && (
            <div className="fb-row">
              <button type="button" className="fb-btn" onClick={() => { const n = inbox.data?.nextCursor; if (n) setCursors((c) => [...c, n]); }} data-testid="button-inbox-older">
                Older notes <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </>
      )}
    </>
  );
}

export default function FeedbackInboxPage() {
  const account = useAccount();
  useEffect(() => {
    const prev = document.title;
    document.title = 'Creator feedback inbox - Jamaican Ludi';
    return () => { document.title = prev; };
  }, []);
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="ib-page">
        <Link href="/" className="fb-owner-link" data-testid="link-back-home"><ArrowLeft className="w-4 h-4" aria-hidden="true" /> Back to the board</Link>
        <h1 className="ib-title mt-2">Feedback inbox</h1>
        <p className="ib-sub">Private notes from players, newest first.</p>
        {account.kind === 'loading' ? <Skeleton /> : account.kind === 'unavailable' ? (
          <Panel title="Accounts unreachable" testId="status-inbox-unavailable"><p>Sign-in is not reachable right now. Try again shortly.</p></Panel>
        ) : account.kind === 'signed-out' ? (
          <Panel title="Sign in to continue" testId="status-inbox-signed-out"><p>This inbox is private to the creator.</p>
            <Link href="/sign-in" className="fb-btn mt-3" data-testid="link-inbox-sign-in">Sign in</Link></Panel>
        ) : (
          <Inbox key={account.userId} userId={account.userId} />
        )}
      </main>
    </div>
  );
}
