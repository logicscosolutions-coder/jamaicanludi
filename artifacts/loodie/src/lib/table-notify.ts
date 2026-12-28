/** Device notifications for waiting tables. Opt-in, and only while the player is looking elsewhere. */
const supported = () => typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
export const notifyPermission = () => (supported() ? Notification.permission : 'unsupported');

const register = () => navigator.serviceWorker.register(`${import.meta.env.BASE_URL}notify-sw.js`);

export async function askToNotify() {
  if (!supported()) return 'unsupported' as const;
  const result = await Notification.requestPermission();
  if (result === 'granted') await register().catch(() => {});
  return result;
}

/** One notification per table: a newer one replaces the last instead of stacking. */
export function notifyAway(body: string, code: string) {
  if (notifyPermission() !== 'granted' || document.visibilityState === 'visible') return;
  const url = window.location.href;
  void register()
    .then(() => navigator.serviceWorker.ready)
    .then(sw => sw.showNotification('Jamaican Ludi', { body, tag: `table-${code}`, renotify: true, data: { url } } as NotificationOptions))
    .catch(() => { /* Alerts are optional. */ });
}
