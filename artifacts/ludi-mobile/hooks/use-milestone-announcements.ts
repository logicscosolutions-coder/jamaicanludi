import { useCallback, useEffect, useRef, useState } from "react";
import type { MilestoneAnnouncement } from "@workspace/api-client-react";

/** Ephemeral display only; account-scoped consumption is committed by the server. */
export function useMilestoneAnnouncements(scope: string | null, active = true) {
  const current = useRef({ scope, active });
  current.current = { scope, active };
  const seen = useRef(new Set<string>());
  const [notice, setNotice] = useState<{ scope: string; awards: MilestoneAnnouncement[] } | null>(null);
  const dismiss = useCallback(() => setNotice(null), []);
  const receive = useCallback((awards?: MilestoneAnnouncement[]) => {
    if (!scope || current.current.scope !== scope || !current.current.active) return;
    const fresh = (awards ?? []).filter(a => {
      const key = `${scope}:${a.id}:${a.earnedAt}`;
      if (seen.current.has(key)) return false;
      seen.current.add(key);
      return true;
    });
    if (fresh.length) setNotice(old => ({
      scope, awards: [...(old?.scope === scope ? old.awards : []), ...fresh],
    }));
  }, [scope]);
  useEffect(() => {
    if (!active || notice?.scope !== scope) { setNotice(null); return; }
    if (!notice) return;
    const timer = setTimeout(dismiss, 6500);
    return () => clearTimeout(timer);
  }, [notice, scope, active, dismiss]);
  return { awards: active && notice?.scope === scope ? notice.awards : [], receive, dismiss };
}
