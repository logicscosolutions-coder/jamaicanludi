import { useCallback, useEffect, useRef, useState } from 'react';
import type { Room } from '@workspace/api-client-react';
import { findTauntPreset, TAUNT_COOLDOWN_MS, type TauntCategory } from '@workspace/ludi-engine';
import { readFeedbackPreferences } from '@/lib/moment-feedback';
import { installTauntAudioUnlock, playTauntVoice, readVoicePreference, stopTauntVoice, unlockTauntAudio, writeVoicePreference } from '@/lib/taunt-voice';

export interface BoardReaction {
  id: string;
  seat: number;
  actorName: string;
  badge: string;
  text: string;
  tone: 'kill' | 'heaven' | 'block' | 'taunt';
}

const REACTION_MS = 2800;
const SUGGESTION_MS = 8500;

function playTauntSting(tone: BoardReaction['tone']) {
  try {
    if (document.visibilityState === 'hidden') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const prefs = readFeedbackPreferences(window.localStorage);
    if (prefs.vibration && typeof navigator.vibrate === 'function') {
      const pattern = tone === 'kill' ? [35, 30, 45] : tone === 'heaven' ? [20, 35, 25, 35, 45] : [18, 28, 22];
      navigator.vibrate(pattern);
    }
    if (!prefs.sound) return;
    const AudioCtor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    if (ctx.state !== 'running') {
      void ctx.close().catch(() => {});
      return;
    }
    const notes = tone === 'kill'
      ? [260, 175, 115]
      : tone === 'heaven'
        ? [392, 523.25, 659.25, 783.99]
        : [493.88, 659.25, 587.33];
    const type: OscillatorType = tone === 'kill' ? 'triangle' : 'sine';
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.085;
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.05, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
        if (i === notes.length - 1) void ctx.close().catch(() => {});
      };
      osc.start(start);
      osc.stop(start + 0.15);
    });
  } catch {
    /* Optional sound/haptic sting; never disrupt play. */
  }
}

export function useTableTaunts(room: Room) {
  const [reaction, setReaction] = useState<BoardReaction | null>(null);
  const [suggested, setSuggested] = useState<TauntCategory | null>(null);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [voiceEnabled, setVoiceEnabled] = useState(() => readVoicePreference());
  const seenRef = useRef<{ code: string; ids: Set<string> } | null>(null);
  const reactionTimer = useRef<number | null>(null);
  const suggestTimer = useRef<number | null>(null);

  useEffect(() => {
    const cleanupUnlock = installTauntAudioUnlock();
    return () => {
      cleanupUnlock();
      if (reactionTimer.current !== null) window.clearTimeout(reactionTimer.current);
      if (suggestTimer.current !== null) window.clearTimeout(suggestTimer.current);
      stopTauntVoice();
    };
  }, []);

  const toggleVoice = useCallback(() => {
    setVoiceEnabled(prev => {
      const next = !prev;
      writeVoicePreference(next);
      if (next) unlockTauntAudio();
      else stopTauntVoice();
      return next;
    });
  }, []);

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
  }, [cooldownUntil]);

  useEffect(() => {
    if (room.mode === 'quick' || room.status === 'lobby') {
      seenRef.current = null;
      setReaction(null);
      setSuggested(null);
      return;
    }
    const allIds = new Set(room.events.map(e => e.id));
    if (!seenRef.current || seenRef.current.code !== room.code) {
      seenRef.current = { code: room.code, ids: allIds };
      return;
    }
    const incoming = room.events.filter(e => !seenRef.current!.ids.has(e.id));
    seenRef.current = { code: room.code, ids: allIds };
    if (incoming.length === 0) return;

    // Prioritize explicit taunt, then heaven, kill, block
    const latest = [...incoming].reverse();
    const chosen = latest.find(e => e.kind === 'taunt')
      ?? latest.find(e => e.kind === 'heaven')
      ?? latest.find(e => e.kind === 'kill')
      ?? latest.find(e => e.kind === 'block');

    if (chosen && chosen.actorId) {
      const seat = room.players.findIndex(p => p.id === chosen.actorId);
      const actor = seat >= 0 ? room.players[seat] : undefined;
      if (actor) {
        let badge = '🔥';
        let text = '';
        let tone: BoardReaction['tone'] = 'taunt';
        if (chosen.kind === 'taunt') {
          const preset = findTauntPreset(chosen.tauntId);
          badge = preset?.badge ?? '💬';
          text = preset?.label ?? chosen.text.replace(`${actor.name}: `, '');
          tone = 'taunt';
        } else if (chosen.kind === 'kill') {
          badge = '💥';
          text = actor.killTaunt?.trim() || 'Back to base!';
          tone = 'kill';
        } else if (chosen.kind === 'heaven') {
          badge = '👑';
          text = actor.heavenTaunt?.trim() || 'Gone a Heaven!';
          tone = 'heaven';
        } else if (chosen.kind === 'block') {
          badge = '🛡️';
          text = 'Road block!';
          tone = 'block';
        }
        if (text) {
          setReaction({ id: chosen.id, seat, actorName: actor.name, badge, text, tone });
          const clipId = chosen.kind === 'taunt' ? chosen.tauntId : chosen.kind === 'kill' ? 'back_to_base' : chosen.kind === 'heaven' ? 'gone_a_heaven' : chosen.kind === 'block' ? 'road_block' : undefined;
          const playedClip = playTauntVoice(clipId, voiceEnabled);
          if (chosen.kind === 'taunt' && !playedClip) playTauntSting('taunt');
          if (reactionTimer.current !== null) window.clearTimeout(reactionTimer.current);
          reactionTimer.current = window.setTimeout(() => setReaction(null), REACTION_MS);
        }
      }
    }

    // If *I* just scored a Kill, Heaven, or Block, pop open contextual one-tap taunts
    const myBigMoment = latest.find(
      e => e.actorId === room.meId && (e.kind === 'kill' || e.kind === 'heaven' || e.kind === 'block'),
    );
    if (myBigMoment && (myBigMoment.kind === 'kill' || myBigMoment.kind === 'heaven' || myBigMoment.kind === 'block')) {
      setSuggested(myBigMoment.kind);
      if (suggestTimer.current !== null) window.clearTimeout(suggestTimer.current);
      suggestTimer.current = window.setTimeout(() => setSuggested(null), SUGGESTION_MS);
    }
  }, [room, voiceEnabled]);

  const markSent = useCallback(() => {
    const until = Date.now() + TAUNT_COOLDOWN_MS;
    setCooldownUntil(until);
    setNow(Date.now());
    setSuggested(null);
  }, []);

  const coolingDown = cooldownUntil > now;
  const cooldownSec = coolingDown ? Math.ceil((cooldownUntil - now) / 1000) : 0;

  return { reaction, suggested, coolingDown, cooldownSec, voiceEnabled, toggleVoice, markSent, dismissSuggestion: () => setSuggested(null) };
}
