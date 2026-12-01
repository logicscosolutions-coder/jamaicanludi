import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'wouter';
import { ChevronDown, CheckCircle2, Inbox, Loader2, MessageSquareHeart, ThumbsDown, ThumbsUp } from 'lucide-react';
import { useGetFeedbackAccess, getGetFeedbackAccessQueryKey, useSubmitFeedback } from '@workspace/api-client-react';
import { useAccount } from '@/hooks/use-account';

type Rating = 'up' | 'down';
const MAX = 1000;

function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 3) | 8).toString(16);
  });
}

function errorText(err: unknown): string {
  const status = (err as { status?: number } | null)?.status;
  if (status === 429) return 'Lots of feedback right now. Wait a moment, then try again. Your note is kept.';
  if (status === 400) return 'That could not be accepted. Check the note is under 1000 characters.';
  return 'Could not confirm it was saved. Try again - it will not be sent twice.';
}

function OwnerLink() {
  const account = useAccount();
  const userId = account.kind === 'signed-in' ? account.userId : null;
  const access = useGetFeedbackAccess({
    query: { queryKey: [...getGetFeedbackAccessQueryKey(), userId], enabled: !!userId, gcTime: 0, staleTime: 30_000, retry: false },
  });
  if (!userId || !access.data?.canRead) return null;
  return (
    <Link href="/feedback-inbox" className="fb-owner-link" data-testid="link-feedback-inbox">
      <Inbox className="w-4 h-4" aria-hidden="true" /> Open creator inbox
    </Link>
  );
}

export function FeedbackFoldout() {
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState<Rating | null>(null);
  const [comment, setComment] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const nonce = useRef<string | null>(null);
  const mounted = useRef(true);
  const submit = useSubmitFeedback();
  const bodyId = useId();
  const textId = useId();

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const pending = submit.isPending;

  const send = async () => {
    if (lock.current || submit.isPending || !rating || saved) return;
    if (comment.length > MAX) return;
    lock.current = true;
    if (!nonce.current) nonce.current = newId();
    setError(null);
    const trimmed = comment.trim();
    try {
      const receipt = await submit.mutateAsync({
        data: { submissionId: nonce.current, rating, ...(trimmed ? { comment: trimmed } : {}) },
      });
      if (!mounted.current) return;
      if (receipt?.saved === true) {
        setSaved(true);
        nonce.current = null;
      } else {
        setError('Could not confirm it was saved. Try again - it will not be sent twice.');
      }
    } catch (err) {
      if (mounted.current) setError(errorText(err));
    } finally {
      lock.current = false;
    }
  };

  const changeDraft = (fn: () => void) => {
    // Editing the draft makes it a new submission attempt, unless a request is in flight.
    if (pending || lock.current) return;
    fn();
    nonce.current = null;
    setError(null);
  };

  const reset = () => {
    setSaved(false); setRating(null); setComment(''); setError(null); nonce.current = null; submit.reset();
  };

  return (
    <section className="fb-wrap" aria-label="Send feedback" data-testid="section-feedback">
      <div className="fb-card">
        <div className="fb-stripe" aria-hidden="true" />
        <button type="button" className="fb-toggle" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen((o) => !o)} data-testid="button-toggle-feedback">
          <MessageSquareHeart className="w-5 h-5 shrink-0 text-[#156a4b]" aria-hidden="true" />
          <span>
            Tell the creator how it went
            <small>{saved ? 'Thanks - your note was saved.' : pending ? 'Sending your note...' : 'Optional and private. Takes ten seconds.'}</small>
          </span>
          <ChevronDown className="fb-chev w-5 h-5" data-open={open} aria-hidden="true" />
        </button>
        <div id={bodyId} className="fb-body" hidden={!open}>
          <p className="fb-note">The game and any turn timer keep going while this is open. Nothing here changes your seat or the board.</p>
          {saved ? (
            <div>
              <p className="fb-status fb-ok" role="status" data-testid="status-feedback-saved"><CheckCircle2 className="w-5 h-5" aria-hidden="true" /> Saved. Big up yourself for sharing.</p>
              <div className="fb-row">
                <button type="button" className="fb-btn ghost" onClick={reset} data-testid="button-feedback-another">Send another note</button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void send(); }} aria-busy={pending}>
              <fieldset className="fb-rates" disabled={pending}>
                <legend className="sr-only">How was it?</legend>
                <button type="button" className="fb-rate" data-r="up" aria-pressed={rating === 'up'} onClick={() => changeDraft(() => setRating('up'))} data-testid="button-rate-up">
                  <ThumbsUp className="w-5 h-5" aria-hidden="true" /> Enjoying it
                </button>
                <button type="button" className="fb-rate" data-r="down" aria-pressed={rating === 'down'} onClick={() => changeDraft(() => setRating('down'))} data-testid="button-rate-down">
                  <ThumbsDown className="w-5 h-5" aria-hidden="true" /> Not quite
                </button>
              </fieldset>
              <label htmlFor={textId} className="text-sm font-bold">Anything to add? <span className="font-normal text-[#5d5a4c]">(optional)</span></label>
              <textarea id={textId} className="fb-text mt-1" value={comment} maxLength={MAX} readOnly={pending}
                onChange={(e) => { const v = e.target.value; changeDraft(() => setComment(v)); }}
                placeholder="A rule that confused you, a corner name you love..." data-testid="input-feedback-comment" />
              <div className="fb-meta"><span>Private to the creator</span><span aria-live="polite">{comment.length}/{MAX}</span></div>
              <div className="fb-row">
                <button type="submit" className="fb-btn" disabled={!rating || pending} data-testid="button-submit-feedback">
                  {pending ? <><Loader2 className="w-4 h-4 fb-spin" aria-hidden="true" /> Sending</> : error ? 'Try again' : 'Send feedback'}
                </button>
                {!rating && <span className="fb-status text-[#5d5a4c]">Pick a thumb first.</span>}
              </div>
              <p className="fb-status fb-err mt-2" role="alert" data-testid="status-feedback-error">{error ?? ''}</p>
            </form>
          )}
          <OwnerLink />
        </div>
      </div>
    </section>
  );
}
