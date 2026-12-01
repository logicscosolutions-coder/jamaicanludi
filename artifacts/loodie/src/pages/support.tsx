import { Link } from 'wouter';
import { Mail, RefreshCw } from 'lucide-react';
import { useGetRelease, getGetReleaseQueryKey } from '@workspace/api-client-react';
import { ReleaseShell } from '@/components/release-shell';

export function useSupportEmail() {
  const q = useGetRelease({ query: { queryKey: getGetReleaseQueryKey(), staleTime: 60_000 } });
  const raw = q.data?.supportEmail ?? null;
  const email = raw && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw) ? raw : null;
  return { email, isLoading: q.isLoading, isError: q.isError, refetch: q.refetch };
}

export function SupportContact() {
  const { email, isLoading, isError, refetch } = useSupportEmail();
  if (isLoading) return <div className="rl-skel" style={{ height: 48, maxWidth: 320 }} aria-label="Loading contact" />;
  if (isError) return <div className="rl-row"><span className="rl-err" role="alert">Contact details could not load.</span><button type="button" className="rl-btn rl-btn-ghost" onClick={() => refetch()} data-testid="button-retry-support"><RefreshCw size={15} aria-hidden="true" />Try again</button></div>;
  if (!email) return <p className="rl-note">A public support address has not been published yet.</p>;
  return <a className="rl-btn" href={`mailto:${email}`} data-testid="link-support-email"><Mail size={16} aria-hidden="true" />{email}</a>;
}

export default function SupportPage() {
  return (
    <ReleaseShell eyebrow="Support" title={<>Stuck on a <span>six?</span></>} deck="Questions about rooms, accounts or the app. Write to us and include your device and what happened.">
      <section className="rl-card" aria-labelledby="c-h">
        <h2 id="c-h">Contact</h2>
        <p>Do not send passwords, room invite links you want kept private, or other sensitive details.</p>
        <SupportContact />
      </section>
      <section className="rl-card">
        <h2>Quick answers</h2>
        <h3>How do the rules work?</h3>
        <p>See the <Link href="/rules" className="rl-link">rules guide</Link>, or try a practice game in the <Link href="/demo" className="rl-link">demo</Link>.</p>
        <h3>Where is the app?</h3>
        <p>Store availability is on the <Link href="/download" className="rl-link">download page</Link>.</p>
        <h3>How do I delete my account?</h3>
        <p>Follow the <Link href="/delete-account" className="rl-link">account deletion page</Link>. Read the <Link href="/privacy" className="rl-link">privacy notice</Link> for what is kept.</p>
      </section>
    </ReleaseShell>
  );
}
