import { ReleaseFooterLinks } from '@/components/release-shell';
import '@/quick.css';
import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUpRight, CircleDot, Dices, Globe2, Loader2, Repeat2, Users } from 'lucide-react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { getGetRoomQueryKey, useCreateRoom, useJoinRoom } from '@workspace/api-client-react';
import { LudiBoard, type BoardPlayer } from '@/components/ludi-board';
import { DraftBoardPreview } from '@/components/draft/draft-board';
import { SiteHeader } from '@/components/site-header';
import { errorMessage } from '@/lib/game';
import { ContinueGames } from '@/components/continue-games';
import { playerName as rememberedName } from '@/lib/saved-games';
import { COLORS as seatColors, MIN_PLAYERS, MAX_PLAYERS } from '@workspace/ludi-engine';
import { ColorPreference } from '@/components/color-preference';
import { useColorPreference } from '@/hooks/use-color-preference';
import { reportColorPreferenceEntry } from '@/lib/color-preference';

const demoNames = ['You', 'Shanice', 'Andre', 'Keisha', 'Devon', 'Talia', 'Marcus', 'Nia', 'Jamal', 'Asha'];

export default function Home({ hub }: { hub?: ReactNode } = {}) {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const createRoom = useCreateRoom();
  const joinRoom = useJoinRoom();
  const preference = useColorPreference();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState(rememberedName);
  const [seats, setSeats] = useState(4);
  const [corner, setCorner] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [boardSize, setBoardSize] = useState(4);
  const [boardFlipped, setBoardFlipped] = useState(false);
  const players = useMemo<BoardPlayer[]>(() => Array.from({ length: boardSize }, (_, index) => ({
    id: `seat-${index}`,
    name: demoNames[index],
    color: seatColors[index],
    pieces: [index === 0 ? 4 : 8 + index, -1, -1, -1],
  })), [boardSize]);

  const busy = createRoom.isPending || joinRoom.isPending;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    const playerName = name.trim();
    if (!playerName) { setError('Tell the table your name first.'); return; }
    const code = inviteCode.trim().toUpperCase();
    if (mode === 'join' && !code) { setError('Enter the room code your friend sent.'); return; }
    const cornerName = corner.trim();
    const preferredColor = seatColors.find(color => color === preference.color);
    const entryPoint = mode === 'create' ? 'create' : 'home_join';
    try { localStorage.setItem('loodie:name', playerName); } catch { /* Optional nickname; not game progress. */ }
    try {
      const room = mode === 'create'
        ? await createRoom.mutateAsync({ data: { name: playerName, capacity: seats, cornerName: cornerName || undefined, preferredColor } })
        : await joinRoom.mutateAsync({ code, data: { name: playerName, cornerName: cornerName || undefined, preferredColor } });
      reportColorPreferenceEntry(preferredColor, room, entryPoint);
      queryClient.setQueryData(getGetRoomQueryKey(room.code), room);
      navigate(`/room/${room.code}`);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return <div>
    <div className="jm-shell">
      <SiteHeader compact />

      <main className="jm-main">
        <section className="jm-stage" aria-label="Game board preview">
          <div className="jm-stage-head">
            <span className="jm-pill">{boardFlipped ? 'Flip side of the board' : 'The family table'}</span>
            <span className="jm-count">
              {boardFlipped ? 'JAMAICAN DRAFT · 8×8 PREVIEW' : `${boardSize}-PLAYER BOARD PREVIEW`}
            </span>
          </div>
          <div className="jm-board-wrap" style={{ perspective: '1400px' }}>
            <div
              data-testid="home-board-flipper"
              data-flipped={boardFlipped ? 'true' : 'false'}
              style={{
                position: 'relative',
                width: '100%',
                transformStyle: 'preserve-3d',
                transition: 'transform 720ms cubic-bezier(0.22, 1, 0.36, 1)',
                transform: boardFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
              }}
            >
              <div style={{ backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}>
                <LudiBoard players={players} currentSeat={0} className="jm-board-art" />
              </div>
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  backfaceVisibility: 'hidden',
                  WebkitBackfaceVisibility: 'hidden',
                  transform: 'rotateY(180deg)',
                }}
              >
                <DraftBoardPreview className="w-full" />
              </div>
            </div>
          </div>
          <div className="jm-stage-foot flex-wrap gap-2">
            {boardFlipped ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href="/draft/solo"
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#163b30] px-3.5 py-1.5 text-xs font-extrabold text-[#fff6e6] hover:bg-[#1f5041] transition-colors"
                    data-testid="link-flipped-draft-solo"
                  >
                    Play Draft Solo <ArrowUpRight size={13} aria-hidden="true" />
                  </Link>
                  <Link
                    href="/draft"
                    className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#163b30] bg-[#f6c218] px-3 py-1 text-xs font-extrabold text-[#1a1410] hover:bg-[#ffd043] transition-colors"
                    data-testid="link-flipped-draft-hub"
                  >
                    Private Room
                  </Link>
                </div>
                <button
                  type="button"
                  onClick={() => setBoardFlipped(false)}
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#163b30] bg-[#fffaf0] px-3 py-1 text-xs font-extrabold text-[#163b30] hover:bg-[#eaf7ee] transition-colors cursor-pointer"
                  data-testid="button-flip-to-ludi"
                >
                  <Repeat2 size={14} aria-hidden="true" /> Flip back to Ludi
                </button>
              </>
            ) : (
              <>
                <span><strong>One board.</strong> Plenty stories.</span>
                <button
                  type="button"
                  onClick={() => setBoardFlipped(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#163b30] bg-[#fffaf0] px-3 py-1 text-xs font-extrabold text-[#163b30] hover:bg-[#f6c218]/35 transition-colors cursor-pointer"
                  data-testid="link-flip-draft"
                >
                  <Repeat2 size={14} aria-hidden="true" /> Flip board · Play Draft
                </button>
              </>
            )}
          </div>
        </section>

        <section className="jm-panel">
          <p className="jm-eyebrow">Roll in together</p>
          <h1 className="jm-title">Good times.<span>Good company.</span></h1>
          <p className="jm-deck">Pull up a seat for a round of Ludi. Make a private room, share the code, and let the family talk get lively.</p>
          {hub}
          <Link href="/demo" className="jm-try" data-testid="link-try-demo">
            <span className="jm-try-icon" aria-hidden="true"><Dices size={18} /></span>
            <span className="jm-try-copy"><strong>Try gameplay solo</strong><span>Practice table against three computer players. No room needed.</span></span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
          <ContinueGames />
          <div className="qm-choice" role="group" aria-label="Choose how to play online" data-testid="group-play-choice">
            <Link href="/quick-match" className="qm-choice-card sea" data-testid="link-quick-match">
              <Globe2 size={20} aria-hidden="true" />
              <span><strong>Quick Match</strong><small>Four players, preset chat, 60-second turns. Alias and avatar only.</small></span>
              <ArrowUpRight size={17} aria-hidden="true" />
            </Link>
            <a href="#private-room" className="qm-choice-card" data-testid="link-private-room">
              <Users size={20} aria-hidden="true" />
              <span><strong>Private Room</strong><small>Your crew, your code, your rules. Set up below.</small></span>
            </a>
          </div>
          <div id="private-room" className="jm-mode-switch" role="group" aria-label="Choose room action">
            <button type="button" disabled={busy} data-testid="tab-create" aria-pressed={mode === 'create'} onClick={() => { setMode('create'); setError(''); }}>Create a room</button>
            <button type="button" disabled={busy} data-testid="tab-join" aria-pressed={mode === 'join'} onClick={() => { setMode('join'); setError(''); }}>Join a room</button>
          </div>
          <form className="jm-form" onSubmit={submit} data-testid="form-home" aria-busy={busy}>
            <label className="jm-field">
              <span className="jm-label">Your name</span>
              <input className="jm-control" data-testid="input-name" autoComplete="nickname" value={name} onChange={(event) => setName(event.target.value)} placeholder="What should we call you?" maxLength={24} disabled={busy} required />
            </label>
            <label className="jm-field">
              <span className="jm-label">Corner name <span>Optional · {corner.length}/24</span></span>
              <input className="jm-control" data-testid="input-corner" autoComplete="off" value={corner} onChange={(event) => setCorner(event.target.value)} placeholder="Jamaica, Brazil, Uncle's verandah..." maxLength={24} disabled={busy} />
            </label>
            {mode === 'create' ? <div className="jm-form-row">
              <label className="jm-field">
                <span className="jm-label">Seats <span>{seats} players</span></span>
                <select className="jm-control" data-testid="select-capacity" value={seats} disabled={busy} onChange={(event) => { const count = Number(event.target.value); setSeats(count); setBoardSize(count); }}>
                  {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, index) => index + MIN_PLAYERS).map((count) => <option key={count} value={count}>{count} players</option>)}
                </select>
              </label>
              <div className="jm-field">
                <span className="jm-label">Room type</span>
                <div className="jm-control" style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#37604c', fontWeight: 700 }}><Users size={16} aria-hidden="true" /> Private room</div>
              </div>
            </div> : <label className="jm-field">
              <span className="jm-label">Invite code</span>
              <input className="jm-control" data-testid="input-code" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={inviteCode} onChange={(event) => setInviteCode(event.target.value.toUpperCase())} placeholder="Enter room code" maxLength={12} disabled={busy} required />
            </label>}
            <ColorPreference preference={preference} capacity={mode === 'create' ? seats : undefined} disabled={busy} />
            <button className="jm-submit" type="submit" disabled={busy} data-testid="button-submit-home">{busy ? 'Connecting…' : mode === 'create' ? 'Set up a room' : 'Get in the game'} {busy ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <ArrowUpRight size={17} aria-hidden="true" />}</button>
            <p className="jm-form-hint">Private by default. Share your invite link only with your crew.</p>
            <p className="jm-form-hint" data-testid="text-board-kind">{seats <= 4 ? 'Traditional board. Start when two or more friends are seated.' : 'Expanded board for 5–6 players. Start with two or more; the board follows the number who join.'}</p>
            {error && <div className="jm-notice jm-error" role="alert" data-testid="text-home-error">{error}</div>}
          </form>
          <label className="jm-board-mode">
            <CircleDot size={14} aria-hidden="true" />
            Board preview
            <select aria-label="Preview board topology" value={boardSize} onChange={(event) => setBoardSize(Number(event.target.value))}>
              {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map(count =>
                <option key={count} value={count}>{count <= 4 ? 'Classic cross' : 'Expanded ring'} · {count} seats</option>)}
            </select>
          </label>
        </section>
      </main>
      <footer className="jm-footer"><span><strong>Jamaican Ludi</strong> · Pass the good times around.</span><span>2–6 players · Private rooms</span><ReleaseFooterLinks /></footer>
    </div>
  </div>;
}

