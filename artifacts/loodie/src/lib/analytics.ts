import type { CompletionEvent, Game } from '@workspace/ludi-engine';
import { committedCompletions } from '@workspace/ludi-engine';

type AnalyticsData = Record<string, string | number | boolean>;
declare global {
  interface Window {
    umami?: { track(name: string, data?: AnalyticsData): void | Promise<unknown> };
  }
}

export function trackEvent(name: string, data?: AnalyticsData): void {
  if (typeof window === 'undefined') return;
  try {
    // Both sync exceptions and rejected tracker requests are isolated.
    void Promise.resolve(window.umami?.track(name, data)).catch(() => {});
  } catch { /* Analytics must never break gameplay or saving. */ }
}

export function reportCompletions(events: readonly CompletionEvent[] = []): void {
  for (const event of events) {
    // Explicit primitive allowlist: no room/player IDs, names, URLs or state.
    trackEvent(event.name, {
      player_count: event.player_count, mode: event.mode,
      has_cpu: event.has_cpu, outcome: event.outcome,
    });
  }
}

// IndexedDB add() is a durable atomic claim shared by same-origin tabs. Fail
// closed if storage is blocked: missing a metric is safer than double counting.
// Player ID is ONLY a local dedup key, never an analytics property.
export function claimPracticeResult(key: string): Promise<boolean> {
  return new Promise(resolve => {
    try {
      const request = window.indexedDB.open('ludi-result-claims', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('claims');
      request.onerror = () => resolve(false);
      request.onblocked = () => resolve(false);
      request.onsuccess = () => {
        const db = request.result;
        try {
          const tx = db.transaction('claims', 'readwrite');
          tx.objectStore('claims').add(true, key);
          tx.oncomplete = () => { db.close(); resolve(true); };
          tx.onabort = tx.onerror = () => { db.close(); resolve(false); };
        } catch { db.close(); resolve(false); }
      };
    } catch { resolve(false); }
  });
}

export async function reportPracticeCommit(
  before: Game, after: Game,
  claim = claimPracticeResult,
  report = reportCompletions,
): Promise<void> {
  try {
    for (const event of committedCompletions(before, after, 'practice')) {
      // Synthetic practice players get fresh IDs on reset and retain them in
      // saves; this distinguishes new games without storing online identity.
      if (await claim(`${after.players[0]!.id}:${event.name}`)) report([event]);
    }
  } catch { /* Optional instrumentation is independent of the save. */ }
}
