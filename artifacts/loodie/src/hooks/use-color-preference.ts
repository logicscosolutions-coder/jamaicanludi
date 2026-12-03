import { useEffect, useState } from 'react';
import { COLOR_PREFERENCE_KEY, readColorPreference, writeColorPreference, reportColorPreferenceChange } from '@/lib/color-preference';

const changedEvent = 'loodie:color-preference-changed';

export function useColorPreference() {
  const [preference, setPreference] = useState(readColorPreference);
  useEffect(() => {
    const refresh = () => setPreference(readColorPreference());
    const onStorage = (event: StorageEvent) => {
      if (event.key === COLOR_PREFERENCE_KEY || event.key === null) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(changedEvent, refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(changedEvent, refresh);
    };
  }, []);
  const choose = (color: string) => {
    try {
      writeColorPreference(color);
      reportColorPreferenceChange(color);
      setPreference({ color, error: '' });
      window.dispatchEvent(new Event(changedEvent));
    } catch {
      setPreference({ color, error: 'This browser could not save the preference. Your choice applies only to this visit; other saved data was not changed.' });
    }
  };
  return { ...preference, choose };
}
