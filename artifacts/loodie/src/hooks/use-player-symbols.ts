import { useState, useSyncExternalStore } from 'react';

const key = 'loodie:player-symbols';
const eventName = 'loodie:player-symbols-changed';
let visitValue: boolean | undefined;
function snapshot() {
  if (visitValue !== undefined) return visitValue;
  try { return localStorage.getItem(key) === 'true'; } catch { return false; }
}
function subscribe(refresh: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === key || event.key === null) { visitValue = undefined; refresh(); }
  };
  window.addEventListener(eventName, refresh);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(eventName, refresh);
    window.removeEventListener('storage', onStorage);
  };
}
export function usePlayerSymbols() {
  const enabled = useSyncExternalStore(subscribe, snapshot, () => false);
  const [error, setError] = useState('');
  const choose = (value: boolean) => {
    visitValue = value;
    try {
      localStorage.setItem(key, String(value));
      setError('');
    } catch {
      setError('This browser could not save the setting. It applies only to this visit.');
    }
    window.dispatchEvent(new Event(eventName));
  };
  return { enabled, choose, error };
}
