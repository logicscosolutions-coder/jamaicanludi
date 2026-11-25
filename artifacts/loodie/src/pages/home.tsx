import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { ArrowRight, DoorOpen, Loader2, Plus } from 'lucide-react';
import { getGetRoomQueryKey, useCreateRoom, useJoinRoom } from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { LudiBoard, type BoardPlayer } from '@/components/ludi-board';
import { ErrorNote, Label, PaintButton, PaintInput } from '@/components/paint';
import { errorMessage } from '@/lib/game';
import { cn } from '@/lib/utils';

const PREVIEW: BoardPlayer[] = [
  { id: 'a', name: 'Red', color: 'red', pieces: [3, -1, 14, -1] },
  { id: 'b', name: 'Green', color: 'green', pieces: [8, 8, -1, -1] },
  { id: 'c', name: 'Yellow', color: 'yellow', pieces: [-1, 22, -1, 53] },
  { id: 'd', name: 'Blue', color: 'blue', pieces: [30, -1, -1, -1] },
];
const PREVIEW_6: BoardPlayer[] = ['red', 'green', 'yellow', 'blue', 'orange', 'purple'].map((c, i) => ({
  id: c,
  name: c,
  color: c,
  pieces: [i * 5 + 2, -1, -1, i === 2 ? 67 : -1],
}));

