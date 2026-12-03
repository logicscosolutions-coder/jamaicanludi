import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/expo";
import { useFocusEffect } from "expo-router";

/** Local side effects belong to an uninterrupted account/room visit, not its name. */
export function useRoomVisit(code: string) {
  const { userId, isSignedIn } = useAuth();
  const key = JSON.stringify([userId, isSignedIn, code]);
  const current = useRef({ key, generation: 0 });
  if (current.current.key !== key) current.current = { key, generation: 0 };
  const session = current.current;
  const mounted = useRef(true);
  const focused = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; current.current.generation++; };
  }, []);
  // Stack screens can stay mounted while another route is visible.
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; current.current.generation++; };
  }, []));
  const capture = useCallback(() => {
    const generation = session.generation;
    return () => mounted.current && focused.current && current.current === session && session.generation === generation;
  }, [session]);
  const [failure, setFailure] = useState<{ current: () => boolean; message: string } | null>(null);
  const setError = useCallback((message: string | null, isCurrent = capture()) => {
    if (isCurrent()) setFailure(message === null ? null : { current: isCurrent, message });
  }, [capture]);
  return { capture, error: failure?.current() ? failure.message : null, setError };
}
