import { useCallback, useEffect, useRef } from 'react';
import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Link2, Loader2 } from 'lucide-react';
import { getGetRoomQueryKey, useLinkRoomAccount, type Room } from '@workspace/api-client-react';
import { signInHref } from '@/components/auth/clerk-config';
import { errorMessage } from '@/lib/game';
import { newestRoom } from '@/lib/room-time';
import { useAccount } from '@/hooks/use-account';
import { useRoomVisit } from '@/hooks/use-room-visit';

const AUTO_LINK_KEY = 'loodie:auto-link-room';

function markAutoLink(code: string) {
  try { sessionStorage.setItem(AUTO_LINK_KEY, code); } catch { /* ignore storage errors */ }
}

function consumeAutoLink(code: string): boolean {
  try {
    if (sessionStorage.getItem(AUTO_LINK_KEY) === code) {
      sessionStorage.removeItem(AUTO_LINK_KEY);
      return true;
    }
  } catch { /* ignore storage errors */ }
  return false;
}

export function RecordingStatus({ room, joined }: { room: Room; joined: boolean }) {
  const qc = useQueryClient();
  const link = useLinkRoomAccount();
  const account = useAccount();
  const { capture, error, setError } = useRoomVisit(room.code);
  const status = room.recordingStatus;
  const autoLinkTriggeredRef = useRef<string | null>(null);

  const doLink = useCallback(() => {
    const isCurrent = capture();
    setError(null);
    link.mutate({ code: room.code, data: { confirm: true } }, {
      onSuccess: (next) => { if (isCurrent()) qc.setQueryData<Room>(getGetRoomQueryKey(room.code), prev => newestRoom(prev, next)); },
      onError: (err) => setError(errorMessage(err), isCurrent),
    });
  }, [capture, link, qc, room.code, setError]);

  useEffect(() => {
    if (room.status !== 'lobby' || status !== 'guest' || account.kind !== 'signed-in' || link.isPending) return;
    if (autoLinkTriggeredRef.current === room.code) return;
    if (consumeAutoLink(room.code)) {
      autoLinkTriggeredRef.current = room.code;
      doLink();
    }
  }, [account.kind, doLink, link.isPending, room.code, room.status, status]);

  if (!status || (!joined && status !== 'different_account')) return null;

  let tone = 'ac-rs-info';
  let title = '';
  let body = '';
  let action: React.ReactNode = null;
  switch (status) {
    case 'signed_out':
      if (account.kind === 'unavailable') return null;
      title = 'Playing as a guest';
      body = room.status === 'lobby'
        ? 'Sign in before the host starts to protect your seat across devices and save this round to your game history. Your guest seat stays with this browser.'
        : 'This round will not count toward a personal record. Sign in before the next round to save your games and protect your seat across devices.';
      action = (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link href={signInHref('sign-in')} onClick={() => markAutoLink(room.code)} className="ac-rs-btn" data-testid="link-recording-sign-in">Sign in</Link>
          <Link href={signInHref('sign-up')} onClick={() => markAutoLink(room.code)} className="ac-ghost" data-testid="link-recording-sign-up">Create account</Link>
        </div>
      );
      break;
    case 'guest':
      if (room.status === 'lobby') {
        title = link.isPending ? 'Linking your seat…' : 'This seat is not on your account yet';
        body = link.isPending
          ? 'Protecting your seat and turning on game history for this round.'
          : 'You joined as a guest. Link this seat so your seat stays yours across devices and this round counts on My Record.';
        action = <button type="button" className="ac-rs-btn" onClick={doLink} disabled={link.isPending} data-testid="button-link-seat">
          {link.isPending ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />} Link this seat to my account
        </button>;
      } else {
        title = 'Not recording this round';
        body = 'This seat was taken as a guest. Credit can begin with a properly linked next round.';
      }
      break;
    case 'linked':
      tone = 'ac-rs-ok';
      title = 'Seat linked to your account';
      body = 'Your seat is protected across devices and this round will be saved to My Record when the host starts.';
      break;
    case 'recording':
      tone = 'ac-rs-ok';
      title = 'Recording this round';
      body = 'The result is credited to the account this round started with. Signing in elsewhere mid-game does not move it.';
      break;
    case 'next_round':
      title = 'Credit starts next round';
      body = 'This game began before your seat was linked, so it will not be counted. A properly linked next round will be.';
      break;
    case 'different_account':
      tone = 'ac-rs-warn';
      title = 'This seat belongs to another account';
      body = 'Sign into the original account on this browser to keep recording. A nickname or invite link does not change who owns the seat.';
      break;
  }
  return (
    <section className={`ac-rs ${tone}`} role="status" data-testid={`status-recording-${status}`}>
      <span className="ac-rs-dot" aria-hidden="true" />
      <div className="ac-rs-copy"><strong>{title}</strong><span>{body}</span>
        {error && <span className="ac-rs-err" role="alert" data-testid="text-link-seat-error">{error}</span>}
      </div>
      {action}
    </section>
  );
}
