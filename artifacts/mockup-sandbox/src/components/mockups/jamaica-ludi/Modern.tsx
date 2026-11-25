import { useMemo, useState, type FormEvent } from 'react';
import { ArrowUpRight, CircleDot, Users } from 'lucide-react';
import type { BoardPlayer } from './_Board';
import { ModernBoard } from './_ModernBoard';
import './_group.css';
import './_modern.css';

const seatColors = ['red', 'green', 'yellow', 'blue', 'orange', 'purple', 'pink', 'teal', 'lime', 'cyan'];
const demoNames = ['You', 'Shanice', 'Andre', 'Keisha', 'Devon', 'Talia', 'Marcus', 'Nia', 'Jamal', 'Asha'];

export function Modern() {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [seats, setSeats] = useState(4);
  const [inviteCode, setInviteCode] = useState('');
  const [notice, setNotice] = useState('');
  const [boardSize, setBoardSize] = useState(4);
  const players = useMemo<BoardPlayer[]>(() => Array.from({ length: boardSize }, (_, index) => ({
    id: `seat-${index}`,
    name: demoNames[index],
    color: seatColors[index],
    pieces: [index === 0 ? 4 : 8 + index, -1, -1, -1],
  })), [boardSize]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(mode === 'create'
      ? 'Room setup is ready to preview. Multiplayer room creation happens in the live app.'
      : 'Invite details saved for this preview. Joining a live room happens in the live app.');
  };

  return <div className="jl-modern">
    <div className="jm-shell">
      <header className="jm-nav">
        <div className="jm-brand">
          <span className="jm-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none"><path d="M4 12h16M12 4v16" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /><circle cx="12" cy="12" r="7.6" stroke="currentColor" strokeWidth="1.5" /><circle cx="12" cy="12" r="2.1" fill="#e9bb58" /></svg>
          </span>
          <span>Jamaica Ludi</span>
        </div>
        <span className="jm-nav-note">A table for your people</span>
      </header>

      <main className="jm-main">
        <section className="jm-stage" aria-label="Game board preview">
          <div className="jm-stage-head">
            <span className="jm-pill">The family table</span>
            <span className="jm-count">{boardSize}-PLAYER BOARD PREVIEW</span>
          </div>
          <div className="jm-board-wrap">
            <ModernBoard players={players} currentSeat={0} className="jm-board-art" />
          </div>
          <div className="jm-stage-foot">
            <span><strong>One board.</strong> Plenty stories.</span>
            <span>Kingston · Jamaica</span>
          </div>
        </section>

        <section className="jm-panel">
          <p className="jm-eyebrow">Roll in together</p>
          <h1 className="jm-title">Good times.<span>Good company.</span></h1>
          <p className="jm-deck">Pull up a seat for a round of Ludi. Make a private room, share the code, and let the family talk get lively.</p>
          <div className="jm-mode-switch" role="group" aria-label="Choose room action">
            <button type="button" aria-pressed={mode === 'create'} onClick={() => { setMode('create'); setNotice(''); }}>Create a room</button>
            <button type="button" aria-pressed={mode === 'join'} onClick={() => { setMode('join'); setNotice(''); }}>Join a room</button>
          </div>
          <form className="jm-form" onSubmit={submit}>
            <label className="jm-field">
              <span className="jm-label">Your name</span>
              <input className="jm-control" value={name} onChange={(event) => setName(event.target.value)} placeholder="What should we call you?" maxLength={24} required />
            </label>
            {mode === 'create' ? <div className="jm-form-row">
              <label className="jm-field">
                <span className="jm-label">Seats <span>{seats} players</span></span>
                <select className="jm-control" value={seats} onChange={(event) => setSeats(Number(event.target.value))}>
                  {Array.from({ length: 9 }, (_, index) => index + 2).map((count) => <option key={count} value={count}>{count} players</option>)}
                </select>
              </label>
              <div className="jm-field">
                <span className="jm-label">Room type</span>
                <div className="jm-control" style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#37604c', fontWeight: 700 }}><Users size={16} aria-hidden="true" /> Private room</div>
              </div>
            </div> : <label className="jm-field">
              <span className="jm-label">Invite code</span>
              <input className="jm-control" value={inviteCode} onChange={(event) => setInviteCode(event.target.value.toUpperCase())} placeholder="Enter room code" maxLength={12} required />
            </label>}
            <button className="jm-submit" type="submit">{mode === 'create' ? 'Set up a room' : 'Get in the game'} <ArrowUpRight size={17} style={{ verticalAlign: 'middle', marginLeft: 5 }} aria-hidden="true" /></button>
            <p className="jm-form-hint">Private by default. Share your invite link only with your crew.</p>
            {notice && <div className="jm-notice" role="status">{notice}</div>}
          </form>
          <label className="jm-board-mode">
            <CircleDot size={14} aria-hidden="true" />
            Board preview
            <select aria-label="Preview board topology" value={boardSize} onChange={(event) => setBoardSize(Number(event.target.value))}>
              <option value={4}>Classic cross · 4 seats</option>
              <option value={6}>Expanded ring · 6 seats</option>
              <option value={10}>Expanded ring · 10 seats</option>
            </select>
          </label>
        </section>
      </main>
      <footer className="jm-footer"><span><strong>Jamaica Ludi</strong> · Pass the good times around.</span><span>2–10 players · Private rooms</span></footer>
    </div>
  </div>;
}

export default Modern;
