/** Public-mode protocol allowlists. No free-form identities or chat content. */
export const QUICK_AVATARS = [
  { id: "sun", label: "Sunshine" },
  { id: "palm", label: "Palm tree" },
  { id: "bird", label: "Hummingbird" },
  { id: "drum", label: "Island drum" },
  { id: "star", label: "Gold star" },
  { id: "kite", label: "Kite" },
  { id: "mountain", label: "Blue Mountain" },
  { id: "turtle", label: "Sea turtle" },
] as const;
export const QUICK_PRESETS = [
  { id: "good_luck", text: "Good luck" },
  { id: "nice_move", text: "Nice move" },
  { id: "your_turn", text: "Your turn" },
  { id: "well_played", text: "Well played" },
  { id: "thanks", text: "Thanks" },
  { id: "good_game", text: "Good game" },
] as const;
export const QUICK_REPORT_REASONS = [
  { id: "spam", text: "Repeated messages" },
  { id: "unfriendly", text: "Unsporting behavior" },
  { id: "safety", text: "Other safety concern" },
] as const;
