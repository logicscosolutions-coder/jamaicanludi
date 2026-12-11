const VOICE_PREF_KEY = 'ludi-voice-reactions-v1';

// Drop recorded Jamaican voice clips into artifacts/loodie/public/audio/taunts/
// and map each taunt id to its filename here (e.g. backside: 'backside.mp3').
export const RECORDED_TAUNT_CLIPS: Readonly<Record<string, string>> = {};

let activeAudio: HTMLAudioElement | null = null;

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
  if (!activeAudio) return;
  try {
    activeAudio.pause();
    activeAudio.currentTime = 0;
  } catch {
    /* ignore */
  }
  activeAudio = null;
}

export function playTauntVoice(tauntId: string | undefined, enabled: boolean): boolean {
  if (!enabled || !tauntId) return false;
  const filename = RECORDED_TAUNT_CLIPS[tauntId];
  if (!filename) return false;
  try {
    if (document.visibilityState === 'hidden') return false;
    stopTauntVoice();
    const base = import.meta.env.BASE_URL || '/';
    const audio = new Audio(`${base}audio/taunts/${filename}`);
    audio.volume = 0.85;
    activeAudio = audio;
    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
    };
    void audio.play().catch(() => {
      if (activeAudio === audio) activeAudio = null;
    });
    return true;
  } catch {
    return false;
  }
}
