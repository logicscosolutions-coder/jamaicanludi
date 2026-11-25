import type { CSSProperties } from 'react';
import { CUBE_FACES, faceUpRotation } from '@/lib/dice-3d';
import './board-dice-3d.css';

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[26, 26], [50, 50], [74, 74]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
  6: [[28, 25], [72, 25], [28, 50], [72, 50], [28, 75], [72, 75]],
};

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
}

function Cube({ value, index, rollKey }: { value: number; index: number; rollKey: string }) {
  const v = value;
  const { rx, ry } = faceUpRotation(v);
  const r = hash(`${rollKey}:${index}`);
  const side = index === 0 ? -1 : 1;
  const rz = Math.round((r - .5) * 50 + side * 8);
  const vars = {
    '--rx': `${rx}deg`, '--ry': `${ry}deg`, '--rz': `${rz}deg`, '--rz2': `${rz}deg`,
    // whole extra turns keep the final orientation exact
    '--tx': `${(index ? -2 : 2) * 360}deg`, '--ty': `${(index ? 1 : -1) * 360}deg`, '--tz': `${side * 180 + Math.round(r * 90)}deg`,
    '--sx': `${side * (34 + r * 8)}cqw`, '--sy': `${index ? -30 : 34}cqh`,
    '--ex': `${side * 7.2}cqw`, '--ey': `${(r - .5) * 5}cqh`,
    '--delay': `${index * 0.07}s`,
  } as CSSProperties;
  const faces: [keyof typeof CUBE_FACES, number][] = Object.entries(CUBE_FACES) as [keyof typeof CUBE_FACES, number][];
  return (
    <div className="bd3-object" style={vars} data-testid={`die3d-${index}`} data-value={v}>
      <span className="bd3-shadow" />
      <span className="bd3-contact" />
      <div className="bd3-die">
        <div className="bd3-lift">
          <div className="bd3-view">
          <div className="bd3-cube">
            {faces.map(([, n]) => (
              <div key={n} className={`bd3-face bd3-f${n}`} data-v={n}>
                {PIPS[n].map(([x, y], i) => <span key={i} className="bd3-pip" style={{ left: `${x}%`, top: `${y}%` }} />)}
              </div>
            ))}
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BoardDice3D({ dice, rollKey, sample = false }: { dice: [number, number]; rollKey: string; sample?: boolean }) {
  const text = sample
    ? `Sample throw, not game dice: ${dice[0]} and ${dice[1]}`
    : `Rolled ${dice[0]} and ${dice[1]}`;
  return (
    <div className="bd3-overlay" aria-hidden={false} data-testid="overlay-board-dice">
      <div className="bd3-stage" key={rollKey} aria-hidden="true">
        <Cube value={dice[0]} index={0} rollKey={rollKey} />
        <Cube value={dice[1]} index={1} rollKey={rollKey} />
      </div>
      {sample && <span className="bd3-label" aria-hidden="true">Sample throw · not game dice</span>}
      <span className="bd3-sr" role="status" aria-live="polite" data-testid="text-board-dice-result">{text}</span>
    </div>
  );
}
