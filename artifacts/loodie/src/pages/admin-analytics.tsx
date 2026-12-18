import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Download, FileUp, Lock, RefreshCw } from 'lucide-react';
import {
  useGetAdminAnalyticsAccess, getGetAdminAnalyticsAccessQueryKey,
  useGetAdminAnalytics, getGetAdminAnalyticsQueryKey,
  useListAdminPlayers, getListAdminPlayersQueryKey,
  useImportStoreDownloads,
  type AdminAnalytics, type AdminPlayer, type AnalyticsCount, type GetAdminAnalyticsDays, type StoreDownloadImportPlatform,
} from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { useAccount } from '@/hooks/use-account';
import { AGE_BANDS, GENDERS, countryName, labelFor } from '@/lib/profile-options';
import { MAX_ROWS, STORE_CSV_TEMPLATE, csvCell, downloadText, isValidTimeZone, parseStoreCsv } from '@/lib/store-csv';

const FIVE_MIN = 5 * 60 * 1000;
const INTERVALS = [{ label: 'Auto-refresh off', ms: 0 }, { label: 'Every 5 min', ms: FIVE_MIN }, { label: 'Every 15 min', ms: 15 * 60 * 1000 }, { label: 'Every 1 hour', ms: 60 * 60 * 1000 }];
const nf = new Intl.NumberFormat();
const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { dateStyle: 'medium' }) : null);
const fmtDateTime = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const status = (e: unknown) => (e as { status?: number } | null)?.status;

function serverMsg(e: unknown): string | null {
  const d = (e as { data?: unknown } | null)?.data;
  if (d && typeof d === 'object') { const m = (d as { error?: unknown; message?: unknown }).error ?? (d as { message?: unknown }).message; if (typeof m === 'string') return m.slice(0, 200); }
  return null;
}

function Locked({ title, children, id }: { title: string; children?: ReactNode; id: string }) {
  return <div className="ib-panel" role="status" data-testid={`status-admin-${id}`}><Lock className="w-6 h-6 mx-auto text-[#156a4b]" aria-hidden="true" /><h2>{title}</h2>{children}</div>;
}
function NotCollected() { return <span className="ad-dash" title="Not shared">—</span>; }

