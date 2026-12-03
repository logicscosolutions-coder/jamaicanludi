import { trackEvent } from './analytics';

// No free-form data crosses this boundary: never pass errors, room codes,
// identities, invitation URLs, or saved game objects to the tracker.
type Outcomes = {
  ludi_practice_save: 'success' | 'storage_failure';
  ludi_practice_restore: 'success' | 'missing' | 'invalid' | 'storage_failure';
  ludi_save_return: 'success' | 'storage_failure';
  ludi_online_save_return: 'success' | 'storage_failure';
  ludi_online_continue: 'success' | 'seat_unavailable' | 'not_found' | 'failed';
  ludi_invite_share: 'shared' | 'cancelled' | 'unsupported' | 'failed';
  ludi_invite_copy: 'link_copied' | 'code_copied' | 'link_manual_fallback' | 'code_manual_fallback';
  ludi_invite_landing: 'available' | 'full' | 'started' | 'finished' | 'not_found' | 'failed';
  ludi_invite_join: 'success' | 'full' | 'started' | 'failed' | 'unverified';
};

export function reportInvitationEvent<E extends keyof Outcomes>(name: E, outcome: Outcomes[E]): void {
  trackEvent(name, { outcome });
}

export function joinFailureOutcome(error: unknown): 'full' | 'started' | 'failed' {
  // Classify known server responses locally; never send the response text.
  const data = (error as { data?: { error?: unknown } } | null)?.data;
  const message = typeof data?.error === 'string' ? data.error : '';
  if (/^This (table|room) is full[.]/.test(message)) return 'full';
  if (message.startsWith('This game has already started.')) return 'started';
  return 'failed';
}
