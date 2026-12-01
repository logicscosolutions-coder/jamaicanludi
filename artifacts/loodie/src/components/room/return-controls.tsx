import { useState } from 'react';
import type { ActionInput, Room } from '@workspace/api-client-react';
import { ShareInvite } from './share-invite';

export function ReturnControls({ room, busy, act, onReturn }: {
  room: Room; busy: boolean; act: (data: ActionInput) => Promise<Room | null>; onReturn: () => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const joined = !!room.meId && room.players.some(p => p.id === room.meId);
  const host = joined && room.meId === room.hostId;
  return <div className="mt-3 space-y-2" data-testid="panel-return-room">
    {joined && <button className="jm-ghost" disabled={busy} onClick={() => setChoosing(v => !v)} data-testid="button-save-room">Save & return home</button>}
    {choosing && <div className="rounded-xl border border-[#bdccbb] bg-card p-3 text-sm" data-testid="panel-exit-choice">
      <strong>Your seat stays yours on this browser.</strong>
      <p className="my-2">Online moves are already saved on the server. Returning home does not leave or forfeit your seat. Keep this browser’s guest cookie; links alone cannot restore a seat on another device.</p>
      <p className="my-2">{room.paused ? 'The table is paused until the host resumes.' : room.status !== 'playing' ? 'The lobby or result remains available.' : host ? 'Pause the whole table first, or return while play and any turn timer continue.' : 'Only the host can pause. Play and any turn timer continue while you are away; ask the host to pause first if needed.'}</p>
      <div className="flex flex-wrap gap-2">
        {host && room.status === 'playing' && !room.paused && <button className="jm-ghost" disabled={busy} data-testid="button-pause-return" onClick={async () => {
          const paused = await act({ type: 'pause' });
          if (paused?.paused) onReturn();
        }}>Pause table & return</button>}
        <button className="jm-ghost" disabled={busy} onClick={onReturn} data-testid="button-return-keep-seat">{room.status === 'playing' && !room.paused ? 'Return without pausing' : 'Return home · keep seat'}</button>
        <button className="jm-ghost" disabled={busy} onClick={() => setChoosing(false)}>Stay at table</button>
      </div>
    </div>}
    {room.status !== 'lobby' && <details className="rounded-xl border border-[#bdccbb] bg-card p-3">
      <summary className="cursor-pointer font-bold text-sm">Invite a friend</summary>
      <div className="mt-2"><ShareInvite code={room.code} started /></div>
    </details>}
  </div>;
}
