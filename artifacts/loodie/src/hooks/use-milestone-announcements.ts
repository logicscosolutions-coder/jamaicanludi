import { useCallback, useEffect, useRef, useState } from "react";
import type { MilestoneAnnouncement } from "@workspace/api-client-react";

/** Ephemeral display only; account-scoped consumption is committed by the server. */
export function useMilestoneAnnouncements(scope: string | null, active = true, enabled = true) {
  const current = useRef({ scope, active, enabled });
  current.current = { scope, active, enabled };
  const seen = useRef(new Set<string>());
  const [notice, setNotice] = useState<{ scope: string; awards: MilestoneAnnouncement[] } | null>(null);
  const dismiss = useCallback(() => setNotice(null), []);
  const receive = useCallback((awards?: MilestoneAnnouncement[]) => {
    if (!scope || current.current.scope !== scope) return;
    const fresh = (awards ?? []).filter(a => {
      const key = `${scope}:${a.id}:${a.earnedAt}`;
      if (seen.current.has(key)) return false;
      seen.current.add(key);
      return true;
    });
    if (fresh.length && current.current.active && current.current.enabled) setNotice(old => ({
      scope, awards: [...(old?.scope === scope ? old.awards : []), ...fresh],
    }));
  }, [scope]);
  useEffect(() => {
    if (!active || !enabled || notice?.scope !== scope) { setNotice(null); return; }
    if (!notice) return;
    const timer = setTimeout(dismiss, 6500);
    return () => clearTimeout(timer);
  }, [notice, scope, active, enabled, dismiss]);
  return { awards: active && enabled && notice?.scope === scope ? notice.awards : [], receive, dismiss };
}
