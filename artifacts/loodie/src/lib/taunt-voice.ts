const VOICE_PREF_KEY = 'ludi-voice-reactions-v1';

// Recorded Jamaican voice clips in artifacts/loodie/public/audio/taunts/
export const RECORDED_TAUNT_CLIPS: Readonly<Record<string, string>> = {
  backside: 'backside.mp3',
  cock_a_faat: 'cock_a_faat.mp3',
  bwoy_yuh_dead: 'bwoy_yuh_dead.mp3',
  tek_dat: 'tek_dat.mp3',
  back_to_base: 'back_to_base.mp3',
  lick_shot: 'lick_shot.mp3',
  go_siddung: 'go_siddung.mp3',
  yuh_done: 'yuh_done.mp3',
  too_slow: 'too_slow.mp3',
  gone_a_heaven: 'gone_a_heaven.mp3',
  mi_gone: 'mi_gone.mp3',
  a_dat_mi_a_talk: 'a_dat_mi_a_talk.mp3',
  a_suh_game_fi_play: 'a_suh_game_fi_play.mp3',
  wicked: 'wicked.mp3',
  touch_down: 'touch_down.mp3',
  catch_me: 'catch_me.mp3',
  road_block: 'road_block.mp3',
  nuh_ramp: 'nuh_ramp.mp3',
  no_passing: 'no_passing.mp3',
  easy_nuh: 'easy_nuh.mp3',
  big_up: 'big_up.mp3',
  lawd_have_mercy: 'lawd_have_mercy.mp3',
  yuh_see_mi: 'yuh_see_mi.mp3',
  roll_six: 'roll_six.mp3',
  watch_out: 'watch_out.mp3',
};

let sharedCtx: AudioContext | null = null;
let activeSource: AudioBufferSourceNode | null = null;
let activeAudio: HTMLAudioElement | null = null;
let playing = false;
const queue: string[] = [];
const bufferCache = new Map<string, Promise<AudioBuffer | null>>();
let unlockInstalled = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedCtx && sharedCtx.state !== 'closed') return sharedCtx;
  const Ctor = window.AudioContext ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockTauntAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const silent = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = silent;
    src.connect(ctx.destination);
    src.start(0);
  } catch {
    /* ignore unlock failure */
  }
}

export function installTauntAudioUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (unlockInstalled) return () => {};
  unlockInstalled = true;
  const onGesture = () => {
    unlockTauntAudio();
  };
  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('touchstart', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });
  return () => {
    unlockInstalled = false;
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('touchstart', onGesture);
    window.removeEventListener('keydown', onGesture);
  };
}

export function readVoicePreference(): boolean {
  try {
    const raw = window.localStorage.getItem(VOICE_PREF_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function writeVoicePreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(VOICE_PREF_KEY, enabled ? '1' : '0');
  } catch {
    /* Optional local preference; never block play. */
  }
}

export function stopTauntVoice(): void {
  queue.length = 0;
  playing = false;
  if (activeSource) {
    try {
      activeSource.onended = null;
      activeSource.stop();
      activeSource.disconnect();
    } catch {
      /* ignore */
    }
    activeSource = null;
  }
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      /* ignore */
    }
    activeAudio = null;
  }
}

function loadBuffer(url: string, ctx: AudioContext): Promise<AudioBuffer | null> {
  const cached = bufferCache.get(url);
  if (cached) return cached;
  const pending = fetch(url)
    .then(res => (res.ok ? res.arrayBuffer() : null))
    .then(buf => (buf ? ctx.decodeAudioData(buf.slice(0)) : null))
    .catch(() => null);
  bufferCache.set(url, pending);
  return pending;
}

function playFallbackElement(url: string, onDone: () => void): void {
  try {
    const audio = new Audio(url);
    audio.volume = 0.9;
    activeAudio = audio;
    const finish = () => {
      if (activeAudio === audio) activeAudio = null;
      onDone();
    };
    audio.onended = finish;
    audio.onerror = finish;
    void audio.play().catch(finish);
  } catch {
    onDone();
  }
}

function drainQueue(): void {
  if (playing || queue.length === 0) return;
  const filename = queue.shift();
  if (!filename) return;
  playing = true;

  const base = import.meta.env.BASE_URL || '/';
  const url = `${base}audio/taunts/${filename}`;
  const finish = () => {
    playing = false;
    drainQueue();
  };

  const ctx = getAudioContext();
  if (!ctx) {
    playFallbackElement(url, finish);
    return;
  }

  void (async () => {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      const buffer = await loadBuffer(url, ctx);
      if (!buffer || ctx.state !== 'running') {
        playFallbackElement(url, finish);
        return;
      }
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 0.95;
      source.buffer = buffer;
      source.connect(gain);
      gain.connect(ctx.destination);
      activeSource = source;
      source.onended = () => {
        if (activeSource === source) activeSource = null;
        try {
          source.disconnect();
          gain.disconnect();
        } catch {
          /* ignore */
        }
        finish();
      };
      source.start(0);
    } catch {
      playFallbackElement(url, finish);
    }
  })();
}

export function playTauntVoice(tauntId: string | undefined, enabled: boolean): boolean {
  if (!enabled || !tauntId) return false;
  const filename = RECORDED_TAUNT_CLIPS[tauntId];
  if (!filename) return false;
  try {
    if (document.visibilityState === 'hidden') return false;
    // Queue up to 2 clips so consecutive reactions finish cleanly without cutting off mid-word
    if (queue.length >= 2) queue.shift();
    queue.push(filename);
    drainQueue();
    return true;
  } catch {
    return false;
  }
}
