import { useEffect, useRef } from "react";
import { Switch } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { getGetMySettingsQueryKey, useGetMySettings, useUpdateMySettings } from "@workspace/api-client-react";
import { Button, Card, Copy, Notice, Row } from "./ui";
import { errorText } from "@/lib/device";

export function AccountSettings({ userId }: { userId: string }) {
  return <ScopedAccountSettings key={userId} userId={userId} />;
}

function ScopedAccountSettings({ userId }: { userId: string }) {
  const qc = useQueryClient(), lock = useRef(false);
  const queryKey = [...getGetMySettingsQueryKey(), userId];
  const q = useGetMySettings({ query: { queryKey, retry: 1, refetchOnMount: "always", refetchInterval: 10000 } });
  const mutation = useUpdateMySettings({ mutation: { retry: false } });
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
    } catch { /* Keep the last saved value and show the mutation error. */ }
    finally { lock.current = false; }
  };
  return <Card>
    <Copy large>Milestone messages</Copy>
    <Copy>Saved to your account across web and mobile.</Copy>
    {q.isLoading && <Notice>Loading settings…</Notice>}
    {q.isError && <><Notice error>Settings could not load. {errorText(q.error)}</Notice>
      <Button title="Retry settings" secondary testID="retry-account-settings"
        disabled={q.isFetching || mutation.isPending} onPress={() => void reload()} /></>}
    {q.data && <Row>
      <Switch accessibilityLabel="At-table milestone messages" testID="milestone-messages-toggle"
        value={q.data.milestoneMessagesEnabled} disabled={mutation.isPending || q.isError}
        onValueChange={enabled => void save(enabled)} />
      <Copy>At-table milestone messages</Copy>
    </Row>}
    <Copy muted>Turning messages off keeps all badges, points and Accomplishments history. Muted messages won’t replay when turned back on.</Copy>
    {mutation.isPending && <Notice>Saving…</Notice>}
    {mutation.isError && <>
      <Notice error>Could not confirm the save. Retry or reload settings to check your choice. {errorText(mutation.error)}</Notice>
      <Row>
        <Button title="Retry save" secondary testID="retry-account-settings-save"
          disabled={q.isFetching || q.isError} onPress={() => void save(attempted.current)} />
        <Button title="Reload settings" secondary testID="reload-account-settings"
          disabled={q.isFetching} onPress={() => void reload()} />
      </Row>
    </>}
    {mutation.isSuccess && !mutation.isPending && <Notice>Saved.</Notice>}
  </Card>;
}
