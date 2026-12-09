import { useEffect } from 'react';
import { Link } from 'wouter';
import { ArrowRight } from 'lucide-react';
import { SiteHeader } from '@/components/site-header';

const COLORS = ['#0f8a43', '#f6c218', '#d9342b', '#1f6fd1'];

const RULES: { title: string; body: string[]; note?: string }[] = [
  { title: 'Choose a colour', body: ['Choose a color and place your playing pieces in the starting section for your color.'], note: 'Jamaican Ludi seats you with your own colour and base automatically.' },
  { title: 'Who goes first', body: ['Everyone starts with all four pieces in their own base. Players take turns rolling clockwise. The first player to roll a six can born a piece and starts playing on the board. Each other player must roll their own six before bringing a piece out.'], note: 'First to throw a six / born first plays. There is no highest-roll contest or tie-break roll, and no pieces leave base automatically.' },
  {
    title: 'Dice on the board',
    body: ['All rolls of the dice must be made on the game board to be valid. Once play begins if one or both die rolled touches the board and comes to rest off the board, then play passes to the next player.'],
    note: 'Online, dice never leave the board. Every roll is valid.',
  },
  { title: 'Six to come out', body: ['In order to move your pieces they must first be placed on your start gate. This can only be done by rolling a 6. If you roll something other than a 6 and do not have a piece on the track, then play passes to the next player.'] },
  {
    title: 'Moving',
    body: ['Roll the dice on your turn to either move your piece/s forward in a clockwise manner, or use the opportunity to move one of your pieces from the BASE to the track (by rolling a 6). If no piece can legally move according to the number thrown, play passes to the next player.'],
    note: 'Use each die on the same piece or on different pieces, or combine both dice into one move.',
  },
  { title: 'Sixes give extra turns', body: ['Whenever you throw a 6 you get an extra turn. You could move your piece out of the starting location and move it farther along the path.'] },
  {
    title: 'BLOCKs',
    body: [
      'a) BLOCKs are created when a player moves (two or more) of their pieces onto the same square by the exact amount of moves that would place a piece in that square section.',
      'b) A BLOCK can only be landed on or passed over by the player creating the BLOCK. All other players are forced to queue behind the BLOCK.',
      'c) BLOCKs cannot be captured.',
      "d) If a BLOCK is formed on an opponent's start gate, no pieces from that BASE may advance to the track until the way is clear.",
    ],
  },
  {
    title: 'Kill (capture)',
    body: [
      "If a piece is moved to a square occupied by an opponent's piece that is not a BLOCK the opponent piece is captured and sent back to its BASE and must start all over again.",
      "If a player's piece movement (or one of its sub-moves in case of a multi-roll) ends at a square, which is occupied by an opponent's piece, this piece is captured and returned to the opponent's BASE. The captured piece can only be returned to the board only if a 6 is rolled.",
    ],
    note: 'Back home, sending an opponent’s piece back to base is called a kill.',
  },
  {
    title: 'Heaven · the Jamaican flag',
    body: [
      "After completing a lap, a piece follows its own arrow directly into its home lane toward the Jamaican flag. In standard play, no partner or entrance block is required, and you do not have to stop on the arrow: keep counting the same die or ordered combination of both dice. You must use the exact count to finish in Heaven; you cannot overshoot the flag.",
      "Optional House Rule — Home Entrance Block: Hosts can turn on the Home Entrance Block rule in the lobby before starting. When enabled, you must stack at least two of your own pieces on the entrance square to your home path before any of your pieces can move into your home lane. Once that block is formed, your home lane is unlocked for all of your pieces (exact count into Heaven still applies).",
    ],
    note: 'Standard play needs no entrance block; hosts can optionally enable the Home Entrance Block house rule in the lobby.',
  },
  { title: 'Winning and placings', body: ['Bring all four pieces into your own coloured Heaven triangle to claim a place. The first player home takes 1st, then the remaining players keep playing for 2nd and 3rd. In a four-player game, the last remaining player takes 4th without having to finish every piece. Expanded games continue the same way for all remaining places.'] },
];

export default function RulesPage() {
  useEffect(() => {
    document.title = 'Rules | Jamaican Ludi';
  }, []);
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 sm:px-6 pb-20">
        <header className="pt-8 pb-10 rise">
          <p className="font-mono text-xs uppercase tracking-[0.22em] text-foreground/60">How to play Ludi</p>
          <h1 className="font-display text-5xl sm:text-6xl leading-[0.95] mt-2">Jamaican rules.</h1>
          <p className="mt-4 text-lg text-foreground/75">
            This game is played by 2, 3, or 4 players, with a game board, 4 markers or pieces per player, and a set of two dice.
          </p>
          <p className="mt-3 text-sm text-foreground/60 border-l-4 border-[#1f6fd1] pl-3">
            Jamaican Ludi also seats 5 or 6 players on an expanded ring board, one sector per player. New tables have a maximum of six players. That layout is a custom adaptation; the rules
            stay the same.
          </p>
        </header>

        <ol className="space-y-10">
          {RULES.map((r, i) => (
            <li key={r.title} className="grid grid-cols-[3.25rem_1fr] gap-4" data-testid={`rule-${i + 1}`}>
              <span
                className="font-display text-2xl w-13 h-13 w-[3.25rem] h-[3.25rem] rounded-xl sticker grid place-items-center"
                style={{ background: COLORS[i % 4], color: i % 4 === 1 ? '#1a1410' : '#fff6e6' }}
              >
                {i + 1}
              </span>
              <div>
                <h2 className="font-display text-2xl leading-tight">{r.title}</h2>
                {r.body.map((b) => (
                  <p key={b} className="mt-2 text-foreground/85 leading-relaxed">
                    {b}
                  </p>
                ))}
                {r.note && <p className="mt-3 inline-block rounded-lg bg-[#f6c218]/35 px-3 py-1.5 text-sm font-semibold">Jamaican Ludi: {r.note}</p>}
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-16 rounded-2xl bg-foreground text-[#f6e9c9] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 sticker">
          <p className="font-display text-2xl">Rules learned. Now go lick some shot.</p>
          <Link href="/" className="sticker btn-press inline-flex items-center gap-2 rounded-xl bg-[#f6c218] text-[#1a1410] px-5 py-3 font-bold" data-testid="link-rules-play">
            Open a room <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </main>
    </div>
  );
}
