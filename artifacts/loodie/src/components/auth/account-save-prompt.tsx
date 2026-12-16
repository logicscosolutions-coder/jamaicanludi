import { Link } from 'wouter';
import { ShieldCheck, Sparkles } from 'lucide-react';
import { signInHref } from '@/components/auth/clerk-config';
import { useAccount } from '@/hooks/use-account';

interface AccountSavePromptProps {
  variant: 'entry' | 'post-game';
  className?: string;
}

/**
 * Non-blocking sign-in / account creation prompt for signed-out players.
 * Never blocks guest play; hidden when signed in or when auth is unavailable.
 */
export function AccountSavePrompt({ variant, className = '' }: AccountSavePromptProps) {
  const account = useAccount();
  if (account.kind !== 'signed-out') return null;

  if (variant === 'post-game') {
    return (
      <section
        aria-label="Save future games"
        data-testid="prompt-post-game-account"
        className={`mt-3 rounded-2xl border border-[#cfe0d3] bg-[#f4fbf6] p-4 text-[#163b30] ${className}`}
      >
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#156a4b] text-[#fffdf5]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold leading-snug text-[#142622]">
              Want to save your next game?
            </p>
            <p className="mt-0.5 text-xs leading-relaxed text-[#37534a]">
              Create a free account to keep your wins, streaks, and unfinished tables across phones and browsers.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Link
                href={signInHref('sign-up')}
                data-testid="link-post-game-sign-up"
                className="inline-flex items-center justify-center rounded-xl bg-[#156a4b] px-3.5 py-1.5 text-xs font-extrabold text-[#fffdf5] shadow-[0_3px_0_#0e5038] hover:bg-[#125a3f] transition-colors"
              >
                Create free account
              </Link>
              <Link
                href={signInHref('sign-in')}
                data-testid="link-post-game-sign-in"
                className="inline-flex items-center justify-center rounded-xl border border-[#156a4b]/35 bg-[#fffdf5] px-3.5 py-1.5 text-xs font-extrabold text-[#156a4b] hover:bg-[#eef9f1] transition-colors"
              >
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div
      role="note"
      data-testid="prompt-entry-account"
      className={`rounded-2xl border border-[#cfe0d3] bg-[#f4fbf6] px-3.5 py-2.5 text-[#163b30] ${className}`}
    >
      <div className="flex items-start gap-2.5">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#156a4b]" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-xs leading-snug text-[#37534a]">
            <strong className="font-extrabold text-[#142622]">Save your seat &amp; game history.</strong>{' '}
            Sign in before sitting down so your seat stays yours across devices and counts on your record. Guest play still works below.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={signInHref('sign-in')}
              data-testid="link-entry-sign-in"
              className="inline-flex items-center justify-center rounded-lg bg-[#156a4b] px-3 py-1 text-xs font-extrabold text-[#fffdf5] hover:bg-[#125a3f] transition-colors"
            >
              Sign in
            </Link>
            <Link
              href={signInHref('sign-up')}
              data-testid="link-entry-sign-up"
              className="inline-flex items-center justify-center rounded-lg border border-[#156a4b]/35 bg-[#fffdf5] px-3 py-1 text-xs font-extrabold text-[#156a4b] hover:bg-[#eef9f1] transition-colors"
            >
              Create free account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
