import { useEffect, useMemo } from 'react';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { getGetMyRecordQueryKey, getMyRecord } from '@workspace/api-client-react';

export function useRecordHistory(userId: string) {
  const client = useQueryClient();
  const queryKey = useMemo(() => [...getGetMyRecordQueryKey(), 'history', userId], [userId]);
  const query = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam, signal }) => getMyRecord(pageParam ? { cursor: pageParam } : undefined, { signal }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.nextCursor ?? undefined,
    retry: 1,
    refetchInterval: 10000,
    gcTime: 0,
  });
  useEffect(() => () => {
    void client.cancelQueries({ queryKey, exact: true });
    client.removeQueries({ queryKey, exact: true });
  }, [client, queryKey]);
  // Lifetime statistics always come from the newest first page, never by adding
  // up the visible rows. Refetches rebuild the cursor chain from that first page.
  const record = useMemo(() => {
    const data = query.data;
    const first = data?.pages[0];
    if (!first || !data) return undefined;
    const unique = new Map(data.pages.flatMap(page => page.recentResults).map(row => [row.roundId, row]));
    return { ...first, recentResults: [...unique.values()] };
  }, [query.data]);
  return { ...query, record };
}
