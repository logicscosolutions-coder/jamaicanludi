import { useEffect, useRef, useState } from 'react';
import { readTurnAlert, TURN_ALERT_STORAGE_KEY } from '@/lib/turn-alert';

/** Ping and vibrate each time the table starts waiting on this player. */
export function useTurnAlert(waitingOnMe: boolean, muted: boolean) {
  const [enabled, setEnabled] = useState(() => {
    try { return readTurnAlert(window.localStorage); }
    catch { return true; }
  });
  const audio = useRef<AudioContext | null>(null);
  const wasWaiting = useRef(waitingOnMe);

  // Browsers only allow sound after the player has tapped or typed.
  useEffect(() => {
    if (!enabled || muted) return;
    const unlock = () => {
      try {
        const Audio = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Audio) return;
        audio.current ??= new Audio();
        if (audio.current.state !== 'running') void audio.current.resume().catch(() => {});
      } catch { /* Sound is optional. */ }
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
  }, [enabled, muted]);
  useEffect(() => () => { void audio.current?.close().catch(() => {}); audio.current = null; }, []);

  useEffect(() => {
    const started = waitingOnMe && !wasWaiting.current;
    wasWaiting.current = waitingOnMe;
    if (!started || !enabled || muted) return;
    try { navigator.vibrate?.([120, 60, 120]); } catch { /* Unsupported. */ }
    try {
      const context = audio.current;
      if (context?.state !== 'running') return;
      [659, 988].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        const start = context.currentTime + index * 0.14;
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0, start);
        gain.gain.linearRampToValueAtTime(0.12, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.3);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
        oscillator.start(start);
        oscillator.stop(start + 0.31);
      });
    } catch { /* Sound is optional. */ }
  }, [waitingOnMe, enabled, muted]);

  const change = (next: boolean) => {
    setEnabled(next);
    try { window.localStorage.setItem(TURN_ALERT_STORAGE_KEY, next ? 'on' : 'off'); }
    catch { /* Keep the choice for this visit. */ }
  };
  return { enabled, change };
}
