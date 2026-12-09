import { reportInvitationEvent } from './invitation-analytics';

export function inviteUrl(code: string) {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${window.location.origin}${base}/room/${encodeURIComponent(code)}`;
}
export async function shareInvite(code: string, url: string, share?: Navigator['share']) {
  if (!share) { reportInvitationEvent('ludi_invite_share', 'unsupported'); return 'unsupported' as const; }
  try {
    await share({ title: 'Jamaican Ludi', text: `Join my Jamaican Ludi table. Room code: ${code}\n${url}`, url });
    reportInvitationEvent('ludi_invite_share', 'shared');
    return 'shared' as const;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      reportInvitationEvent('ludi_invite_share', 'cancelled');
      return 'cancelled' as const;
    }
    reportInvitationEvent('ludi_invite_share', 'failed');
    return 'failed' as const;
  }
}

export async function copyInvite(text: string, kind: 'link' | 'code'): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    reportInvitationEvent('ludi_invite_copy', `${kind}_manual_fallback`);
    return false;
  }
  reportInvitationEvent('ludi_invite_copy', `${kind}_copied`);
  return true;
}
