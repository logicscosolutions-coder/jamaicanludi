import { useCallback, useEffect, useRef, useState } from 'react';
import { notifyAway } from '@/lib/table-notify';
import { readFeedbackPreferences } from '@/lib/moment-feedback';

export interface LobbyArrivalBanner {
  id: string;
  names: string[];
  headline: string;
}

export interface LobbyArrivals {
  banner: LobbyArrivalBanner | null;
  recentIds: ReadonlySet<string>;
  tabAlert: string | null;
  dismiss: () => void;
}

const DISPLAY_MS = 6500;

export interface WaitingTable {
  code: string;
  mode?: string;
  status: string;
  meId?: string | null;
  capacity?: number;
  players: ReadonlyArray<{ id: string; name: string; isCpu?: boolean }>;
}

function formatJoinedHeadline(names: string[]): string {
  if (names.length === 1) return `${names[0]} joined the table`;
  if (names.length === 2) return `${names[0]} and ${names[1]} joined the table`;
  return `${names[0]} and ${names.length - 1} others joined the table`;
}

function playJoinCue(sound: boolean) {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const prefs = readFeedbackPreferences(window.localStorage);
    if (prefs.vibration && typeof navigator.vibrate === 'function') {
      navigator.vibrate([18, 30, 22]);
    }
    if (!prefs.sound || !sound) return;
    const AudioCtor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    if (ctx.state !== 'running') {
      void ctx.close().catch(() => {});
      return;
    }
    const freqs = [440, 587.33];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + idx * 0.09;
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.04, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
        if (idx === freqs.length - 1) void ctx.close().catch(() => {});
      };
      osc.start(start);
      osc.stop(start + 0.15);
    });
  } catch {
    /* Optional sensory cue; never disrupt lobby updates. */
  }
}

export function useLobbyArrivals(room: WaitingTable | undefined, sound = true): LobbyArrivals {
  const [banner, setBanner] = useState<LobbyArrivalBanner | null>(null);
  const [recentIds, setRecentIds] = useState<Set<string>>(() => new Set());
  const [tabAlert, setTabAlert] = useState<string | null>(null);
  const seenRef = useRef<{ code: string; ids: Set<string> } | null>(null);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const dismiss = useCallback(() => {
    clearTimer();
    setBanner(null);
    setTabAlert(null);
  }, [clearTimer]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') setTabAlert(null);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimer();
    };
  }, [clearTimer]);

  useEffect(() => {
    // The game started while this player was looking elsewhere.
    if (room && room.status === 'playing' && seenRef.current?.code === room.code) notifyAway('The game has started.', room.code);
    if (!room || room.mode === 'quick' || room.status !== 'lobby') {
      seenRef.current = null;
      clearTimer();
      setBanner(null);
      setRecentIds(new Set());
      setTabAlert(null);
      return;
    }

    const currentIds = new Set(room.players.map((p) => p.id));
    if (!seenRef.current || seenRef.current.code !== room.code) {
      // Seed from the first loaded lobby snapshot so existing players never trigger join alerts.
      seenRef.current = { code: room.code, ids: currentIds };
      return;
    }

    const prevIds = seenRef.current.ids;
    const newcomers = room.players.filter(
      (p) => !prevIds.has(p.id) && p.id !== room.meId && !p.isCpu,
    );
    seenRef.current = { code: room.code, ids: currentIds };

    if (newcomers.length === 0) return;

    const names = newcomers.map((p) => p.name);
    const full = room.players.length >= (room.capacity ?? 2);
    const headline = formatJoinedHeadline(names);
    notifyAway(full ? `${headline}. The table is full and ready.` : `${headline}.`, room.code);
    const id = newcomers.map((p) => p.id).join(',') + ':' + Date.now();
    setBanner({ id, names, headline });
    setRecentIds((prev) => {
      const next = new Set(prev);
      for (const p of newcomers) next.add(p.id);
      return next;
    });
    if (document.visibilityState === 'hidden') {
      setTabAlert(names.length === 1 ? `${names[0]} joined!` : `${names.length} players joined!`);
    }
    playJoinCue(sound);

    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setBanner(null);
      setRecentIds(new Set());
      timerRef.current = null;
    }, DISPLAY_MS);
  }, [room, sound, clearTimer]);

  return { banner, recentIds, tabAlert, dismiss };
}
