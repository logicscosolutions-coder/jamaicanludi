import { useEffect, useLayoutEffect, useRef, useState } from "react";
import * as Crypto from "expo-crypto";
import { useAuth } from "@clerk/expo";
import { QUICK_PRESETS, QUICK_REPORT_REASONS, quickAvatarSvg } from "@workspace/ludi-engine";

const cache = new Map<string, string>();
export function avatarUri(id: string) {
  let v = cache.get(id);
  if (!v) { v = `data:image/svg+xml;utf8,${encodeURIComponent(quickAvatarSvg(id))}`; cache.set(id, v); }
  return v;
}
export const presetText = (id: string) => QUICK_PRESETS.find(p => p.id === id)?.text ?? "Message";
export const reasonText = (id: string) => QUICK_REPORT_REASONS.find(r => r.id === id)?.text ?? id;
export const newRequestId = () => Crypto.randomUUID();
export const statusOf = (e: unknown) => { const s = (e as { status?: number } | null)?.status; return typeof s === "number" ? s : undefined; };
export const certainReject = (e: unknown) => { const s = statusOf(e); return s !== undefined && s >= 400 && s < 500; };
export function quickError(e: unknown, uncertain = "We could not confirm that. Your status is refreshing; check it before trying again.") {
  const s = statusOf(e), server = (e as { data?: { error?: string } } | null)?.data?.error;
  if (s === 429) return server ?? "Easy now. Wait a moment before trying again.";
  if (s && s >= 400 && s < 500) return server ?? "The server did not accept that.";
  return uncertain;
}
export function useAccountKey(): string | null {
  const { isLoaded, userId } = useAuth();
  if (!isLoaded) return null;
  return userId ? `u:${userId}` : "guest";
}
/** StrictMode-safe abortable request options; abort on unmount (screens are keyed by account). */
export function useAbortRequest(): RequestInit {
  const ctl = useRef(new AbortController());
  useLayoutEffect(() => {
    if (ctl.current.signal.aborted) ctl.current = new AbortController();
    const c = ctl.current;
    return () => c.abort();
  }, []);
  const req = useRef<RequestInit | null>(null);
  if (!req.current) req.current = { get signal() { return ctl.current.signal; } } as RequestInit;
  return req.current;
}
export function useAlive() {
  const a = useRef(true);
  useEffect(() => { a.current = true; return () => { a.current = false; }; }, []);
  return a;
}
export function useCountdown(startsAt: string | null | undefined, serverNow: string | undefined) {
  const offset = useRef(0);
  useEffect(() => { if (serverNow) offset.current = Date.parse(serverNow) - Date.now(); }, [serverNow]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startsAt) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [startsAt]);
  if (!startsAt) return null;
  return Math.max(0, Math.ceil((Date.parse(startsAt) - (now + offset.current)) / 1000));
}

/** Ticking clock for freshness checks; status older than STALE_MS is shown as unknown, not online. */
export const STALE_MS = 12_000;
export function useNow(ms = 1000) {
  const [n, setN] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setN(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return n;
}
