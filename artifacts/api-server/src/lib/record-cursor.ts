import { GameError } from "@workspace/ludi-engine";

/** The anchor is looked up under the verified account before it is used. */
export function decodeRecordCursor(cursor?: string): string | null {
  if (cursor === undefined) return null;
  try {
    const value = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (value.v === 1 && typeof value.round === "string" && value.round.length > 0 && value.round.length <= 200
      && encodeRecordCursor(value.round) === cursor) return value.round;
  } catch { /* Invalid cursors deliberately share one public error. */ }
  throw new GameError("This results cursor is no longer valid. Reload My Record to start again.", 400);
}

export function encodeRecordCursor(round: string): string {
  return Buffer.from(JSON.stringify({ v: 1, round })).toString("base64url");
}
