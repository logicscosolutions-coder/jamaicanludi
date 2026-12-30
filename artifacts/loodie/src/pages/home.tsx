import { ReleaseFooterLinks } from '@/components/release-shell';
import { AppStoreBanner } from '@/components/app-store-banner';
import '@/quick.css';
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowUpRight, Bot, CircleDot, Dices, Eye, Flame, Globe2, Loader2, Repeat2, Sparkles, Trophy, Users } from 'lucide-react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { getGetRoomQueryKey, useCreateRoom, useJoinRoom } from '@workspace/api-client-react';
import { LudiBoard, type BoardPlayer } from '@/components/ludi-board';
import { DraftBoardPreview } from '@/components/draft/draft-board';
import { SiteHeader } from '@/components/site-header';
import { errorMessage } from '@/lib/game';
import { createDraftRoom, joinDraftRoom } from '@/lib/draft-api';
import { ContinueGames } from '@/components/continue-games';
import { ContinueDraftGames } from '@/components/draft/continue-draft-games';
import { playerName as rememberedName, rememberDraftRoom } from '@/lib/saved-games';
import { COLORS as seatColors, MIN_PLAYERS, MAX_PLAYERS } from '@workspace/ludi-engine';
import { DRAFT_DIFFICULTIES, type DraftDifficulty } from '@workspace/ludi-engine/draft';
import { ColorPreference } from '@/components/color-preference';
import { useColorPreference } from '@/hooks/use-color-preference';
import { reportColorPreferenceEntry } from '@/lib/color-preference';
import { AccountSavePrompt } from '@/components/auth/account-save-prompt';
import { AdSlot } from '@/components/ads/ad-slot';
import { useAccountDisplayName } from '@/hooks/use-account';

const demoNames = ['You', 'Shanice', 'Andre', 'Keisha', 'Devon', 'Talia', 'Marcus', 'Nia', 'Jamal', 'Asha'];

