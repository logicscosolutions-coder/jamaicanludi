export const VERIFIED_PRODUCTION_ORIGIN = "https://playjamaicanludi.com";

const PRIVATE_ROOM_CODE = /^[A-Z0-9]{6}$/;

export function mobileRoomInviteUrl(code: string): string | null {
  const normalized = code.trim().toUpperCase();
  if (!PRIVATE_ROOM_CODE.test(normalized)) return null;
  return `${VERIFIED_PRODUCTION_ORIGIN}/room/${normalized}`;
}

export function mobileRoomInviteMessage(code: string): string {
  const normalized = code.trim().toUpperCase();
  const url = mobileRoomInviteUrl(normalized);
  return `Join my Jamaican Ludi table. Room code: ${normalized}${url ? ` — ${url}` : ""}`;
}
