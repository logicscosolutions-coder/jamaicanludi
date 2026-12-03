import type { MomentKind } from './game-moments';

export interface FeedbackPreferences {
  sound: boolean;
  vibration: boolean;
}

export const FEEDBACK_STORAGE_KEY = 'ludi-moment-feedback-v1';
export const DEFAULT_FEEDBACK: FeedbackPreferences = { sound: false, vibration: false };

export function readFeedbackPreferences(storage?: Pick<Storage, 'getItem'>): FeedbackPreferences {
  try {
    const value = JSON.parse(storage?.getItem(FEEDBACK_STORAGE_KEY) ?? 'null');
    return { sound: value?.sound === true, vibration: value?.vibration === true };
  } catch {
    return { ...DEFAULT_FEEDBACK };
  }
}

interface FeedbackEnvironment {
  createAudio: () => AudioContext | null;
  vibrate: (pattern: number | number[]) => void;
  reducedMotion: () => boolean;
  hidden: () => boolean;
}

const NOTES: Record<MomentKind, number[]> = {
  kill: [220, 165], block: [196, 196], heaven: [392, 523, 659], win: [392, 494, 587, 784],
};
const PULSES: Record<MomentKind, number[]> = {
  kill: [35], block: [20, 35, 20], heaven: [20, 40, 35], win: [25, 45, 25, 45, 55],
};

/** Presentation only: no game engine, network, completion or result writes. */
export function createMomentFeedback(environment: FeedbackEnvironment) {
  let audio: AudioContext | null = null;
  let nodes: OscillatorNode[] = [];
  let vibrating = false;
  const stop = () => {
    for (const node of nodes) {
      try { node.stop(); } catch { /* Already ended. */ }
    }
    nodes = [];
    if (vibrating) {
      try { environment.vibrate(0); } catch { /* Unsupported or denied. */ }
      vibrating = false;
    }
  };
  return {
    // Call synchronously from a trusted player gesture only. Never retry or
    // queue a sound when autoplay is denied or the context is suspended.
    unlock() {
      try {
        audio ??= environment.createAudio();
        if (audio?.state === 'suspended') void audio.resume().catch(() => {});
      } catch { /* Sound is optional on unsupported/restricted browsers. */ }
    },
    play(kind: MomentKind, preferences: FeedbackPreferences, muted: boolean) {
      stop();
      if (muted || environment.hidden() || environment.reducedMotion()) return;
      if (preferences.vibration) {
        try { environment.vibrate(PULSES[kind]); vibrating = true; } catch { /* Unsupported or denied. */ }
      }
      if (!preferences.sound || audio?.state !== 'running') return;
      try {
        const context = audio;
        NOTES[kind].forEach((frequency, index) => {
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          const start = context.currentTime + index * 0.1;
          oscillator.type = 'sine';
          oscillator.frequency.value = frequency;
          gain.gain.setValueAtTime(0, start);
          gain.gain.linearRampToValueAtTime(0.045, start + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.001, start + 0.12);
          oscillator.connect(gain);
          gain.connect(context.destination);
          nodes.push(oscillator);
          oscillator.onended = () => {
            oscillator.disconnect(); gain.disconnect();
            nodes = nodes.filter(node => node !== oscillator);
          };
          oscillator.start(start);
          oscillator.stop(start + 0.13);
        });
      } catch { stop(); }
    },
    stop,
    dispose() {
      stop();
      if (audio) void audio.close().catch(() => {});
      audio = null;
    },
  };
}
