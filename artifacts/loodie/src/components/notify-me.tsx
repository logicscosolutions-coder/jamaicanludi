import { useState } from 'react';
import { Bell } from 'lucide-react';
import { askToNotify, notifyPermission } from '@/lib/table-notify';

export function NotifyMe() {
  const [state, setState] = useState<string>(notifyPermission);
  if (state === 'granted') return <p className="text-xs font-semibold text-[#163b30] text-center" role="status">We&apos;ll notify you if you switch away. Keep this tab open.</p>;
  if (state !== 'default') return null;
  return (
    <button type="button" data-testid="button-notify-me" onClick={() => void askToNotify().then(setState)}
      className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-[#163b30] bg-white px-4 py-2.5 text-sm font-bold text-[#163b30]">
      <Bell className="w-4 h-4" aria-hidden="true" /> Notify me when players join
    </button>
  );
}
