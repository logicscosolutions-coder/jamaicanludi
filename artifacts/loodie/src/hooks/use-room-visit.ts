import { useCallback, useEffect, useRef, useState } from "react";
import { useAccount } from "@/hooks/use-account";

/** Local side effects belong to an uninterrupted account/room visit, not its name. */
export function useRoomVisit(code: string) {
  const account = useAccount();
  const key = JSON.stringify([account.kind, account.kind === "signed-in" ? account.userId : null, code]);
  const current = useRef({ key, generation: 0 });
  if (current.current.key !== key) current.current = { key, generation: 0 };
  const session = current.current;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; current.current.generation++; };
  }, []);
  const capture = useCallback(() => {
    const generation = session.generation;
    return () => mounted.current && current.current === session && session.generation === generation;
  }, [session]);
  const [failure, setFailure] = useState<{ current: () => boolean; message: string } | null>(null);
  const setError = useCallback((message: string | null, isCurrent = capture()) => {
    if (isCurrent()) setFailure(message === null ? null : { current: isCurrent, message });
  }, [capture]);
  return { capture, error: failure?.current() ? failure.message : null, setError };
}
