import { useMemo, useState } from 'react';
import { useUser } from '@clerk/react';
import { Link } from 'wouter';
import { ArrowUpRight, Clock, Trophy, UserCheck } from 'lucide-react';
import { getGetMyRecordQueryKey, useGetMyRecord } from '@workspace/api-client-react';
import Home from '@/pages/home';
import { UnfinishedRoundActions } from '@/components/unfinished-round-actions';
import { colorOf } from '@/lib/game';

function fmtShortDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function UserPortal({ needsProfileSetup = false }: { needsProfileSetup?: boolean }) {
  const { user } = useUser();
  const userId = user?.id ?? 'none';
  const name = user?.firstName || user?.username || 'friend';
  const [hubTab, setHubTab] = useState<'overview' | 'unfinished'>('overview');

  const recordQ = useGetMyRecord(
    undefined,
    {
      query: {
        queryKey: [...getGetMyRecordQueryKey(), userId],
        enabled: Boolean(user?.id),
        staleTime: 30_000,
        retry: 0,
        refetchOnWindowFocus: false,
      },
    },
  );

  const unfinished = useMemo(() => {
    const rows = recordQ.data?.recentResults ?? [];
    const seen = new Set<string>();
    return rows.filter(r => {
      if (r.finishKind !== 'unfinished' || r.tableFinished) return false;
      if (seen.has(r.roomCode)) return false;
      seen.add(r.roomCode);
      return true;
    });
  }, [recordQ.data]);

  const hub = (
    <div className="space-y-2.5" data-testid="panel-signed-in-hub">
      <div className="rounded-2xl border border-[#d6ddd1] bg-[#fffdf5] p-2.5 shadow-sm">
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Account shortcuts">
          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'overview'}
            onClick={() => setHubTab('overview')}
            data-testid="tab-home-overview"
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
              hubTab === 'overview'
                ? 'bg-[#142622] text-[#fffdf5]'
                : 'text-[#4a625b] hover:bg-[#f4f2e9]'
            }`}
          >
            <Trophy size={14} aria-hidden="true" />
            My Hub
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={hubTab === 'unfinished'}
            onClick={() => setHubTab('unfinished')}
            data-testid="tab-home-unfinished"
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
              hubTab === 'unfinished'
                ? 'bg-[#156a4b] text-[#fffdf5]'
                : 'text-[#4a625b] hover:bg-[#f4f2e9]'
            }`}
          >
            <Clock size={14} aria-hidden="true" />
            Unfinished games
            {unfinished.length > 0 && (
              <span className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-black ${
                hubTab === 'unfinished'
                  ? 'bg-[#f6c218] text-[#142622]'
                  : 'bg-[#156a4b] text-[#fffdf5]'
              }`}>
                {unfinished.length}
              </span>
            )}
          </button>
        </div>

        {hubTab === 'overview' ? (
          <Link href="/my-record" className="ac-hub mt-2 !border-0 !bg-transparent !p-1.5" data-testid="link-hub-record">
            <span className="ac-hub-icon" aria-hidden="true"><Trophy size={18} /></span>
            <span className="ac-hub-copy">
              <strong data-testid="text-hub-greeting">Welcome back, {name}.</strong>
              <span>New rooms you create or join are credited to your account. Open My Record for your verified results.</span>
            </span>
            <ArrowUpRight size={17} aria-hidden="true" />
          </Link>
        ) : (
          <div className="mt-2.5 space-y-2 px-1 pb-1" data-testid="panel-home-unfinished">
            {recordQ.isLoading ? (
              <p className="py-3 text-center text-xs text-[#4a625b]">Checking your unfinished tables…</p>
            ) : unfinished.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#c9d3c6] bg-[#faf8ef] p-3 text-center">
                <p className="text-xs font-bold text-[#142622]">No unfinished games right now.</p>
                <p className="mt-0.5 text-[11px] text-[#4a625b]">
                  Any active online table you step away from will appear here so you can rejoin and invite everyone back.
                </p>
              </div>
            ) : (
              <>
                <ul className="space-y-2">
                  {unfinished.slice(0, 4).map(r => (
                    <li
                      key={r.roundId}
                      className="rounded-xl border border-[#cfe0d3] bg-[#f6fcf7] p-3"
                      data-testid={`home-unfinished-${r.roomCode}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full ring-1 ring-black/20"
                            style={{ background: colorOf(r.color).fill }}
                            aria-hidden="true"
                          />
                          <strong className="text-sm font-extrabold text-[#142622] truncate">Room {r.roomCode}</strong>
                          <span className="text-xs text-[#4a625b]">· {r.playerCount} players</span>
                        </div>
                        <span className="font-mono text-[11px] text-[#587069] shrink-0">{fmtShortDate(r.startedAt)}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#4a625b]">
                        Playing as <strong>{r.displayName}</strong>{r.hasCpu ? ' · incl. computer' : ''}
                      </p>
                      <UnfinishedRoundActions roomCode={r.roomCode} compact />
                    </li>
                  ))}
                </ul>
                <div className="flex justify-end pt-0.5">
                  <Link
                    href="/my-record?tab=unfinished"
                    className="inline-flex items-center gap-1 text-xs font-extrabold text-[#156a4b] hover:underline"
                    data-testid="link-all-unfinished"
                  >
                    View all in Round history <ArrowUpRight size={13} aria-hidden="true" />
                  </Link>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {needsProfileSetup && (
        <Link
          href="/profile?setup=1"
          className="flex items-center gap-3 rounded-xl border border-[#e3c565] bg-[#fff9e2] px-3.5 py-2.5 text-sm text-[#142622] hover:bg-[#fef2c7] transition-colors"
          data-testid="link-complete-profile-banner"
        >
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f6c218]/35 text-[#7a5200]" aria-hidden="true">
            <UserCheck size={16} />
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block text-xs font-extrabold">Finish your 18+ stats profile</strong>
            <span className="block text-xs text-[#4a625b]">Quick one-time setup — takes 15 seconds when you have a moment.</span>
          </span>
          <ArrowUpRight size={16} className="shrink-0 text-[#7a5200]" aria-hidden="true" />
        </Link>
      )}
    </div>
  );
  return <div data-testid="page-user-portal"><Home hub={hub} /></div>;
}