export default function Home() {
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const createRoom = useCreateRoom();
  const joinRoom = useJoinRoom();
  const [name, setName] = useState(() => localStorage.getItem('loodie:name') ?? '');
  const [capacity, setCapacity] = useState(4);
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [error, setError] = useState<string | null>(null);

  const busy = createRoom.isPending || joinRoom.isPending;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const n = name.trim();
    if (!n) return setError('Tell the table your name first.');
    localStorage.setItem('loodie:name', n);
    try {
      if (mode === 'create') {
        const room = await createRoom.mutateAsync({ data: { name: n, capacity } });
        qc.setQueryData(getGetRoomQueryKey(room.code), room);
        navigate(`/room/${room.code}`);
      } else {
        const c = code.trim().toUpperCase();
        if (!c) return setError('Enter the room code your friend sent.');
        const room = await joinRoom.mutateAsync({ code: c, data: { name: n } });
        qc.setQueryData(getGetRoomQueryKey(room.code), room);
        navigate(`/room/${room.code}`);
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <div className="min-h-[100dvh] overflow-x-hidden">
      <SiteHeader />

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="grid lg:grid-cols-[1.05fr_1fr] gap-10 lg:gap-14 items-center pt-6 lg:pt-12 pb-16">
          <div className="order-2 lg:order-1 rise">
            <p className="font-mono text-xs uppercase tracking-[0.22em] text-foreground/60">Jamaican Ludi, online</p>
            <h1 className="font-display text-[3.2rem] sm:text-7xl leading-[0.92] mt-3">
              Pull up a chair.
              <br />
              <span className="relative inline-block">
                <span className="relative z-10">The board set.</span>
                <span className="absolute left-0 right-0 bottom-1 h-4 bg-[#f6c218] -z-0 -rotate-1" />
              </span>
            </h1>
            <p className="mt-5 text-lg max-w-md text-foreground/75">
              The same painted board from the verandah, now with your cousin in Toronto and your aunty in Mandeville. Open a private room, send the
              code, roll.
            </p>

            <form onSubmit={submit} className="mt-8 rounded-2xl bg-card sticker p-5 sm:p-6 max-w-lg" data-testid="form-home">
              <div className="flex rounded-xl border-2 border-foreground overflow-hidden mb-5" role="tablist">
                {(['create', 'join'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => {
                      setMode(m);
                      setError(null);
                    }}
                    className={cn(
                      'flex-1 py-2.5 font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors',
                      mode === m ? 'bg-foreground text-[#f6e9c9]' : 'hover:bg-foreground/5',
                    )}
                    data-testid={`tab-${m}`}
                  >
                    {m === 'create' ? <Plus className="w-4 h-4" /> : <DoorOpen className="w-4 h-4" />}
                    {m === 'create' ? 'Open a room' : 'Join with code'}
                  </button>
                ))}
              </div>

              <Label htmlFor="name">Your name at the table</Label>
              <PaintInput id="name" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="e.g. Miss Pearline" data-testid="input-name" />

              {mode === 'create' ? (
                <div className="mt-5">
                  <Label>How many players</Label>
                  <div className="grid grid-cols-9 gap-1.5">
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setCapacity(n)}
                        className={cn(
                          'aspect-square rounded-lg border-2 border-foreground font-mono font-bold text-sm btn-press',
                          capacity === n ? (n <= 4 ? 'bg-[#0f8a43] text-[#fff6e6]' : 'bg-[#1f6fd1] text-[#fff6e6]') : 'bg-[#fffaf0]',
                        )}
                        data-testid={`button-capacity-${n}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <p className="mt-2 text-sm text-foreground/65" data-testid="text-board-kind">
                    {capacity <= 4
                      ? 'Traditional four-arm board. Start any time two people are seated.'
                      : `Expanded ${capacity}-sector ring board, a custom adaptation for bigger families.`}
                  </p>
                </div>
              ) : (
                <div className="mt-5">
                  <Label htmlFor="code">Room code</Label>
                  <PaintInput
                    id="code"
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="ABCD"
                    className="font-mono tracking-[0.3em] uppercase"
                    data-testid="input-code"
                  />
                </div>
              )}

              {error && (
                <div className="mt-4">
                  <ErrorNote testId="text-home-error">{error}</ErrorNote>
                </div>
              )}

              <PaintButton type="submit" tone={mode === 'create' ? 'green' : 'gold'} disabled={busy} className="mt-5 w-full" data-testid="button-submit-home">
                {busy ? <Loader2 className="w-5 h-5 animate-spin" /> : <ArrowRight className="w-5 h-5" />}
                {mode === 'create' ? 'Open the room' : 'Take my seat'}
              </PaintButton>
            </form>
          </div>

          <motion.div
            className="order-1 lg:order-2 relative mx-auto w-full max-w-[540px]"
            initial={{ opacity: 0, rotate: -8, y: 30 }}
            animate={{ opacity: 1, rotate: -3, y: 0 }}
            transition={{ type: 'spring', stiffness: 60, damping: 14 }}
          >
            <div className="absolute -inset-6 rounded-[2rem] bg-[#0f8a43]/15 rotate-6" />
            <LudiBoard players={PREVIEW} className="relative w-full drop-shadow-[0_24px_30px_rgba(60,30,10,.35)]" currentSeat={0} />
            <span className="absolute -bottom-3 right-4 rotate-3 rounded-full bg-[#f6c218] sticker px-3 py-1 font-mono text-[11px] uppercase tracking-widest">
              Hand-painted, 2 to 4
            </span>
          </motion.div>
        </section>

        <section className="py-16 border-t-2 border-dashed border-foreground/20 grid md:grid-cols-[1fr_1.2fr] gap-10 items-center">
          <div className="relative max-w-[420px] mx-auto w-full">
            <LudiBoard players={PREVIEW_6} className="w-full rotate-2 drop-shadow-[0_18px_24px_rgba(60,30,10,.3)]" />
          </div>
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.22em] text-foreground/60">Big family, bigger board</p>
            <h2 className="font-display text-4xl sm:text-5xl mt-2 leading-none">Five to ten? We built the ring.</h2>
            <p className="mt-4 text-foreground/75 max-w-lg">
              The traditional board seats four. For Sunday dinner crowds, Jamaica Ludi lays out an expanded ring with one painted sector per player,
              thirteen squares each, every seat with its own colour, base, and home lane. A custom adaptation, same rules.
            </p>
          </div>
        </section>

        <section className="py-16 border-t-2 border-dashed border-foreground/20">
          <h2 className="font-display text-4xl sm:text-5xl leading-none max-w-xl">How a game reach you.</h2>
          <ol className="mt-10 space-y-6 max-w-3xl">
            {[
              ['Open a room', 'Pick how many seats. You get a short code and a link.', '#0f8a43'],
              ['Send it to the group chat', 'Friends tap the link, type a name, and sit down. No accounts, no passwords.', '#f6c218'],
              ['Host starts at two or more', 'Everyone rolls one die for first turn. Highest goes, ties roll again.', '#d9342b'],
              ['Six to come out, exact roll to go home', 'Build blocks, capture strays, and form a block at your home gate to unlock the lane.', '#1f6fd1'],
            ].map(([t, d, c], i) => (
              <li key={t} className={cn('flex gap-5 items-start', i % 2 === 1 && 'sm:ml-16')}>
                <span className="font-display text-3xl w-14 h-14 shrink-0 grid place-items-center rounded-xl sticker" style={{ background: c, color: c === '#f6c218' ? '#1a1410' : '#fff6e6' }}>
                  {i + 1}
                </span>
                <div>
                  <h3 className="font-bold text-xl">{t}</h3>
                  <p className="text-foreground/70">{d}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="py-16 border-t-2 border-dashed border-foreground/20">
          <div className="rounded-3xl bg-foreground text-[#f6e9c9] p-8 sm:p-12 relative overflow-hidden">
            <div className="absolute inset-y-0 right-0 w-2/5 hidden sm:block opacity-90" style={{ background: 'linear-gradient(135deg, transparent 49%, #f6c218 49% 51%, transparent 51%), linear-gradient(45deg, transparent 49%, #f6c218 49% 51%, transparent 51%), #0f8a43' }} />
            <div className="relative max-w-lg">
              <h2 className="font-display text-4xl leading-none">No slipping dice off the board here.</h2>
              <p className="mt-4 text-[#f6e9c9]/80">
                At the real table, a die that lands off the board loses your turn. Online, the server rolls fair and every roll counts. The rest is pure
                Jamaican Ludi.
              </p>
              <Link href="/rules" className="inline-flex items-center gap-2 mt-6 font-bold text-[#f6c218] underline underline-offset-4" data-testid="link-rules-cta">
                Read the full rules <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="paint-stripe h-3 mt-6" />
      <p className="text-center font-mono text-xs py-5 text-foreground/50">Jamaica Ludi. Play nice, block hard.</p>
    </div>
  );
}