function Groups({ title, rows, label, id }: { title: string; rows: AnalyticsCount[]; label: (s: string) => string; id: string }) {
  const total = rows.reduce((sum, r) => sum + r.count, 0);
  const max = rows.reduce((m, r) => Math.max(m, r.count), 1);
  return (
    <section className="ad-card" data-testid={`card-${id}`}>
      <h2>{title} <small>groups under 5 hidden</small></h2>
      {rows.length === 0 ? <p className="ad-note">No group reaches 5 consenting adults yet.</p> : (
        <ul className="space-y-2.5">
          {rows.map((r) => {
            const pct = total > 0 ? Math.round((r.count / total) * 100) : 0;
            const width = Math.max(6, Math.round((r.count / max) * 100));
            return (
              <li key={r.label} className="text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-[#1f1a14] truncate">{label(r.label)}</span>
                  <span className="font-mono text-xs text-[#5d5a4c] shrink-0">
                    <strong className="text-[#156a4b]">{nf.format(r.count)}</strong> · {pct}%
                  </span>
                </div>
                <div className="ad-bar-track" aria-hidden="true">
                  <div className="ad-bar-fill" style={{ width: `${width}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Trend({ data }: { data: AdminAnalytics }) {
  const maxVal = data.trend.reduce((m, d) => Math.max(m, d.gameStarts, d.gameFinishes), 1);
  return (
    <section className="ad-card" data-testid="card-trend">
      <h2>Games per day <small>{data.days} days</small></h2>
      {data.trend.length === 0 ? <p className="ad-note">No games in this range.</p> : (
        <>
          <div className="ad-trend" role="img" aria-label={`Daily games started and finished over the last ${data.days} days`}>
            {data.trend.map((d) => {
              const startH = Math.max(d.gameStarts > 0 ? 4 : 0, Math.round((d.gameStarts / maxVal) * 100));
              const finishH = Math.max(d.gameFinishes > 0 ? 4 : 0, Math.round((d.gameFinishes / maxVal) * 100));
              return (
                <div
                  key={d.date}
                  title={`${d.date}: ${d.gameStarts} started, ${d.gameFinishes} finished`}
                  style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 1 }}
                >
                  <i style={{ height: `${startH}%`, flex: 1 }} />
                  <i className="f" style={{ height: `${finishH}%`, flex: 1 }} />
                </div>
              );
            })}
          </div>
          <div className="ad-legend mb-3">
            <span style={{ ['--c' as string]: '#156a4b' }}>Started</span>
            <span style={{ ['--c' as string]: '#f6c218' }}>Finished</span>
          </div>
          <details className="mt-2">
            <summary className="text-xs font-bold text-[#156a4b] cursor-pointer">View daily breakdown table</summary>
            <div className="ad-scroll mt-2" style={{ maxHeight: 260 }}><table className="ad-table"><thead><tr><th>Date</th><th className="num">Total S/F</th><th className="num">Ludi S/F</th><th className="num">Draughts S/F</th><th className="num">Opted-in adults</th></tr></thead>
              <tbody>{[...data.trend].reverse().map((d) => <tr key={d.date} data-testid={`row-trend-${d.date}`}><td>{d.date}</td><td className="num">{d.gameStarts} / {d.gameFinishes}</td><td className="num">{d.ludiStarts ?? d.gameStarts} / {d.ludiFinishes ?? d.gameFinishes}</td><td className="num">{d.draughtsStarts ?? 0} / {d.draughtsFinishes ?? 0}</td><td className="num">{d.adultPlayers}</td></tr>)}</tbody></table></div>
          </details>
        </>
      )}
      <p className="ad-note">Starts and finishes are counted independently per day; a finish may belong to a game started earlier.</p>
    </section>
  );
}

function exportCsv(d: AdminAnalytics) {
  const L: string[] = ['section,label,value'];
  const add = (s: string, l: string, v: string | number | null) => L.push([s, l, v].map(csvCell).join(','));
  add('meta', 'generatedAt', d.generatedAt); add('meta', 'trackingSince', d.trackingSince); add('meta', 'days', d.days);
  add('overview', 'onlineHumans', d.onlineHumans); add('overview', 'playingHumans', d.playingHumans); add('overview', 'activeTables', d.activeTables);
  add('overview', 'accountsTotal', d.accountsTotal); add('overview', 'dailyOptedInAdults', d.dailyAdults); add('overview', 'weeklyOptedInAdults', d.weeklyAdults); add('overview', 'monthlyOptedInAdults', d.monthlyAdults);
  add('overview', 'gamesStarted', d.gamesStarted); add('overview', 'gamesFinished', d.gamesFinished); add('overview', 'averageGameMinutes', d.averageGameMinutes);
  add('overview', 'completionRatePercentCohort', d.completionRate); add('overview', 'returningOptedInAdults', d.returningAdults); add('overview', 'inactiveGamesNoUpdate24h', d.inactiveGames);
  if (d.byGame) {
    add('byGame.ludi', 'gamesStarted', d.byGame.ludi.gamesStarted); add('byGame.ludi', 'gamesFinished', d.byGame.ludi.gamesFinished);
    add('byGame.ludi', 'completionRatePercentCohort', d.byGame.ludi.completionRate); add('byGame.ludi', 'averageGameMinutes', d.byGame.ludi.averageGameMinutes); add('byGame.ludi', 'inactiveGames', d.byGame.ludi.inactiveGames);
    add('byGame.draughts', 'gamesStarted', d.byGame.draughts.gamesStarted); add('byGame.draughts', 'gamesFinished', d.byGame.draughts.gamesFinished);
    add('byGame.draughts', 'completionRatePercentCohort', d.byGame.draughts.completionRate); add('byGame.draughts', 'averageGameMinutes', d.byGame.draughts.averageGameMinutes); add('byGame.draughts', 'inactiveGames', d.byGame.draughts.inactiveGames);
  }
  d.trend.forEach((t) => {
    add('trend.gameStarts', t.date, t.gameStarts); add('trend.gameFinishes', t.date, t.gameFinishes);
    add('trend.ludiStarts', t.date, t.ludiStarts ?? t.gameStarts); add('trend.ludiFinishes', t.date, t.ludiFinishes ?? t.gameFinishes);
    add('trend.draughtsStarts', t.date, t.draughtsStarts ?? 0); add('trend.draughtsFinishes', t.date, t.draughtsFinishes ?? 0);
    add('trend.optedInAdults', t.date, t.adultPlayers);
  });
  d.ageGroups.forEach((g) => add('ageGroup', g.label, g.count)); d.countries.forEach((g) => add('country', g.label, g.count)); d.genders.forEach((g) => add('gender', g.label, g.count));
  d.downloads.forEach((s) => { add(`storeReport.${s.platform}`, 'status', s.status); add(`storeReport.${s.platform}`, 'firstTimeDownloads', s.firstTimeDownloads); add(`storeReport.${s.platform}`, 'redownloads', s.redownloads); add(`storeReport.${s.platform}`, 'coveredFrom', s.coveredFrom); add(`storeReport.${s.platform}`, 'coveredTo', s.coveredTo); });
  downloadText(`ludi-aggregate-${d.days}d-${d.generatedAt.slice(0, 10)}.csv`, L.join('\n') + '\n');
}

function Importer({ onDone }: { onDone: () => void }) {
  const mut = useImportStoreDownloads();
  const [platform, setPlatform] = useState<StoreDownloadImportPlatform>('apple');
  const [label, setLabel] = useState('');
  const [tz, setTz] = useState('');
  const [text, setText] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const parsed = useMemo(() => (text.trim() ? parseStoreCsv(text) : null), [text]);
  const tzOk = isValidTimeZone(tz.trim());
  const labelOk = label.trim().length >= 1 && label.trim().length <= 100;
  const ready = !!parsed && parsed.errors.length === 0 && parsed.rows.length > 0 && tzOk && labelOk && confirm && !mut.isPending;

  async function readFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 64 * 1024) { setResult({ ok: false, text: 'File is too large for a 90-day daily summary.' }); return; }
    setText(await f.text()); setResult(null);
  }
  async function submit() {
    if (!parsed || !ready) return;
    setResult(null);
    try {
      const r = await mut.mutateAsync({ data: { platform, sourceLabel: label.trim(), reportTimeZone: tz.trim(), confirmOfficialReport: true, rows: parsed.rows } });
      setResult({ ok: true, text: `Imported ${r.importedDays} day${r.importedDays === 1 ? '' : 's'} for ${platform === 'apple' ? 'App Store' : 'Google Play'}. Existing days were replaced.` });
      setText(''); setConfirm(false); onDone();
    } catch (e) {
      const s = status(e);
      setResult({ ok: false, text: s === 403 || s === 401 ? 'Import refused: owner access is required.' : s === 400 || s === 422 ? `The server rejected this import${serverMsg(e) ? `: ${serverMsg(e)}` : '. Check dates and counts. Each store keeps the report time zone from its first import; a different time zone is refused.'}` : 'Import failed. Nothing was changed; try again.' });
    }
  }

  return (
    <section className="ad-card" data-testid="card-import">
      <h2>Import store report totals <small>max {MAX_ROWS} days</small></h2>
      <p className="ad-note" style={{ marginTop: 0 }}>Copy daily totals from an official App Store Connect or Google Play Console report into the template. Dates are the report's own calendar days; future dates (after today in UTC) are rejected. The time zone is stored as a label describing the report, not used to shift dates, and is fixed per store after its first import. Re-importing a day replaces it. The file stays in this browser; only the validated rows are sent.</p>
      <div className="grid gap-3 mt-3 md:grid-cols-3">
        <label className="ad-field">Store<select value={platform} onChange={(e) => setPlatform(e.target.value as StoreDownloadImportPlatform)} data-testid="select-import-platform"><option value="apple">Apple App Store</option><option value="google">Google Play</option></select></label>
        <label className="ad-field">Source label<input type="text" maxLength={100} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="App Units report, March" data-testid="input-source-label" /></label>
        <label className="ad-field">Report time zone (IANA)<input type="text" maxLength={60} value={tz} onChange={(e) => setTz(e.target.value)} placeholder="America/Jamaica" list="ad-tz" data-testid="input-report-tz" />
          <datalist id="ad-tz"><option value="America/Jamaica" /><option value="America/Los_Angeles" /><option value="UTC" /><option value="Europe/London" /></datalist>
          {tz && !tzOk && <span className="text-[#a8281f] font-medium">Not a recognised time zone</span>}</label>
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <label className="ad-btn cursor-pointer"><FileUp size={14} /> Choose CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ''; }} data-testid="input-import-file" /></label>
        <button type="button" className="ad-btn" onClick={() => downloadText('store-downloads-template.csv', STORE_CSV_TEMPLATE)} data-testid="button-download-template"><Download size={14} /> Template</button>
      </div>
      <label className="ad-field mt-3">Or paste CSV<textarea value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} placeholder={STORE_CSV_TEMPLATE} data-testid="textarea-import-csv" /></label>
      {parsed && parsed.errors.length > 0 && <div className="ad-err mt-3" role="alert" data-testid="status-import-errors"><b>{parsed.errors.length} problem{parsed.errors.length === 1 ? '' : 's'} to fix:</b><ul>{parsed.errors.map((e, i) => <li key={i}>{e}</li>)}</ul></div>}
      {parsed && parsed.errors.length === 0 && parsed.rows.length > 0 && (
        <div className="mt-3" data-testid="preview-import">
          <p className="ad-note">Preview: {parsed.rows.length} days, {parsed.rows[0].date} to {parsed.rows[parsed.rows.length - 1].date}. Totals {nf.format(parsed.rows.reduce((a, r) => a + r.firstTimeDownloads, 0))} first-time, {nf.format(parsed.rows.reduce((a, r) => a + r.redownloads, 0))} redownloads.</p>
          <div className="ad-scroll" style={{ maxHeight: 200 }}><table className="ad-table"><thead><tr><th>Date</th><th className="num">First-time</th><th className="num">Redownloads</th></tr></thead>
            <tbody>{parsed.rows.map((r) => <tr key={r.date}><td>{r.date}</td><td className="num">{r.firstTimeDownloads}</td><td className="num">{r.redownloads}</td></tr>)}</tbody></table></div>
        </div>
      )}
      <label className="ad-check mt-3"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} data-testid="checkbox-confirm-official" /><span>These totals were copied from an official store report for this app. They count store downloads, not installs or active players.</span></label>
      <div className="mt-3"><button type="button" className="ad-btn solid" disabled={!ready} onClick={() => void submit()} data-testid="button-submit-import">{mut.isPending ? 'Importing' : 'Import rows'}</button></div>
      {result && <div className={`${result.ok ? 'ad-ok' : 'ad-err'} mt-3`} role={result.ok ? 'status' : 'alert'} data-testid="status-import-result">{result.text}</div>}
    </section>
  );
}

function RankBadge({ rank }: { rank: number }) {
  const cls = rank === 1 ? 'r1' : rank === 2 ? 'r2' : rank === 3 ? 'r3' : '';
  return <span className={`ad-rank ${cls}`}>#{rank}</span>;
}

function PlayerRow({ p, rank }: { p: AdminPlayer; rank?: number }) {
  const consenting = p.usageConsent;
  return (
    <tr data-testid={`row-player-${p.id}`}>
      {rank !== undefined && <td className="num"><RankBadge rank={rank} /></td>}
      <td className="font-bold text-[#1f1a14]">{p.displayName}</td>
      <td>{fmtDate(p.registeredAt)}</td>
      <td>{consenting && p.lastPlayedAt ? fmtDate(p.lastPlayedAt) : <NotCollected />}</td>
      <td className="num">{consenting ? nf.format(p.trackedDays) : <NotCollected />}</td>
      <td className="num">{consenting ? nf.format(p.trackedMoves) : <NotCollected />}</td>
      <td>{p.ageBand ? labelFor(AGE_BANDS, p.ageBand) : <NotCollected />}</td>
      <td>{p.country ? countryName(p.country) : <NotCollected />}</td>
      <td>{p.gender ? labelFor(GENDERS, p.gender) : <NotCollected />}</td>
      <td><span className={consenting ? 'ad-pill' : 'ad-pill off'}>{consenting ? 'Opted in' : 'Off'}</span></td>
    </tr>
  );
}

function PlayerMobileCard({ p, rank }: { p: AdminPlayer; rank?: number }) {
  const consenting = p.usageConsent;
  const profileBits = [
    p.country ? countryName(p.country) : null,
    p.ageBand ? labelFor(AGE_BANDS, p.ageBand) : null,
    p.gender ? labelFor(GENDERS, p.gender) : null,
  ].filter(Boolean);
  return (
    <div className="rounded-xl border border-[#d8cdb0] bg-[#fffdf7] p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {rank !== undefined && <RankBadge rank={rank} />}
          <span className="font-extrabold text-sm text-[#1f1a14] truncate">{p.displayName}</span>
        </div>
        <span className={consenting ? 'ad-pill shrink-0' : 'ad-pill off shrink-0'}>{consenting ? 'Opted in' : 'Off'}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-[#5d5a4c]">
        <span>Joined: <strong className="text-[#1f1a14]">{fmtDate(p.registeredAt)}</strong></span>
        <span>Last played: <strong className="text-[#1f1a14]">{consenting && p.lastPlayedAt ? fmtDate(p.lastPlayedAt) : '—'}</strong></span>
        <span>Days active: <strong className="font-mono text-[#156a4b]">{consenting ? nf.format(p.trackedDays) : '—'}</strong></span>
        <span>Moves: <strong className="font-mono text-[#156a4b]">{consenting ? nf.format(p.trackedMoves) : '—'}</strong></span>
      </div>
      {profileBits.length > 0 && (
        <p className="text-[11.5px] text-[#6d6754] border-t border-[#ece2c8] pt-1.5">{profileBits.join(' · ')}</p>
      )}
    </div>
  );
}

const HEAD = ['Player', 'Registered', 'Last played', 'Days', 'Moves', 'Age range', 'Country', 'Gender', 'Usage'];

function Directory({ userId, interval, onAccessDenied }: { userId: string; interval: number; onAccessDenied: () => void }) {
  const [offset, setOffset] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'opted-in' | 'profile'>('all');
  const params = { offset };
  const q = useListAdminPlayers(params, { query: { queryKey: [...getListAdminPlayersQueryKey(params), userId], staleTime: FIVE_MIN, refetchOnWindowFocus: false, refetchInterval: interval || false, retry: false, placeholderData: (p) => p } });
  useEffect(() => {
    if (status(q.error) === 401 || status(q.error) === 403) onAccessDenied();
  }, [q.error, onAccessDenied]);
  if (q.isLoading) return <div className="ad-skel mt-4" style={{ height: 200 }} />;
  if (q.isError) return <div className="ad-err mt-4" role="alert">Could not load the account directory. <button type="button" className="ad-btn ml-2" onClick={() => void q.refetch()} data-testid="button-retry-directory">Retry</button></div>;
  const d = q.data!;
  const needle = search.trim().toLowerCase();
  const visiblePlayers = d.players.filter((p) => {
    if (filter === 'opted-in' && !p.usageConsent) return false;
    if (filter === 'profile' && !p.ageBand && !p.country && !p.gender) return false;
    if (!needle) return true;
    const country = p.country ? countryName(p.country).toLowerCase() : '';
    return p.displayName.toLowerCase().includes(needle) || country.includes(needle);
  });
  return (
    <div className="ad-grid">
      <section className="ad-card" data-testid="card-frequent">
        <h2>Most frequent players <small>all time, opted-in adults only</small></h2>
        {d.frequentPlayers.length === 0 ? <p className="ad-note">No adult has opted in to usage activity yet.</p> : (
          <>
            <div className="space-y-2 md:hidden">
              {d.frequentPlayers.map((p, i) => <PlayerMobileCard key={p.id} p={p} rank={i + 1} />)}
            </div>
            <div className="hidden md:block ad-scroll"><table className="ad-table"><thead><tr><th className="num">#</th>{HEAD.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{d.frequentPlayers.map((p, i) => <PlayerRow key={p.id} p={p} rank={i + 1} />)}</tbody></table></div>
          </>
        )}
      </section>
      <section className="ad-card" data-testid="card-directory">
        <h2>Account directory <small>{d.total === 0 ? '0' : `${d.offset + 1} to ${Math.min(d.offset + d.players.length, d.total)}`} of {nf.format(d.total)}</small></h2>
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter this page by name or country…"
            aria-label="Filter players on this page"
            className="min-h-[38px] flex-1 min-w-[180px] rounded-xl border-2 border-[#c9bfa2] bg-[#fffdf7] px-3 text-sm"
          />
          <div className="ad-chip-grid" role="group" aria-label="Filter accounts">
            {([['all', 'All'], ['opted-in', 'Opted in'], ['profile', 'With profile']] as const).map(([key, label]) => (
              <button key={key} type="button" className="ad-chip" aria-pressed={filter === key} onClick={() => setFilter(key)}>{label}</button>
            ))}
          </div>
        </div>
        {visiblePlayers.length === 0 ? <p className="ad-note">{d.players.length === 0 ? 'No registered accounts yet.' : 'No accounts on this page match your filter.'}</p> : (
          <div style={{ opacity: q.isPlaceholderData ? 0.55 : 1 }}>
            <div className="space-y-2 md:hidden">
              {visiblePlayers.map((p) => <PlayerMobileCard key={p.id} p={p} />)}
            </div>
            <div className="hidden md:block ad-scroll"><table className="ad-table"><thead><tr>{HEAD.map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{visiblePlayers.map((p) => <PlayerRow key={p.id} p={p} />)}</tbody></table></div>
          </div>
        )}
        <div className="flex gap-2 mt-3">
          <button type="button" className="ad-btn" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - d.limit))} data-testid="button-directory-prev">Previous</button>
          <button type="button" className="ad-btn" disabled={d.offset + d.players.length >= d.total} onClick={() => setOffset(d.offset + d.limit)} data-testid="button-directory-next">Next</button>
        </div>
        <p className="ad-note">Dashes (—) mean the player has not shared that field. Profile fields come only from players' own answers; activity only from adults who opted in.</p>
      </section>
    </div>
  );
}

function Dashboard({ userId }: { userId: string }) {
  const qc = useQueryClient();
  const [revoked, setRevoked] = useState(false);
  const [days, setDays] = useState<GetAdminAnalyticsDays>(30);
  const [interval, setIntervalMs] = useState(0);
  const access = useGetAdminAnalyticsAccess({ query: { queryKey: [...getGetAdminAnalyticsAccessQueryKey(), userId], gcTime: 0, staleTime: 0, retry: false, refetchOnWindowFocus: false } });
  const allowed = access.isSuccess && !access.isFetching && access.data.canRead === true;
  const params = { days };
  const a = useGetAdminAnalytics(params, { query: { queryKey: [...getGetAdminAnalyticsQueryKey(params), userId], enabled: allowed, staleTime: FIVE_MIN, refetchOnWindowFocus: false, refetchInterval: interval || false, retry: false } });
  if (revoked || status(a.error) === 401 || status(a.error) === 403) return <Locked id="revoked" title="Administrator access must be checked again">
    <p>Private reports and exports are hidden because a request was refused.</p>
    <button type="button" className="ad-btn" onClick={() => window.location.reload()}>Reload and check access</button>
  </Locked>;

  if (access.isLoading || (access.isFetching && !access.isSuccess)) return <div className="grid gap-3" role="status" data-testid="status-admin-checking"><div className="ad-skel" /><div className="ad-skel" style={{ height: 220 }} /></div>;
  if (access.isError) return <Locked id="access-error" title="Could not check owner access"><button type="button" className="fb-btn mt-3" onClick={() => void access.refetch()} data-testid="button-retry-admin-access">Retry</button></Locked>;
  if (!access.data?.configured) return <Locked id="unconfigured" title="Analytics not set up"><p>The owner account has not been configured on the server.</p></Locked>;
  if (!allowed) return <Locked id="denied" title="This dashboard is private"><p>Only the owner's verified account can view analytics.</p></Locked>;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: getGetAdminAnalyticsQueryKey() });
    void qc.invalidateQueries({ queryKey: getListAdminPlayersQueryKey() });
  };
  const d = a.data;
  const st = status(a.error);

  return (
    <>
      <div className="ad-ctrl mb-4" data-testid="controls-admin">
        <div className="ad-seg" role="group" aria-label="Date range">{([7, 30, 90] as const).map((n) => <button key={n} type="button" aria-pressed={days === n} onClick={() => setDays(n)} data-testid={`button-range-${n}`}>{n} days</button>)}</div>
        <button type="button" className="ad-btn" onClick={refresh} disabled={a.isFetching} data-testid="button-refresh"><RefreshCw size={14} className={a.isFetching ? 'animate-spin' : ''} /> Refresh</button>
        <select className="ad-sel" value={interval} onChange={(e) => setIntervalMs(Number(e.target.value))} aria-label="Auto-refresh" data-testid="select-auto-refresh">{INTERVALS.map((o) => <option key={o.ms} value={o.ms}>{o.label}</option>)}</select>
        <button type="button" className="ad-btn" disabled={!d} onClick={() => d && exportCsv(d)} data-testid="button-export-csv"><Download size={14} /> Aggregate CSV</button>
        {d && <span className="ad-note" style={{ marginTop: 0 }} data-testid="text-generated-at">Updated {fmtDateTime(d.generatedAt)}</span>}
      </div>

      {a.isLoading ? <div className="grid gap-3"><div className="ad-skel" /><div className="ad-skel" style={{ height: 220 }} /></div>
        : a.isError ? <div className="ad-err" role="alert" data-testid="status-analytics-error">{st === 401 || st === 403 ? 'Owner access was refused for this request.' : 'Could not load metrics.'} <button type="button" className="ad-btn ml-2" onClick={() => void a.refetch()} data-testid="button-retry-analytics">Retry</button></div>
        : d && (<>
          <div data-testid="kpis">
            <div className="ad-live-strip" aria-label="Live activity">
              <div className="ad-live-item">
                <b data-testid="kpi-online">{d.onlineHumans}</b>
                <span><span className="inline-block h-2 w-2 rounded-full bg-[#4ade80]" aria-hidden="true" /> Online now</span>
                <small>seated humans at tables (last 2 min)</small>
              </div>
              <div className="ad-live-item">
                <b data-testid="kpi-playing">{d.playingHumans}</b>
                <span>Playing now</span>
                <small>{d.activeTables} active table{d.activeTables === 1 ? '' : 's'}</small>
              </div>
              <div className="ad-live-item">
                <b data-testid="kpi-accounts">{d.accountsTotal === null ? '--' : nf.format(d.accountsTotal)}</b>
                <span>Total accounts</span>
                <small>{d.accountsTotal === null ? 'provider unavailable' : 'registered players'}</small>
              </div>
            </div>

            <p className="ad-band-title">Growth &amp; active adults (opted-in)</p>
            <div className="ad-kpis">
              <div className="ad-kpi"><b>{nf.format(d.dailyAdults)}</b><span>Daily adults</span><small>moved today</small></div>
              <div className="ad-kpi"><b>{nf.format(d.weeklyAdults)}</b><span>Weekly adults</span><small>last 7 days</small></div>
              <div className="ad-kpi"><b>{nf.format(d.monthlyAdults)}</b><span>Monthly adults</span><small>last 30 days</small></div>
              <div className="ad-kpi"><b data-testid="kpi-returning-adults">{nf.format(d.returningAdults)}</b><span>Returning adults</span><small>active 2+ days in range</small></div>
            </div>

            <p className="ad-band-title">Games &amp; engagement (last {d.days} days)</p>
            <div className="ad-kpis">
              <div className="ad-kpi"><b>{nf.format(d.gamesStarted)}</b><span>Games started</span><small>Ludi + Draughts</small></div>
              <div className="ad-kpi"><b>{nf.format(d.gamesFinished)}</b><span>Games finished</span><small>completed rounds</small></div>
              <div className="ad-kpi"><b data-testid="kpi-completion-rate">{d.completionRate === null ? '--' : `${d.completionRate.toFixed(1)}%`}</b><span>Completion rate</span><small>started games that finished</small></div>
              <div className="ad-kpi"><b>{d.averageGameMinutes === null ? '--' : `${d.averageGameMinutes.toFixed(1)}m`}</b><span>Avg length</span><small>finished games</small></div>
              <div className="ad-kpi"><b data-testid="kpi-inactive-games">{nf.format(d.inactiveGames)}</b><span>Inactive games</span><small>unfinished, 24h quiet</small></div>
            </div>

            {d.byGame && (
              <>
                <p className="ad-band-title">By game: Jamaican Ludi vs Jamaican Draughts</p>
                <div className="grid gap-3 md:grid-cols-2 mb-3" data-testid="card-by-game">
                  <div className="rounded-2xl border-2 border-[#0f8a43]/35 bg-[#f2fbf5] p-4" data-testid="card-by-game-ludi">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-[#0f8a43]">Jamaican Ludi</span>
                      <span className="font-mono text-xs text-[#163b30]/75">
                        {d.byGame.ludi.completionRate === null ? '--' : `${d.byGame.ludi.completionRate.toFixed(1)}% finished`}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div><b className="block font-display text-xl text-[#163b30]">{nf.format(d.byGame.ludi.gamesStarted)}</b><span className="text-[11px] text-[#5d5a4c]">Started</span></div>
                      <div><b className="block font-display text-xl text-[#163b30]">{nf.format(d.byGame.ludi.gamesFinished)}</b><span className="text-[11px] text-[#5d5a4c]">Finished</span></div>
                      <div><b className="block font-display text-xl text-[#163b30]">{d.byGame.ludi.averageGameMinutes === null ? '--' : `${d.byGame.ludi.averageGameMinutes.toFixed(1)}m`}</b><span className="text-[11px] text-[#5d5a4c]">Avg time</span></div>
                      <div><b className="block font-display text-xl text-[#163b30]">{nf.format(d.byGame.ludi.inactiveGames)}</b><span className="text-[11px] text-[#5d5a4c]">Inactive</span></div>
                    </div>
                  </div>
                  <div className="rounded-2xl border-2 border-[#d4a017]/55 bg-[#fffaf0] p-4" data-testid="card-by-game-draughts">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <span className="text-xs font-extrabold uppercase tracking-wider text-[#7c5600]">Jamaican Draughts</span>
                      <span className="font-mono text-xs text-[#163b30]/75">
                        {d.byGame.draughts.completionRate === null ? '--' : `${d.byGame.draughts.completionRate.toFixed(1)}% finished`}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div><b className="block font-display text-xl text-[#163b30]">{nf.format(d.byGame.draughts.gamesStarted)}</b><span className="text-[11px] text-[#5d5a4c]">Started</span></div>
                      <div><b className="block font-display text-xl text-[#163b30]">{nf.format(d.byGame.draughts.gamesFinished)}</b><span className="text-[11px] text-[#5d5a4c]">Finished</span></div>
                      <div><b className="block font-display text-xl text-[#163b30]">{d.byGame.draughts.averageGameMinutes === null ? '--' : `${d.byGame.draughts.averageGameMinutes.toFixed(1)}m`}</b><span className="text-[11px] text-[#5d5a4c]">Avg time</span></div>
                      <div><b className="block font-display text-xl text-[#163b30]">{nf.format(d.byGame.draughts.inactiveGames)}</b><span className="text-[11px] text-[#5d5a4c]">Inactive</span></div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
          <p className="ad-note">Tracking since {fmtDate(d.trackingSince)}. All counts are estimates; a person on several devices may count more than once. Online means seated at a table, not every open app. Adult activity counts only adults who opted in; it is not total players. Starts and finishes are independent counts.</p>
          <div className="ad-grid two">
            <Trend data={d} />
            <section className="ad-card" data-testid="card-store">
              <h2>Store downloads <small>official report totals</small></h2>
              <table className="ad-table"><thead><tr><th>Store</th><th className="num">First-time</th><th className="num">Redownloads</th><th>Coverage</th></tr></thead>
                <tbody>{d.downloads.map((s) => (
                  <tr key={s.platform} data-testid={`row-store-${s.platform}`}><td>{s.platform === 'apple' ? 'App Store' : 'Google Play'}</td>
                    {s.status === 'not_connected' ? <td colSpan={3}><span className="ad-pill off">Not connected · No report imported</span></td> : <>
                      <td className="num">{s.firstTimeDownloads === null ? '--' : nf.format(s.firstTimeDownloads)}</td><td className="num">{s.redownloads === null ? '--' : nf.format(s.redownloads)}</td>
                      <td className="text-[12.5px]">{s.coveredDays} reported days in this period{s.coveredFrom && s.coveredTo && <div className="ad-muted">All reports: {s.coveredFrom} to {s.coveredTo}</div>}{s.lastImportedAt && <div className="ad-muted">imported {fmtDate(s.lastImportedAt)}</div>}</td></>}
                  </tr>))}</tbody></table>
              {d.downloads.map((s) => <div key={s.platform} className="mt-3" data-testid={`store-connection-${s.platform}`}>
                <b>{s.platform === 'apple' ? 'Apple' : 'Google'}: {({ not_connected: 'Not connected', manual_only: 'Manual imports', scheduled: 'Scheduled', waiting: 'Waiting for reports', error: 'Import error', disabled: 'Automatic imports disabled' })[s.connectionStatus]}</b>
                <p className="ad-note" role={s.connectionStatus === 'error' ? 'alert' : undefined}>{s.connectionMessage}</p>
                {s.lastAttemptAt && <p className="ad-note">Last check: {fmtDate(s.lastAttemptAt)}{s.nextAttemptAt ? ` · Next check: ${fmtDate(s.nextAttemptAt)}` : ''}</p>}
                {s.sourceLabel && <p className="ad-note">Latest import: {s.sourceLabel} · {s.importMethod === 'apple_api' ? 'Apple API' : 'Manual'} · {s.reportTimeZone}{s.sourceReportId && <><br /><span className="break-all">{s.sourceReportId}</span></>}</p>}
              </div>)}
              <p className="ad-note">Downloads, not installs or players. Missing report days, including gaps inside the coverage dates, are unknown, not zero. Apple dates stay in Pacific time; they are not shifted into Jamaica time. TestFlight is excluded.</p>
            </section>
          </div>
          <div className="ad-grid three">
            <Groups title="Age ranges" id="age" rows={d.ageGroups} label={(s) => labelFor(AGE_BANDS, s)} />
            <Groups title="Countries" id="countries" rows={d.countries} label={(s) => countryName(s)} />
            <Groups title="Gender" id="genders" rows={d.genders} label={(s) => labelFor(GENDERS, s)} />
          </div>
        </>)}
      <div className="ad-grid"><Importer onDone={() => void qc.invalidateQueries({ queryKey: getGetAdminAnalyticsQueryKey() })} /></div>
      <Directory userId={userId} interval={interval} onAccessDenied={() => setRevoked(true)} />
    </>
  );
}

export default function AdminAnalyticsPage() {
  const account = useAccount();
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="ad-wrap" data-testid="page-admin-analytics">
        <div className="ad-head"><div><p className="ad-kicker">Owner only</p><h1 className="ad-title">The Scorebook</h1>
          <p className="ad-sub">How the family table is doing. Aggregates hide small groups; personal details appear only when players chose to share them.</p></div></div>
        {account.kind === 'signed-in' ? <Dashboard key={account.userId} userId={account.userId} />
          : account.kind === 'loading' ? <div className="ad-skel" role="status" aria-label="Checking account" />
          : <Locked id={account.kind === 'signed-out' ? 'signed-out' : 'auth-unavailable'} title={account.kind === 'signed-out' ? 'Sign in as the owner' : 'Accounts are not reachable'}><p>This page is private.</p></Locked>}
      </main>
    </div>
  );
}
