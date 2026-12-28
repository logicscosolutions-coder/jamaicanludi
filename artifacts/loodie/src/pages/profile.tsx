import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { RefreshCw, Trash2 } from 'lucide-react';
import {
  useGetMyProfile, getGetMyProfileQueryKey, useUpdateMyProfile, useDeleteMyProfile,
  type PlayerProfile, type PlayerProfileInput,
} from '@workspace/api-client-react';
import { SiteHeader } from '@/components/site-header';
import { JoinOnce } from '@/components/join-once';
import { ContinueGames } from '@/components/continue-games';
import { ProfileGameplayStats } from '@/components/player-history-panel';
import { useAccount } from '@/hooks/use-account';
import { signInHref } from '@/components/auth/clerk-config';
import { AGE_BANDS, GENDERS, countryName, countryOptions, labelFor } from '@/lib/profile-options';

type Draft = { ageBand: string; country: string; gender: string; profileConsent: boolean; usageConsent: boolean };
const EMPTY: Draft = { ageBand: '', country: '', gender: '', profileConsent: false, usageConsent: true };

export const UNDER_18_STORAGE_PREFIX = 'loodie:profile-under18:';

export function hasConfirmedUnder18(userId: string): boolean {
  try {
    return window.localStorage.getItem(`${UNDER_18_STORAGE_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

function markConfirmedUnder18(userId: string, confirmed: boolean) {
  try {
    if (confirmed) window.localStorage.setItem(`${UNDER_18_STORAGE_PREFIX}${userId}`, '1');
    else window.localStorage.removeItem(`${UNDER_18_STORAGE_PREFIX}${userId}`);
  } catch { /* ignore storage restrictions */ }
}

function errMsg(e: unknown): string {
  const s = (e as { status?: number } | null)?.status;
  if (s === 401) return 'Your session ended. Sign in again to continue.';
  if (s === 400 || s === 422) return 'The server rejected these answers. Check each field and try again.';
  return 'Could not reach the server. Your answers are still here; try again.';
}

function ProfileForm({ userId }: { userId: string }) {
  const [, navigate] = useLocation();
  const isSetupPrompt = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('setup') === '1';
  const qc = useQueryClient();
  const key = [...getGetMyProfileQueryKey(), userId] as const;
  const profile = useGetMyProfile({ query: { queryKey: key, retry: 1, refetchOnWindowFocus: false } });
  const update = useUpdateMyProfile();
  const remove = useDeleteMyProfile();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [adult, setAdult] = useState<'unknown' | 'yes' | 'no'>(() => (hasConfirmedUnder18(userId) ? 'no' : 'unknown'));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const initFor = useRef<string | null>(null);

  useEffect(() => {
    const d = profile.data;
    if (!d || initFor.current === userId) return;
    initFor.current = userId;
    if (d.profileConsent) {
      setAdult('yes');
      setDraft({ ageBand: d.ageBand ?? '', country: d.country ?? '', gender: d.gender ?? '', profileConsent: false, usageConsent: d.usageConsent });
    }
  }, [profile.data, userId]);

  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const confirmed: PlayerProfile | undefined = profile.data;
  const canSubmit = Boolean(draft.ageBand && draft.profileConsent);

  async function save() {
    setMsg(null);
    if (!canSubmit) return;
    const body: PlayerProfileInput = {
      ageBand: draft.ageBand as PlayerProfileInput['ageBand'],
      country: draft.country || null,
      gender: (draft.gender || null) as PlayerProfileInput['gender'],
      profileConsent: true,
      usageConsent: draft.usageConsent,
    };
    try {
      const saved = await update.mutateAsync({ data: body });
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData(key, saved);
      markConfirmedUnder18(userId, false);
      set({ profileConsent: false });
      if (isSetupPrompt) {
        navigate('/user-portal');
        return;
      }
      setMsg({ ok: true, text: 'Saved. Your stats profile is all set.' });
    } catch (e) { setMsg({ ok: false, text: errMsg(e) }); }
  }

  async function del() {
    setMsg(null);
    if (!window.confirm('Remove your profile answers and usage stats opt-in? Your games and records stay.')) return;
    try {
      const cleared = await remove.mutateAsync();
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData(key, cleared);
      markConfirmedUnder18(userId, false);
      setDraft(EMPTY); setAdult('unknown');
      setMsg({ ok: true, text: 'Removed. Profile answers and usage stats opt-in are cleared.' });
    } catch (e) { setMsg({ ok: false, text: errMsg(e) }); }
  }

  const allCountries = countryOptions();
  const pinnedCodes = ['JM', 'US', 'GB', 'CA'];
  const pinnedCountries = pinnedCodes
    .map((code) => allCountries.find((c) => c.code === code))
    .filter((c): c is { code: string; name: string } => Boolean(c));
  const otherCountries = allCountries.filter((c) => !pinnedCodes.includes(c.code));

  return (
    <div className="grid gap-4">
      <ProfileGameplayStats userId={userId} />

      <section className="ad-card" data-testid="card-confirmed-profile">
        <h2>What we have on file <small>{confirmed?.updatedAt ? `updated ${new Date(confirmed.updatedAt).toLocaleDateString()}` : ''}</small></h2>
        {profile.isLoading ? <div className="ad-skel" style={{ height: 60 }} /> : profile.isError ? (
          <div className="ad-err" role="alert" data-testid="status-profile-error">Could not load your saved answers. You can still remove them below.
            <div className="mt-2"><button type="button" className="ad-btn" onClick={() => void profile.refetch()} data-testid="button-retry-profile"><RefreshCw size={14} /> Retry</button></div></div>
        ) : confirmed && confirmed.profileConsent ? (
          <table className="ad-table"><tbody>
            <tr><td>Age range</td><td data-testid="text-saved-age">{labelFor(AGE_BANDS, confirmed.ageBand)}</td></tr>
            <tr><td>Country or region</td><td data-testid="text-saved-country">{countryName(confirmed.country)}</td></tr>
            <tr><td>Gender</td><td data-testid="text-saved-gender">{labelFor(GENDERS, confirmed.gender)}</td></tr>
            <tr><td>Usage activity</td><td data-testid="text-saved-usage">{confirmed.usageConsent ? 'Shared with the owner' : 'Not collected'}</td></tr>
          </tbody></table>
        ) : <p className="ad-note" data-testid="text-no-profile">Nothing saved. Playing never requires these answers.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className="ad-btn danger" onClick={() => void del()} disabled={remove.isPending} data-testid="button-remove-profile"><Trash2 size={14} /> {remove.isPending ? 'Removing' : 'Remove my answers'}</button>
        </div>
      </section>

      {msg && <div className={msg.ok ? 'ad-ok' : 'ad-err'} role={msg.ok ? 'status' : 'alert'} data-testid="status-profile-message">{msg.text}</div>}

      {adult !== 'no' && profile.isSuccess && !profile.data.profileConsent ? (
        <JoinOnce
          onUnder18={() => { markConfirmedUnder18(userId, true); setAdult('no'); if (isSetupPrompt) navigate('/user-portal'); }}
          onDone={async saved => {
            await qc.cancelQueries({ queryKey: key });
            qc.setQueryData(key, saved);
            setAdult('yes');
            setDraft({ ageBand: saved.ageBand ?? '', country: saved.country ?? '', gender: saved.gender ?? '', profileConsent: false, usageConsent: saved.usageConsent });
            if (isSetupPrompt || !window.location.search) navigate('/user-portal');
          }}
        />
      ) : adult === 'unknown' ? (
        <section className="ad-card" data-testid="card-age-gate">
          <h2>Are you 18 or older?</h2>
          <p className="ad-note">Adult players complete a quick stats profile after sign-in. Players under 18 go straight to the table without sharing profile data.</p>
          <div className="pf-gate">
            <button type="button" onClick={() => setAdult('yes')} data-testid="button-adult-yes">Yes, I am 18 or older</button>
            <button
              type="button"
              onClick={() => {
                markConfirmedUnder18(userId, true);
                setAdult('no');
                if (isSetupPrompt) navigate('/user-portal');
              }}
              data-testid="button-adult-no"
            >
              No, I am under 18
            </button>
          </div>
        </section>
      ) : adult === 'no' ? (
        <section className="ad-card" data-testid="card-under-18">
          <h2>You&apos;re all set to play</h2>
          <p className="ad-note">We do not collect profile or usage stats from players under 18. Nothing has been saved about your age.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/user-portal" className="ad-btn solid" data-testid="link-play-under18">Continue to the table</Link>
            <button
              type="button"
              className="ad-btn"
              onClick={() => {
                markConfirmedUnder18(userId, false);
                setAdult('unknown');
              }}
            >
              Change answer
            </button>
          </div>
        </section>
      ) : (
        <form className="ad-card grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }} data-testid="form-profile">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2>Quick adult profile (18+) <small>optional · 10 seconds</small></h2>
            {isSetupPrompt && (
              <Link href="/user-portal" className="text-xs font-bold text-[#4a625b] underline hover:text-[#142622]" data-testid="link-skip-profile-setup">
                Skip for now →
              </Link>
            )}
          </div>
          <p className="ad-note" style={{ marginTop: -8 }}>
            Help us see where the Jamaican Ludi family plays and unlock your personal activity stats. Country and gender are optional — share only what you like.
          </p>

          <div className="ad-field">
            <span>Age range <span className="text-[#9e1f18]">*</span></span>
            <div className="ad-chip-grid" role="group" aria-label="Choose your age range">
              {AGE_BANDS.map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  className="ad-chip"
                  aria-pressed={draft.ageBand === v}
                  onClick={() => set({ ageBand: v })}
                >
                  {l}
                </button>
              ))}
            </div>
            <select className="sr-only" aria-label="Age range" value={draft.ageBand} onChange={(e) => set({ ageBand: e.target.value })} required data-testid="select-age-band">
              <option value="">Choose an age range</option>
              {AGE_BANDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>

          <label className="ad-field">Country or region <span className="font-normal text-[#6d6754]">(optional)</span>
            <select value={draft.country} onChange={(e) => set({ country: e.target.value })} data-testid="select-country">
              <option value="">Prefer not to share</option>
              <optgroup label="Popular">
                {pinnedCountries.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
              </optgroup>
              <optgroup label="All countries & regions">
                {otherCountries.map((c) => <option key={c.code} value={c.code}>{c.name} ({c.code})</option>)}
              </optgroup>
            </select>
          </label>

          <div className="ad-field">
            <span>Gender <span className="font-normal text-[#6d6754]">(optional)</span></span>
            <div className="ad-chip-grid" role="group" aria-label="Choose gender (optional)">
              {GENDERS.map(([v, l]) => (
                <button
                  key={v}
                  type="button"
                  className="ad-chip"
                  aria-pressed={draft.gender === v}
                  onClick={() => set({ gender: draft.gender === v ? '' : v })}
                >
                  {l}
                </button>
              ))}
            </div>
            <select className="sr-only" aria-label="Gender" value={draft.gender} onChange={(e) => set({ gender: e.target.value })} data-testid="select-gender">
              <option value="">Prefer not to share</option>
              {GENDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>

          <label className="ad-check"><input type="checkbox" checked={draft.usageConsent} onChange={(e) => set({ usageConsent: e.target.checked })} data-testid="checkbox-usage-consent" />
            <span>Track my gameplay activity (days played, move counts, last played) for my stats and anonymous community totals.</span></label>
          <label className="ad-check"><input type="checkbox" checked={draft.profileConsent} onChange={(e) => set({ profileConsent: e.target.checked })} required data-testid="checkbox-profile-consent" />
            <span>I confirm I am 18 or older and agree to share the optional answers above with the Jamaican Ludi owner. I can edit or remove them here any time.</span></label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className="ad-btn solid" disabled={!canSubmit || update.isPending} data-testid="button-save-profile">{update.isPending ? 'Saving' : isSetupPrompt ? 'Save & go to table' : 'Save profile'}</button>
            {isSetupPrompt && (
              <Link href="/user-portal" className="ad-btn">
                Skip for now
              </Link>
            )}
          </div>
          <p className="ad-note">Playing Jamaican Ludi never requires these answers. You can change or clear them any time.</p>
        </form>
      )}
    </div>
  );
}

export default function ProfilePage() {
  const account = useAccount();
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="pf-wrap" data-testid="page-profile">
        <div className="pf-flag" aria-hidden="true" />
        <p className="ad-kicker">Player profile &amp; stats</p>
        <h1 className="ad-title">Player profile</h1>
        <p className="ad-sub mb-5">View your Ludi and Draughts stats, head-to-head opponents, and complete your adult stats profile.</p>
        <ContinueGames />
        {account.kind === 'signed-in' ? <ProfileForm key={account.userId} userId={account.userId} />
          : account.kind === 'signed-out' ? <div className="ib-panel"><h2>Sign in to manage your profile</h2><p className="mt-2"><Link href={signInHref()} className="ad-btn solid" data-testid="link-profile-sign-in">Sign in</Link></p></div>
          : account.kind === 'loading' ? <div className="ad-skel" role="status" aria-label="Checking account" />
          : <div className="ad-err" role="alert">Accounts are not reachable right now. Guest play still works.</div>}
      </main>
    </div>
  );
}
