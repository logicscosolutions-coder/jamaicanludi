import { useState } from 'react';
import { Share2 } from 'lucide-react';
import { inviteUrl, shareInvite, copyInvite } from '@/lib/share-invite';

export function ShareInvite({ code, started = false }: { code: string; started?: boolean }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const url = inviteUrl(code);
  const copy = async (text: string, label: string) => {
    const copied = await copyInvite(text, label === 'Invite link' ? 'link' : 'code');
    setMessage(copied ? `${label} copied.` : `Could not copy automatically. Select the ${label.toLowerCase()} below and copy it manually.`);
  };
  return <div className="rounded-xl border border-[#bdccbb] bg-[#fffdf5] p-3 text-[#163b30]" data-testid="panel-share-invite">
    <div className="flex flex-wrap gap-2">
      <button className="jm-ghost" disabled={busy} data-testid="button-share-invite" onClick={async () => {
        setBusy(true);
        const result = await shareInvite(code, url, navigator.share?.bind(navigator));
        setMessage(result === 'shared' ? 'Invite shared with your chosen app.' : result === 'cancelled' ? 'Share cancelled. Nothing was sent by the game.' : result === 'unsupported' ? 'Sharing is not available here. Copy the link or code below.' : 'Could not share. Copy the link or code below.');
        setBusy(false);
      }}><Share2 size={14} /> Share invite</button>
      <button className="jm-ghost" data-testid="button-copy-link" onClick={() => void copy(url, 'Invite link')}>Copy link</button>
      <button className="jm-ghost" data-testid="button-copy-code" onClick={() => void copy(code, 'Room code')}>Copy code</button>
    </div>
    <label className="mt-2 block text-xs">Invite link<input className="jm-control mt-1 !text-xs w-full" readOnly value={url} onFocus={e => e.target.select()} data-testid="input-invite-url" /></label>
    <label className="mt-2 block text-xs">Room code<input className="jm-control mt-1 !text-xs w-full" readOnly value={code} onFocus={e => e.target.select()} data-testid="input-invite-code" /></label>
    <p className="mt-2 text-xs">{started ? 'New players can watch now and join at the next lobby. Returning players use their existing seat on the same browser.' : 'Friends can join while lobby seats are available. A link does not reserve a seat.'}</p>
    {message && <p role="status" className="mt-2 text-xs font-bold" data-testid="status-share">{message}</p>}
  </div>;
}
