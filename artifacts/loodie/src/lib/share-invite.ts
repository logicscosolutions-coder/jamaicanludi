export function inviteUrl(code: string) {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${window.location.origin}${base}/room/${encodeURIComponent(code)}`;
}
export async function shareInvite(code: string, url: string, share?: Navigator['share']) {
  if (!share) return 'unsupported' as const;
  try {
    await share({ title: 'Jamaican Ludi', text: `Join my Jamaican Ludi table. Room code: ${code}`, url });
    return 'shared' as const;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') return 'cancelled' as const;
    return 'failed' as const;
  }
}
