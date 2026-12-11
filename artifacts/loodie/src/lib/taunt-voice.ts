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
