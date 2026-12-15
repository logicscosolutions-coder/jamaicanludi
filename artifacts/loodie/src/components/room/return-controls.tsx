import { useState } from 'react';
import type { ActionInput, Room } from '@workspace/api-client-react';
import { ShareInvite } from './share-invite';

function accountRecordMessage(room: Room) {
  switch (room.recordingStatus) {
    case 'signed_out':
      return room.status === 'lobby'
        ? 'Sign-in is only needed for account records, not Save & return. Sign in and link this seat before the host starts; guest return stays available on this browser.'
        : 'This round started as a guest, so it will not appear in an account record. Save & return still works on this browser; link your seat before the next round to record it.';
    case 'guest':
      return room.status === 'lobby'
        ? 'This seat is not linked yet. Link it before the host starts to record the coming round. Save & return works without linking.'
        : 'This round started before the seat was linked, so it will not count toward account records. Save & return still works on this browser; link it before the next round.';
    case 'linked':
      return 'Your seat is linked. This round will be added to your account record when play starts.';
    case 'recording':
      return room.status === 'finished'
        ? 'This round was linked to your account, and eligible progress was recorded as you played.'
        : 'This round is linked to your account, and eligible progress is being recorded as you play.';
    case 'next_round':
      return 'This round started before linking, so it will not be in your account record. Link your seat before the next round.';
    case 'different_account':
      return 'This seat belongs to a different account. Sign in with its original account to keep recording.';
    default:
      return null;
  }
}

export function ReturnControls({ room, busy, act, onReturn }: {
  room: Room; busy: boolean; act: (data: ActionInput) => Promise<Room | null>; onReturn: () => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const joined = !!room.meId && room.players.some(p => p.id === room.meId);
  const host = joined && room.meId === room.hostId;
  const recordMessage = accountRecordMessage(room);
  return <div className="mt-3 space-y-2" data-testid="panel-return-room">
    {joined && <button className="jm-ghost" disabled={busy} onClick={() => setChoosing(v => !v)} data-testid="button-save-room">Save & return home</button>}
    {choosing && <div className="rounded-xl border-2 border-[#156a4b]/25 bg-card p-3.5 text-sm shadow-sm" data-testid="panel-exit-choice">
      <strong className="text-[#142622]">Your seat is saved on this browser.</strong>
      <p className="my-1.5 text-xs text-[#4a625b]">Every move is saved on the server. When you come back to Home, tap <strong>Rejoin game</strong> at the top to jump straight back in.</p>
      {recordMessage && <p className="my-1.5 text-xs text-[#4a625b]" data-testid="text-save-return-recording-note">{recordMessage}</p>}
      <p className="my-1.5 text-xs text-[#4a625b]">{room.paused ? 'The table is paused until the host resumes.' : room.status !== 'playing' ? 'The lobby or result stays open.' : host ? 'Pause the whole table first, or return while play and any turn timer continue.' : 'Only the host can pause. Play and any turn timer continue while you are away.'}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {host && room.status === 'playing' && !room.paused && <button className="inline-flex items-center gap-1.5 rounded-xl bg-[#156a4b] px-3.5 py-2 text-xs font-extrabold text-[#fffdf5] shadow-[0_3px_0_#0e5038] hover:bg-[#125a3f] transition-colors cursor-pointer" disabled={busy} data-testid="button-pause-return" onClick={async () => {
          const paused = await act({ type: 'pause' });
          if (paused?.paused) onReturn();
        }}>Pause table & return</button>}
        <button className={host && room.status === 'playing' && !room.paused ? 'jm-ghost' : 'inline-flex items-center gap-1.5 rounded-xl bg-[#156a4b] px-3.5 py-2 text-xs font-extrabold text-[#fffdf5] shadow-[0_3px_0_#0e5038] hover:bg-[#125a3f] transition-colors cursor-pointer'} disabled={busy} onClick={onReturn} data-testid="button-return-keep-seat">{room.status === 'playing' && !room.paused ? 'Return without pausing' : 'Return home · keep seat'}</button>
        <button className="jm-ghost" disabled={busy} onClick={() => setChoosing(false)}>Stay at table</button>
      </div>
    </div>}
    {room.status !== 'lobby' && <details className="rounded-xl border border-[#bdccbb] bg-card p-3">
      <summary className="cursor-pointer font-bold text-sm">Invite a friend</summary>
      <div className="mt-2"><ShareInvite code={room.code} started /></div>
    </details>}
  </div>;
}
