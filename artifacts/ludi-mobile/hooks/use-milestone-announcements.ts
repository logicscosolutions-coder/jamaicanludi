import { useCallback, useEffect, useRef, useState } from "react";
import type { MilestoneAnnouncement } from "@workspace/api-client-react";

/** Ephemeral display only; account-scoped consumption is committed by the server. */
export function useMilestoneAnnouncements(scope: string | null, active = true, enabled = true, focused = true) {
  const current = useRef({ scope, active, enabled, focused });
  if (current.current.scope !== scope || current.current.active !== active || current.current.enabled !== enabled || current.current.focused !== focused) {
    current.current = { scope, active, enabled, focused };
  }
  // Identity, not just the scope string: leaving and returning must invalidate
  // callbacks held by requests from the previous visit/foreground/focus session.
  const session = current.current;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const seen = useRef(new Set<string>());
  const [notice, setNotice] = useState<{ session: typeof session; awards: MilestoneAnnouncement[] } | null>(null);
  const dismiss = useCallback(() => setNotice(null), []);
  const receive = useCallback((awards?: MilestoneAnnouncement[]) => {
    if (!scope) return;
    // Consume even suppressed deliveries so a duplicate cannot replay on resume.
    const fresh = (awards ?? []).filter(a => {
      const key = `${scope}:${a.id}:${a.earnedAt}`;
      if (seen.current.has(key)) return false;
      seen.current.add(key);
      return true;
    });
    if (!mounted.current || current.current !== session || !active || !enabled || !focused) return;
    if (fresh.length) setNotice(old => ({
      session, awards: [...(old?.session === session ? old.awards : []), ...fresh],
    }));
  }, [scope, active, enabled, focused, session]);
  useEffect(() => {
    if (!active || !enabled || !focused || notice?.session !== session) { setNotice(null); return; }
    if (!notice) return;
    const timer = setTimeout(dismiss, 6500);
    return () => clearTimeout(timer);
  }, [notice, session, active, enabled, focused, dismiss]);
  return { awards: active && enabled && focused && notice?.session === session ? notice.awards : [], receive, dismiss };
}
