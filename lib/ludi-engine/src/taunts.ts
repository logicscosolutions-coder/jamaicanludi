export type TauntCategory = "kill" | "heaven" | "block" | "general";

export interface TauntPreset {
  id: string;
  label: string;
  badge: string;
  category: TauntCategory;
}

export const TAUNT_COOLDOWN_MS = 3000;
export const TAUNT_PHRASE_MAX = 36;

export const TAUNT_PRESETS: readonly TauntPreset[] = [
  { id: "back_to_base", label: "Back to base!", badge: "💥", category: "kill" },
  { id: "lick_shot", label: "Lick shot!", badge: "🔥", category: "kill" },
  { id: "go_siddung", label: "Go siddung!", badge: "🪑", category: "kill" },
  { id: "too_slow", label: "Too slow!", badge: "💨", category: "kill" },
  { id: "gone_a_heaven", label: "Gone a Heaven!", badge: "👑", category: "heaven" },
  { id: "touch_down", label: "Touch down!", badge: "🇯🇲", category: "heaven" },
  { id: "catch_me", label: "Catch me if yuh can!", badge: "⚡", category: "heaven" },
  { id: "road_block", label: "Road block!", badge: "🚧", category: "block" },
  { id: "no_passing", label: "No passing!", badge: "🛡️", category: "block" },
  { id: "big_up", label: "Big up!", badge: "🙌", category: "general" },
  { id: "roll_six", label: "Roll a six!", badge: "🎲", category: "general" },
  { id: "watch_out", label: "Watch yuh back!", badge: "👀", category: "general" },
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
