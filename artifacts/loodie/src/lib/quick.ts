import { useLayoutEffect, useRef, useEffect, useState } from 'react';
import { QUICK_PRESETS, QUICK_REPORT_REASONS, quickAvatarSvg } from '@workspace/ludi-engine';
import { useAccount } from '@/hooks/use-account';

const urlCache = new Map<string, string>();
export function avatarUrl(id: string) {
  let url = urlCache.get(id);
  if (!url) { url = `data:image/svg+xml;utf8,${encodeURIComponent(quickAvatarSvg(id))}`; urlCache.set(id, url); }
  return url;
}
export const presetText = (id: string) => QUICK_PRESETS.find(p => p.id === id)?.text ?? 'Message';
export const reasonText = (id: string) => QUICK_REPORT_REASONS.find(r => r.id === id)?.text ?? id;
export const newRequestId = () => crypto.randomUUID();

export function statusOf(e: unknown): number | undefined {
  const s = (e as { status?: number } | null)?.status;
  return typeof s === 'number' ? s : undefined;
}
/** 4xx means the server definitely did not apply it; anything else is uncertain. */
export const certainReject = (e: unknown) => { const s = statusOf(e); return s !== undefined && s >= 400 && s < 500; };
export function quickError(e: unknown, uncertain = 'We could not confirm that. Your table state is refreshing; check it before trying again.') {
  const s = statusOf(e);
  const server = (e as { data?: { error?: string } } | null)?.data?.error;
  if (s === 429) return server ?? 'Easy now. Wait a moment before trying again.';
  if (s === 401) return 'Your session ended. Sign in again, or continue as a guest.';
  if (s === 403) return server ?? 'That is not available for your seat.';
  if (s && s >= 400 && s < 500) return server ?? 'The server did not accept that choice.';
  return uncertain;
}

/** Account partition for query keys. Guests share one device-local partition. */
export function useAccountKey(): string | null {
  const a = useAccount();
  if (a.kind === 'loading') return null;
  return a.kind === 'signed-in' ? `u:${a.userId}` : 'guest';
}

/** StrictMode-safe AbortController for mutation requests; aborted on unmount (components are keyed by account). */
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
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  return alive;
}

export function useVisible() {
  const [v, setV] = useState(document.visibilityState === 'visible');
  useEffect(() => {
    const u = () => setV(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', u);
    return () => document.removeEventListener('visibilitychange', u);
  }, []);
  return v;
}

export function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return on;
}

/** Seconds until startsAt using the server clock offset (never starts anything client-side). */
export function useCountdown(startsAt: string | null | undefined, serverNow: string | undefined) {
  const offset = useRef(0);
  useEffect(() => { if (serverNow) offset.current = Date.parse(serverNow) - Date.now(); }, [serverNow]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startsAt) return;
    const t = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(t);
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
