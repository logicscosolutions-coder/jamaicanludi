import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createMomentFeedback, FEEDBACK_STORAGE_KEY, readFeedbackPreferences,
  type FeedbackPreferences,
} from '@/lib/moment-feedback';
import type { GameMoment, MomentKind } from '@/lib/game-moments';

export function useMomentFeedback(moment: GameMoment | null) {
  const [preferences, setPreferences] = useState(() => {
    try { return readFeedbackPreferences(window.localStorage); }
    catch { return readFeedbackPreferences(); }
  });
  const [muted, setMuted] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const vibrationAvailable = typeof navigator.vibrate === 'function';
  const feedback = useRef<ReturnType<typeof createMomentFeedback> | null>(null);
  const consumed = useRef<string | null>(null);

  const controller = useCallback(() => feedback.current ??= createMomentFeedback({
    createAudio: () => {
      const Audio = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      return Audio ? new Audio() : null;
    },
    vibrate: pattern => { navigator.vibrate?.(pattern); },
    reducedMotion: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    hidden: () => document.visibilityState === 'hidden',
  }), []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const changed = () => { setReducedMotion(media.matches); feedback.current?.stop(); };
    const hidden = () => { if (document.hidden) feedback.current?.stop(); };
    const unlock = () => {
      if (preferences.sound && !muted && !media.matches) controller().unlock();
    };
    media.addEventListener('change', changed);
    document.addEventListener('visibilitychange', hidden);
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    return () => {
      media.removeEventListener('change', changed);
      document.removeEventListener('visibilitychange', hidden);
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
  }, [preferences.sound, muted, controller]);
  useEffect(() => () => { feedback.current?.dispose(); feedback.current = null; }, []);

  // Consume even when disabled: turning an option on must not replay a banner.
  // Previews are played only by their explicit button, never from a URL/mount.
  useEffect(() => {
    if (!moment) { feedback.current?.stop(); return; }
    if (consumed.current === moment.id) return;
    consumed.current = moment.id;
    if (!moment.preview) controller().play(moment.kind, preferences, muted);
  }, [moment, preferences, muted, controller]);

  const changePreference = (key: keyof FeedbackPreferences, enabled: boolean) => {
    feedback.current?.stop();
    const next = { ...preferences, [key]: enabled };
    setPreferences(next);
    try { window.localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(next)); }
    catch { /* Keep this session's explicit choice if storage is unavailable. */ }
    if (key === 'sound' && enabled && !muted && !reducedMotion) controller().unlock();
  };
  const changeMute = (value: boolean) => {
    feedback.current?.stop();
    setMuted(value);
    if (!value && preferences.sound && !reducedMotion) controller().unlock();
  };
  const previewFeedback = (kind: MomentKind) => {
    if (preferences.sound && !muted && !reducedMotion) controller().unlock();
    controller().play(kind, preferences, muted);
  };
  return { preferences, changePreference, muted, changeMute, reducedMotion, vibrationAvailable, previewFeedback };
}
