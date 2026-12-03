import { Link } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Link2, Loader2 } from 'lucide-react';
import { getGetRoomQueryKey, useLinkRoomAccount, type Room } from '@workspace/api-client-react';
import { signInHref } from '@/components/auth/clerk-config';
import { errorMessage } from '@/lib/game';
import { newestRoom } from '@/lib/room-time';
import { useAccount } from '@/hooks/use-account';
import { useRoomVisit } from '@/hooks/use-room-visit';

export function RecordingStatus({ room, joined }: { room: Room; joined: boolean }) {
  const qc = useQueryClient();
  const link = useLinkRoomAccount();
  const account = useAccount();
  const { capture, error, setError } = useRoomVisit(room.code);
  const status = room.recordingStatus;
  if (!status || (!joined && status !== 'different_account')) return null;

  const doLink = () => {
    const isCurrent = capture();
    setError(null);
    link.mutate({ code: room.code, data: { confirm: true } }, {
      onSuccess: (next) => { if (isCurrent()) qc.setQueryData<Room>(getGetRoomQueryKey(room.code), prev => newestRoom(prev, next)); },
      onError: (err) => setError(errorMessage(err), isCurrent),
    });
  };

  let tone = 'ac-rs-info';
  let title = '';
  let body = '';
  let action: React.ReactNode = null;
  switch (status) {
    case 'signed_out':
      if (account.kind === 'unavailable') return null;
      title = 'Playing as a guest';
      body = 'This round will not count toward a personal record. Sign in before the game starts if you want it on your books; your guest seat stays with this browser.';
      action = <Link href={signInHref()} className="ac-rs-btn" data-testid="link-recording-sign-in">Sign in</Link>;
      break;
    case 'guest':
      if (room.status === 'lobby') {
        title = 'This seat is not on your account yet';
        body = 'You joined as a guest. Link this seat and the coming round is credited to the account you are signed into now.';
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
      body = 'When the host starts, this round is recorded to My Record.';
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
