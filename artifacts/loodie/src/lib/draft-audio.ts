export type DraftSoundKind = 'move' | 'capture' | 'huff' | 'king' | 'win';

const SOUND_KEY = 'loodie:draft:sound';

export function readDraftSoundEnabled(): boolean {
  try {
    const raw = window.localStorage.getItem(SOUND_KEY);
    return raw === null ? true : raw !== '0';
  } catch {
    return true;
  }
}

export function writeDraftSoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_KEY, enabled ? '1' : '0');
  } catch { /* ignore storage restrictions */ }
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function playTone(
  ctx: AudioContext,
  startAt: number,
  duration: number,
  type: OscillatorType,
  fromHz: number,
  toHz: number,
  peakGain: number,
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(fromHz, startAt);
  if (toHz !== fromHz) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), startAt + duration);
  }
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + Math.min(0.012, duration * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
}

/** Synthesizes a crisp wooden-table knock burst using filtered noise. */
function playWoodKnock(ctx: AudioContext, startAt: number, intensity: number, centerHz = 720) {
  const length = Math.floor(ctx.sampleRate * 0.045);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const decay = Math.exp(-i / (length * 0.24));
    data[i] = (Math.random() * 2 - 1) * decay;
  }
  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(centerHz, startAt);
  filter.Q.setValueAtTime(2.6, startAt);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(intensity, startAt);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + 0.045);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start(startAt);
}

function triggerHaptic(kind: DraftSoundKind) {
  if (prefersReducedMotion()) return;
  try {
    if (typeof navigator.vibrate !== 'function') return;
    switch (kind) {
      case 'move':
        navigator.vibrate(10);
        break;
      case 'capture':
        navigator.vibrate([22, 24, 34]);
        break;
      case 'huff':
        navigator.vibrate([30, 28, 30]);
        break;
      case 'king':
        navigator.vibrate([20, 30, 28, 30, 46]);
        break;
      case 'win':
        navigator.vibrate([24, 30, 24, 30, 60]);
        break;
    }
  } catch { /* haptics optional */ }
}

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function playDraftFeedback(kind: DraftSoundKind, enabled = readDraftSoundEnabled()): void {
  triggerHaptic(kind);
  if (!enabled || prefersReducedMotion()) return;

  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === 'king') {
      playWoodKnock(ctx, now, 0.24, 860);
      playTone(ctx, now + 0.02, 0.16, 'triangle', 523.25, 523.25, 0.14);
      playTone(ctx, now + 0.11, 0.18, 'triangle', 659.25, 659.25, 0.14);
      playTone(ctx, now + 0.2, 0.38, 'triangle', 783.99, 1046.5, 0.16);
      playTone(ctx, now + 0.2, 0.36, 'sine', 523.25, 523.25, 0.08);
    } else if (kind === 'win') {
      playWoodKnock(ctx, now, 0.26, 760);
      playTone(ctx, now + 0.02, 0.14, 'triangle', 523.25, 523.25, 0.14);
      playTone(ctx, now + 0.12, 0.14, 'triangle', 659.25, 659.25, 0.14);
      playTone(ctx, now + 0.22, 0.16, 'triangle', 783.99, 783.99, 0.15);
      playTone(ctx, now + 0.32, 0.46, 'triangle', 1046.5, 1046.5, 0.17);
      playTone(ctx, now + 0.32, 0.44, 'sine', 523.25, 523.25, 0.09);
    } else if (kind === 'huff') {
      // Snatching a missed-capture piece off the wood board
      playWoodKnock(ctx, now, 0.36, 980);
      playTone(ctx, now, 0.12, 'sine', 210, 68, 0.24);
      playWoodKnock(ctx, now + 0.1, 0.3, 640);
      playTone(ctx, now + 0.1, 0.14, 'triangle', 430, 145, 0.15);
    } else if (kind === 'capture') {
      // Heavy Jamaican board slam capture
      playWoodKnock(ctx, now, 0.42, 620);
      playTone(ctx, now, 0.15, 'sine', 240, 74, 0.25);
      playTone(ctx, now + 0.02, 0.09, 'triangle', 520, 260, 0.12);
    } else {
      // Crisp wooden disc placement
      playWoodKnock(ctx, now, 0.22, 820);
      playTone(ctx, now, 0.075, 'triangle', 225, 125, 0.1);
    }
    window.setTimeout(() => { void ctx.close().catch(() => {}); }, 950);
  } catch { /* audio optional */ }
}
