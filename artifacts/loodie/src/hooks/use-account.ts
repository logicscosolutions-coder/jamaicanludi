import { useEffect, useState } from 'react';
import { useAuth, useUser } from '@clerk/react';

export type AccountState =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'signed-out' }
  | { kind: 'signed-in'; userId: string };

/** Account status that never blocks guest play: if Clerk fails to load we report 'unavailable'. */
export function useAccount(): AccountState {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (isLoaded) return;
    const t = window.setTimeout(() => setSlow(true), 9000);
    return () => window.clearTimeout(t);
  }, [isLoaded]);
  if (!isLoaded) return slow ? { kind: 'unavailable' } : { kind: 'loading' };
  if (isSignedIn && userId) return { kind: 'signed-in', userId };
  return { kind: 'signed-out' };
}

/** Friendly display name from the signed-in account for pre-filling room forms. */
export function useAccountDisplayName(): string {
  const { isLoaded, isSignedIn, user } = useUser();
  if (!isLoaded || !isSignedIn || !user) return '';
  const raw = user.firstName || user.username || user.primaryEmailAddress?.emailAddress?.split('@')[0] || '';
  return raw.trim().slice(0, 24);
}
