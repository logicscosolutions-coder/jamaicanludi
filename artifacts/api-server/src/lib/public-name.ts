import { GameError } from "@workspace/ludi-engine";

export const PUBLIC_NAME_MIN = 2;
export const PUBLIC_NAME_MAX = 20;

// Matched against whole words, after undoing common digit and symbol swaps.
const BLOCKED_WORDS = /^(?:fuck\w*|motherfuck\w*|shit\w*|bitch\w*|cunt\w*|pussy|dick|cock|whore|slut\w*|nigg\w*|fag|faggot\w*|rapist|porn\w*|sex|bomboclaat|bumboclaat|bloodclaat|raasclaat|rassclaat|pussyclaat|battyman|admin|moderator)$/;
const SWAPS: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s" };

/**
 * A player-chosen name that strangers will see. Names are free text, so refuse
 * anything that passes on contact details or obvious abuse.
 */
export function publicName(raw: string) {
  const name = raw.normalize("NFKC").replace(/\s+/g, " ").trim();
  const length = [...name].length;
  if (length < PUBLIC_NAME_MIN || length > PUBLIC_NAME_MAX) {
    throw new GameError(`Use a name from ${PUBLIC_NAME_MIN} to ${PUBLIC_NAME_MAX} characters.`, 400);
  }
  if (!/^[\p{L}\p{M}\p{N}\p{Extended_Pictographic}\u200d\ufe0f '’._!-]+$/u.test(name)) {
    throw new GameError("Use letters, numbers, spaces, emoji and simple punctuation only.", 400);
  }
  if ((name.match(/\p{N}/gu)?.length ?? 0) >= 7 || /(?:www\.|\.(?:com|net|org|io|co|me|jm)\b)/i.test(name)) {
    throw new GameError("Names cannot include links or phone numbers.", 400);
  }
  const plain = name.toLowerCase().replace(/[013457@$]/g, c => SWAPS[c]!);
  // Also check with separators removed, to catch spaced-out spellings.
  if ([...plain.split(/[^\p{L}]+/u), plain.replace(/[^\p{L}]+/gu, "")].some(word => BLOCKED_WORDS.test(word))) {
    throw new GameError("Please choose a different name.", 400);
  }
  return name;
}
