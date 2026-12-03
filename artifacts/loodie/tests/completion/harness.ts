import { applyAction, createGame, join, type Game } from '@workspace/ludi-engine';
import { claimPracticeResult, reportPracticeCommit } from '../../src/lib/analytics';

type Attempt = { name: string; data?: Record<string, string | number | boolean> };
export type Transition = { before: Game; after: Game };
let attempts: Attempt[] = [];

function finish(before: Game, seat: number): Transition {
  before = structuredClone(before);
  before.turnIndex = seat;
  const heaven = before.trackLength + 5;
  before.players[seat].pieces = [heaven - 1, heaven, heaven, heaven];
  before.dice = [1, 2];
  before.remainingDice = [0];
  return {
    before,
    after: applyAction(structuredClone(before), `seat-${seat}`, { type: 'move', piece: 0, dice: [0] }),
  };
}

export const harness = {
  makeRound(count = 3) {
    const game = createGame('PRACTICE', 'Private learner', count, 'seat-0', 'Private corner');
    for (let i = 1; i < count; i++) join(game, `Private player ${i}`, `seat-${i}`);
    game.players[1].isCpu = true;
    applyAction(game, 'seat-0', { type: 'start' });
    const first = finish(game, 0);
    return { first, final: count === 2 ? first : finish(first.after, 1) };
  },
  async report({ before, after }: Transition) {
    // Deliberately use the defaults: real IndexedDB claim + real reporting.
    await reportPracticeCommit(before, after);
  },
  claim: claimPracticeResult,
  installTracker(mode: 'ok' | 'throw' | 'reject' | 'missing' = 'ok') {
    attempts = [];
    if (mode === 'missing') { delete window.umami; return; }
    window.umami = {
      track(name, data) {
        attempts.push({ name, data });
        if (mode === 'throw') throw new Error('Fixture tracker unavailable');
        if (mode === 'reject') return Promise.reject(new Error('Fixture request rejected'));
        return undefined;
      },
    };
  },
  attempts: () => attempts,
  keys(): Promise<IDBValidKey[]> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('ludi-result-claims', 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction('claims', 'readonly');
        const keys = tx.objectStore('claims').getAllKeys();
        tx.oncomplete = () => { db.close(); resolve(keys.result); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      };
    });
  },
};

declare global {
  interface Window {
    completionHarness: typeof harness;
    completionRaceReady(): Promise<void>;
  }
}
window.completionHarness = harness;
// Even a network observation cannot accidentally send real third-party metrics.
harness.installTracker();