export default function Home({ hub }: { hub?: ReactNode } = {}) {
  const [, navigate] = useLocation();
  const queryClient = useQueryClient();
  const createRoom = useCreateRoom();
  const joinRoom = useJoinRoom();
  const preference = useColorPreference();
  const accountDisplayName = useAccountDisplayName();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState(rememberedName);
  const nameEditedRef = useRef(false);
  useEffect(() => {
    if (!nameEditedRef.current && !name.trim() && accountDisplayName) {
      setName(accountDisplayName);
    }
  }, [accountDisplayName, name]);
  const [seats, setSeats] = useState(4);
  const [corner, setCorner] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState('');
  const [boardSize, setBoardSize] = useState(4);
  const [boardFlipped, setBoardFlipped] = useState(false);
  const [draftMode, setDraftMode] = useState<'create' | 'join'>('create');
  const [draftDifficulty, setDraftDifficulty] = useState<DraftDifficulty>('standard');
  const [draftHuff, setDraftHuff] = useState(true);
  const [draftCode, setDraftCode] = useState('');
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftError, setDraftError] = useState('');

  const submitDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draftBusy) return;
    setDraftError('');
    const playerName = name.trim();
    if (!playerName) { setDraftError('Tell the table your name first.'); return; }
    const code = draftCode.trim().toUpperCase();
    if (draftMode === 'join' && code.length < 6) { setDraftError('Enter the 6-character Draughts room code.'); return; }
    try { localStorage.setItem('loodie:name', playerName); } catch { /* ignore */ }
    setDraftBusy(true);
    try {
      const room = draftMode === 'create'
        ? await createDraftRoom(playerName, draftHuff)
        : await joinDraftRoom(code, playerName);
      try { rememberDraftRoom(room.code); } catch { /* ignore storage errors */ }
      navigate(`/draft/${room.code}`);
    } catch (err) {
      setDraftError(err instanceof Error ? err.message : 'Could not open Draughts table.');
    } finally {
      setDraftBusy(false);
    }
  };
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
      <AppStoreBanner />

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
                <span><strong>Jamaican Draughts.</strong> Flip side active.</span>
                <button
                  type="button"
                  onClick={() => setBoardFlipped(false)}
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#163b30] bg-[#fffaf0] px-3.5 py-1.5 text-xs font-extrabold text-[#163b30] hover:bg-[#eaf7ee] transition-colors cursor-pointer"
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
                  className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#163b30] bg-[#fffaf0] px-3.5 py-1.5 text-xs font-extrabold text-[#163b30] hover:bg-[#f6c218]/35 transition-colors cursor-pointer"
                  data-testid="link-flip-draft"
                >
                  <Repeat2 size={14} aria-hidden="true" /> Flip board · Play Draughts
                </button>
              </>
            )}
          </div>
        </section>

        {boardFlipped ? (
          <section className="jm-panel" data-testid="panel-home-draft">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#163b30] px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-[#f6c218]">
                Active board · Jamaican Draughts
              </span>
              <button
                type="button"
                onClick={() => setBoardFlipped(false)}
                className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#163b30] bg-[#fffaf0] px-3 py-1 text-xs font-extrabold text-[#163b30] hover:bg-[#eaf7ee] transition-colors cursor-pointer"
                data-testid="button-panel-flip-to-ludi"
              >
                <Repeat2 size={13} aria-hidden="true" /> Flip to Ludi
              </button>
            </div>
            <h1 className="jm-title">Jamaican Draughts.<span>Your move.</span></h1>
            <p className="jm-deck">8×8 black playable squares, forward &amp; backward captures, flying kings, and clear draw rules. Challenge the computer or open a private 2-player table.</p>

            <ContinueDraftGames />

            <div className="rounded-2xl border-2 border-[#163b30]/15 bg-[#fffdf7] p-4 space-y-3" data-testid="home-draft-solo-card">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wide text-[#163b30]">Play Draughts Solo · Choose level</span>
                <span className="text-[11px] font-semibold text-foreground/60">No room needed</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {DRAFT_DIFFICULTIES.map(level => {
                  const active = draftDifficulty === level.id;
                  const isChampion = level.id === 'champion';
                  return (
                    <button
                      key={level.id}
                      type="button"
                      onClick={() => setDraftDifficulty(level.id)}
                      className={`flex flex-col items-start rounded-xl border-2 px-3 py-2 text-left transition-all cursor-pointer ${
                        isChampion
                          ? active
                            ? 'border-[#f6c218] bg-gradient-to-br from-[#1f1a12] to-[#11100d] text-[#fff6e6]'
                            : 'border-[#d4a017]/60 bg-gradient-to-br from-[#fff9e6] to-[#f8ecc2] text-[#1a1410]'
                          : active
                            ? 'border-[#163b30] bg-[#163b30] text-[#fff6e6]'
                            : 'border-foreground/15 bg-[#fffaf0] text-[#163b30]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 text-xs font-extrabold">
                          {level.id === 'champion' ? <Trophy className="h-3.5 w-3.5 text-[#f6c218]" /> :
                           level.id === 'hard' ? <Flame className="h-3.5 w-3.5 text-[#ff8a65]" /> :
                           level.id === 'standard' ? <Sparkles className="h-3.5 w-3.5 text-[#f6c218]" /> :
                           <Bot className="h-3.5 w-3.5 opacity-75" />}
                          {level.label}
                        </span>
                        {level.badge && (
                          <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-black tracking-wider ${active ? 'bg-[#f6c218] text-[#1a1410]' : 'bg-[#1a1410] text-[#f6c218]'}`}>
                            {level.badge}
                          </span>
                        )}
                      </div>
                      <span className={`text-[11px] ${active ? 'opacity-85' : 'opacity-70'}`}>{level.tagline}</span>
                    </button>
                  );
                })}
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-[#163b30]">
                <input
                  type="checkbox"
                  className="h-4 w-4 accent-[#0f8a43]"
                  checked={draftHuff}
                  onChange={e => setDraftHuff(e.target.checked)}
                />
                Mandatory capture (on by default)
              </label>
              <p className="text-[11px] text-foreground/65">
                If a player skips an available capture, the opponent may choose one of the pieces that could have captured. Turn this off to have the game block non-capturing moves directly.
              </p>
              <button
                type="button"
                onClick={() => navigate(`/draft/solo?difficulty=${draftDifficulty}&huff=${draftHuff ? '1' : '0'}`)}
                data-testid="button-home-play-draft-solo"
                className="jm-submit w-full"
              >
                Play Draughts Solo <ArrowUpRight size={17} aria-hidden="true" />
              </button>
            </div>

            <div className="jm-mode-switch" role="group" aria-label="Choose Draughts room action">
              <button type="button" disabled={draftBusy} aria-pressed={draftMode === 'create'} onClick={() => { setDraftMode('create'); setDraftError(''); }}>Create Draughts table</button>
              <button type="button" disabled={draftBusy} aria-pressed={draftMode === 'join'} onClick={() => { setDraftMode('join'); setDraftError(''); }}>Join Draughts table</button>
            </div>
            <form className="jm-form" onSubmit={submitDraft} data-testid="form-home-draft" aria-busy={draftBusy}>
              <label className="jm-field">
                <span className="jm-label">Your name</span>
                <input className="jm-control" autoComplete="nickname" value={name} onChange={(event) => { nameEditedRef.current = true; setName(event.target.value); }} placeholder="What should we call you?" maxLength={24} disabled={draftBusy} required />
              </label>
              {draftMode === 'join' && (
                <label className="jm-field">
                  <span className="jm-label">Draughts room code</span>
                  <input className="jm-control font-mono uppercase tracking-widest" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={draftCode} onChange={(event) => setDraftCode(event.target.value.toUpperCase())} placeholder="Enter 6-letter code" maxLength={6} disabled={draftBusy} required />
                </label>
              )}
              <AccountSavePrompt variant="entry" />
              <button className="jm-submit" type="submit" disabled={draftBusy} data-testid="button-home-submit-draft">
                {draftBusy ? 'Opening Draughts table…' : draftMode === 'create' ? 'Create 2-player Draughts table' : 'Join Draughts table'}
                {draftBusy ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <ArrowUpRight size={17} aria-hidden="true" />}
              </button>
              <p className="jm-form-hint">Private 2-player Jamaican Draughts table with Jamaican voice taunts &amp; instant rematch.</p>
              {draftError && <div className="jm-notice jm-error" role="alert">{draftError}</div>}
            </form>
          </section>
        ) : (
        <section className="jm-panel">
          <p className="jm-eyebrow">Roll in together</p>
          <h1 className="jm-title">Good times.<span>Good company.</span></h1>
          <p className="jm-deck">Pull up a seat for a round of Ludi. Make a private room, share the code, and let the family talk get lively.</p>
          <ContinueGames />
          {hub}
          <Link href="/demo" className="jm-try" data-testid="link-try-demo">
            <span className="jm-try-icon" aria-hidden="true"><Dices size={18} /></span>
            <span className="jm-try-copy"><strong>Try gameplay solo</strong><span>Practice table against three computer players. No room needed.</span></span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
          <div className="qm-choice" role="group" aria-label="Choose how to play online" data-testid="group-play-choice">
            <Link href="/quick-match" className="qm-choice-card sea" data-testid="link-quick-match">
              <Globe2 size={20} aria-hidden="true" />
              <span><strong>Quick Match</strong><small>Four players, preset chat, 60-second turns. Your chosen name and avatar.</small></span>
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
              <input className="jm-control" data-testid="input-name" autoComplete="nickname" value={name} onChange={(event) => { nameEditedRef.current = true; setName(event.target.value); }} placeholder="What should we call you?" maxLength={24} disabled={busy} required />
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
            <AccountSavePrompt variant="entry" />
            <button className="jm-submit" type="submit" disabled={busy} data-testid="button-submit-home">{busy ? 'Connecting…' : mode === 'create' ? 'Set up a room' : 'Get in the game'} {busy ? <Loader2 size={17} className="animate-spin" aria-hidden="true" /> : <ArrowUpRight size={17} aria-hidden="true" />}</button>
            {mode === 'join' && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const code = inviteCode.trim().toUpperCase();
                  if (!code) { setError('Enter the room code you want to watch.'); return; }
                  setError('');
                  navigate(`/room/${code}?spectate=1`);
                }}
                data-testid="button-spectate-home"
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-[#163b30]/25 bg-[#fffdf5] px-4 py-2.5 text-sm font-extrabold text-[#163b30] hover:border-[#156a4b] hover:bg-[#eef9f1] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Eye size={16} aria-hidden="true" /> Watch as spectator
              </button>
            )}
            <p className="jm-form-hint">Private by default. Share your invite link only with your crew.</p>
            <p className="jm-form-hint" data-testid="text-board-kind">Traditional board for 2–4 players. Extra friends can watch live as spectators.</p>
            {error && (
              <div className="jm-notice jm-error space-y-2" role="alert" data-testid="text-home-error">
                <p>{error}</p>
                {mode === 'join' && inviteCode.trim().length > 0 && /full|started|underway/i.test(error) && (
                  <button
                    type="button"
                    onClick={() => navigate(`/room/${inviteCode.trim().toUpperCase()}?spectate=1`)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#156a4b] px-3 py-1.5 text-xs font-extrabold text-[#fffdf5] hover:bg-[#125a3f] cursor-pointer"
                    data-testid="button-error-spectate"
                  >
                    <Eye size={13} aria-hidden="true" /> Watch this table live
                  </button>
                )}
              </div>
            )}
          </form>
          <label className="jm-board-mode">
            <CircleDot size={14} aria-hidden="true" />
            Board preview
            <select aria-label="Preview board topology" value={boardSize} onChange={(event) => setBoardSize(Number(event.target.value))}>
              {Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map(count =>
                <option key={count} value={count}>Classic cross · {count} seats</option>)}
            </select>
          </label>
        </section>
        )}
      </main>
      <div className="mx-auto max-w-5xl px-4">
        <AdSlot placement="home-footer" format="banner" />
      </div>
      <footer className="jm-footer"><span><strong>{boardFlipped ? 'Jamaican Draughts' : 'Jamaican Ludi'}</strong> · Pass the good times around.</span><span>{boardFlipped ? '2 players · 8×8 black squares' : '2–4 players · Private rooms'}</span><ReleaseFooterLinks /></footer>
    </div>
  </div>;
}

