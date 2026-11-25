import { LudiBoard } from './_Board';
import './_group.css';

const previewPlayers = [
  { id: 'red', name: 'You', color: 'red', pieces: [4, -1, -1, -1] },
  { id: 'green', name: 'Shanice', color: 'green', pieces: [8, -1, -1, -1] },
  { id: 'yellow', name: 'Andre', color: 'yellow', pieces: [11, -1, -1, -1] },
  { id: 'blue', name: 'Keisha', color: 'blue', pieces: [17, -1, -1, -1] },
];

export function Current() {
  return (
    <div className="jl-current min-h-screen p-8">
      <p className="text-xs uppercase tracking-widest opacity-60 mb-2">Original app graphics</p>
      <h1 className="font-display text-3xl mb-8">Loodie</h1>
      <LudiBoard players={previewPlayers} currentSeat={0} className="w-full" />
      <p className="mt-7 text-sm opacity-60">The existing board component, extracted without changing its artwork.</p>
    </div>
  );
}
