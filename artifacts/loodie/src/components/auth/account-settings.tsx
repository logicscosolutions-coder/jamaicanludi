import { useQueryClient } from '@tanstack/react-query';
import { getGetMySettingsQueryKey, useGetMySettings, useUpdateMySettings } from '@workspace/api-client-react';
import { useEffect, useRef } from 'react';
import { errorMessage } from '@/lib/game';

export function AccountSettings({ userId }: { userId: string }) {
  return <ScopedAccountSettings key={userId} userId={userId} />;
}

function ScopedAccountSettings({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const queryKey = [...getGetMySettingsQueryKey(), userId];
  const q = useGetMySettings({ query: { queryKey, retry: 1, refetchOnMount: 'always', refetchInterval: 10000 } });
  const mutation = useUpdateMySettings({ mutation: { retry: false } });
  const lock = useRef(false);
  const active = useRef(true);
  const attempted = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const reload = async () => {
    const result = await q.refetch();
    if (active.current && !result.isError) mutation.reset();
  };
  const save = async (enabled: boolean) => {
    if (lock.current) return;
    lock.current = true;
    attempted.current = enabled;
    try {
      const result = await mutation.mutateAsync({ data: { milestoneMessagesEnabled: enabled } });
      if (!active.current) return;
      await qc.cancelQueries({ queryKey });
      if (!active.current) return;
      qc.setQueryData(queryKey, result);
    } catch { /* The mutation error below retains the last saved value. */ }
    finally { lock.current = false; }
  };
  return <section aria-label="Account settings" className="space-y-3" data-testid="account-settings">
    <h2 className="font-bold text-base">Account settings</h2>
    <p className="text-sm">Saved to your account across web and mobile.</p>
    {q.isLoading && <p role="status">Loading settings…</p>}
    {q.isError && <div role="alert"><p>Settings could not load. {errorMessage(q.error)}</p>
      <button type="button" className="underline min-h-11" disabled={q.isFetching || mutation.isPending}
        onClick={() => void reload()}>Retry settings</button></div>}
    {q.data && <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input type="checkbox" role="switch" data-testid="milestone-messages-toggle"
        checked={q.data.milestoneMessagesEnabled} disabled={mutation.isPending || q.isError}
        onChange={e => void save(e.target.checked)} className="h-5 w-5 accent-primary" />
      <span>At-table milestone messages</span>
    </label>}
    <p className="text-sm">Turning messages off keeps all badges, points and Accomplishments history. Muted messages won’t replay when turned back on.</p>
    {mutation.isPending && <p role="status">Saving…</p>}
    {mutation.isError && <div>
      <p role="alert">Could not confirm the save. Retry or reload settings to check your choice. {errorMessage(mutation.error)}</p>
      <div className="flex gap-4">
        <button type="button" className="underline min-h-11" disabled={q.isFetching || q.isError}
          onClick={() => void save(attempted.current)}>Retry save</button>
        <button type="button" className="underline min-h-11" disabled={q.isFetching}
          onClick={() => void reload()}>Reload settings</button>
      </div>
    </div>}
    {mutation.isSuccess && !mutation.isPending && <p role="status">Saved.</p>}
  </section>;
}
