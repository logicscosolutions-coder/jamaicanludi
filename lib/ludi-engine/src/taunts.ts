export type TauntCategory = "kill" | "heaven" | "block" | "general";

export interface TauntPreset {
  id: string;
  label: string;
  badge: string;
  category: TauntCategory;
  clip: string;
}

export const TAUNT_COOLDOWN_MS = 3000;
export const TAUNT_PHRASE_MAX = 36;

export const TAUNT_PRESETS: readonly TauntPreset[] = [
  { id: "backside", label: "Backside!", badge: "💥", category: "kill", clip: "backside.mp3" },
  { id: "cock_a_faat", label: "Cock-a-faat!", badge: "🔥", category: "kill", clip: "cock_a_faat.mp3" },
  { id: "bwoy_yuh_dead", label: "Bwoy, yuh dead!", badge: "💀", category: "kill", clip: "bwoy_yuh_dead.mp3" },
  { id: "tek_dat", label: "Tek dat!", badge: "🥊", category: "kill", clip: "tek_dat.mp3" },
  { id: "back_to_base", label: "Back to base!", badge: "🏠", category: "kill", clip: "back_to_base.mp3" },
  { id: "lick_shot", label: "Lick shot!", badge: "🎯", category: "kill", clip: "lick_shot.mp3" },
  { id: "go_siddung", label: "Go siddung!", badge: "🪑", category: "kill", clip: "go_siddung.mp3" },
  { id: "yuh_done", label: "Yuh done!", badge: "🏁", category: "kill", clip: "yuh_done.mp3" },
  { id: "too_slow", label: "Too slow!", badge: "💨", category: "kill", clip: "too_slow.mp3" },
  { id: "gone_a_heaven", label: "Gone a Heaven!", badge: "👑", category: "heaven", clip: "gone_a_heaven.mp3" },
  { id: "mi_gone", label: "Mi gone!", badge: "🏃", category: "heaven", clip: "mi_gone.mp3" },
  { id: "a_dat_mi_a_talk", label: "A dat mi a talk!", badge: "🗣️", category: "heaven", clip: "a_dat_mi_a_talk.mp3" },
  { id: "a_suh_game_fi_play", label: "A suh game fi play!", badge: "🏆", category: "heaven", clip: "a_suh_game_fi_play.mp3" },
  { id: "wicked", label: "Wicked!", badge: "🎉", category: "heaven", clip: "wicked.mp3" },
  { id: "touch_down", label: "Touch down!", badge: "🇯🇲", category: "heaven", clip: "touch_down.mp3" },
  { id: "catch_me", label: "Catch me if yuh can!", badge: "⚡", category: "heaven", clip: "catch_me.mp3" },
  { id: "road_block", label: "Road block!", badge: "🚧", category: "block", clip: "road_block.mp3" },
  { id: "nuh_ramp", label: "Nuh ramp wid mi!", badge: "😤", category: "block", clip: "nuh_ramp.mp3" },
  { id: "no_passing", label: "No passing!", badge: "🛡️", category: "block", clip: "no_passing.mp3" },
  { id: "easy_nuh", label: "Easy nuh!", badge: "😅", category: "block", clip: "easy_nuh.mp3" },
  { id: "big_up", label: "Big up!", badge: "🙌", category: "general", clip: "big_up.mp3" },
  { id: "lawd_have_mercy", label: "Lawd have mercy!", badge: "🙏", category: "general", clip: "lawd_have_mercy.mp3" },
  { id: "yuh_see_mi", label: "Yuh see mi?!", badge: "😎", category: "general", clip: "yuh_see_mi.mp3" },
  { id: "roll_six", label: "Roll a six!", badge: "🎲", category: "general", clip: "roll_six.mp3" },
  { id: "watch_out", label: "Watch yuh back!", badge: "👀", category: "general", clip: "watch_out.mp3" },
] as const;

export function findTauntPreset(id: string | undefined): TauntPreset | undefined {
  if (!id) return undefined;
  return TAUNT_PRESETS.find((t) => t.id === id);
}

export function presetsForContext(category?: TauntCategory): readonly TauntPreset[] {
  if (!category) return TAUNT_PRESETS;
  const focused = TAUNT_PRESETS.filter((t) => t.category === category);
  const extras = TAUNT_PRESETS.filter((t) => t.category === "general").slice(0, 2);
  return [...focused, ...extras];
}
