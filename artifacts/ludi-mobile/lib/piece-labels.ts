import { useDevice } from "@/lib/device";

/** How the four men are marked, on this phone only. */
export function usePieceLabels() {
  const { prefs, save } = useDevice(), style = prefs.pieceLabels;
  const letter = (piece: number) => "ABCD"[piece] ?? String(piece + 1);
  return {
    style,
    mark: (piece: number) => style === "none" ? "" : style === "letters" ? letter(piece) : String(piece + 1),
    spoken: (piece: number) => style === "letters" ? letter(piece) : String(piece + 1),
    log: (text: string) => style === "numbers" ? text : text.replace(/\b(moved|with) piece ([1-4])\b/g,
      (_, verb: string, n: string) => style === "letters" ? `${verb} piece ${letter(Number(n) - 1)}` : `${verb} a piece`),
    choose: (pieceLabels: typeof style) => void save({ pieceLabels }).catch(() => {}),
  };
}
