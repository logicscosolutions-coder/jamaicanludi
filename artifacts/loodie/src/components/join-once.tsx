import { useState } from 'react';
import { Link } from 'wouter';
import { useUser } from '@clerk/react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetLeaderboardQueryKey, getGetMyDraftLeaderboardQueryKey, getGetMyLeaderboardQueryKey,
  useEnrollDraftLeaderboard, useEnrollLeaderboard, useUpdateMyProfile,
  type PlayerProfile, type PlayerProfileInput,
} from '@workspace/api-client-react';
import { AGE_BANDS, GENDERS, countryOptions } from '@/lib/profile-options';

/** One agreement that covers both leaderboards, the profile and play stats. */
export function JoinOnce({ onDone, onUnder18 }: { onDone: (saved: PlayerProfile) => void; onUnder18: () => void }) {
  const { user } = useUser();
  const qc = useQueryClient();
  const ludi = useEnrollLeaderboard();
  const draughts = useEnrollDraftLeaderboard();
  const profile = useUpdateMyProfile();
  const [typed, setTyped] = useState<string | null>(null);
  const [ageBand, setAgeBand] = useState('');
  const [country, setCountry] = useState('');
  const [gender, setGender] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  // Never suggest an email address as a public name.
  const name = typed ?? (user?.firstName || user?.username || '').slice(0, 20);
  const busy = ludi.isPending || draughts.isPending || profile.isPending;
  const ready = name.trim().length >= 2 && !!ageBand && agreed && !busy;

  async function join() {
    if (!ready) return;
    setError('');
    const listing = { alias: name.trim(), adultConfirmed: true, publicSharingConsent: true } as const;
    try {
      // Names first: if one is refused, the player fixes it and agrees again.
      await ludi.mutateAsync({ data: listing });
      await draughts.mutateAsync({ data: listing });
      const saved = await profile.mutateAsync({ data: {
        ageBand: ageBand as PlayerProfileInput['ageBand'], country: country || null,
        gender: (gender || null) as PlayerProfileInput['gender'], profileConsent: true, usageConsent: true,
      } });
      for (const queryKey of [getGetLeaderboardQueryKey(), getGetMyLeaderboardQueryKey(), getGetMyDraftLeaderboardQueryKey()]) {
        void qc.invalidateQueries({ queryKey });
      }
      onDone(saved);
    } catch (e) {
      const status = (e as { status?: number }).status;
      setError(status === 409 ? 'Someone already uses that name. Choose another.'
        : status === 400 ? 'That name was not accepted. Try another.'
        : 'Could not save just now. Please try again.');
    }
  }

  return (
    <form className="ad-card grid gap-3" onSubmit={e => { e.preventDefault(); void join(); }} data-testid="form-profile">
      <h2>One tap and you&apos;re in <small>18+</small></h2>
      <label className="ad-field">Name on the leaderboards
        <input value={name} onChange={e => setTyped(e.target.value)} maxLength={20} autoComplete="off" className="rounded-lg border border-[#163b30]/30 bg-white px-3 py-2 text-base" data-testid="input-join-name" />
      </label>
      <label className="ad-field">Age range
        <select value={ageBand} onChange={e => setAgeBand(e.target.value)} data-testid="select-age-band">
          <option value="">Choose your age range</option>
          {AGE_BANDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="ad-field">Country or region (optional)
        <select value={country} onChange={e => setCountry(e.target.value)} data-testid="select-country">
          <option value="">Prefer not to share</option>
          {countryOptions().map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </label>
      <label className="ad-field">Gender (optional)
        <select value={gender} onChange={e => setGender(e.target.value)} data-testid="select-gender">
          <option value="">Prefer not to share</option>
          {GENDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </label>
      <label className="ad-check">
        <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} data-testid="checkbox-profile-consent" />
        <span>I am 18 or older and I agree to all of this: my name and wins show on the Ludi and Draughts leaderboards, and the game owner can see my answers and play stats. <Link href="/privacy" className="underline">Privacy notice</Link></span>
      </label>
      {error && <p role="alert" className="ad-err">{error}</p>}
      <button type="submit" className="ad-btn solid" disabled={!ready} data-testid="button-save-profile">{busy ? 'Saving' : 'Agree and play'}</button>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <Link href="/user-portal" className="underline" data-testid="link-skip-profile-setup">Not now</Link>
        <button type="button" className="underline" onClick={onUnder18} data-testid="button-adult-no">I am under 18</button>
      </div>
    </form>
  );
}
