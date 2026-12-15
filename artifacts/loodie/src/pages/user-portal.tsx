import { useUser } from '@clerk/react';
import { Link } from 'wouter';
import { ArrowUpRight, Trophy, UserCheck } from 'lucide-react';
import Home from '@/pages/home';

export default function UserPortal({ needsProfileSetup = false }: { needsProfileSetup?: boolean }) {
  const { user } = useUser();
  const name = user?.firstName || user?.username || 'friend';
  const hub = (
    <div className="space-y-2">
      <Link href="/my-record" className="ac-hub" data-testid="link-hub-record">
        <span className="ac-hub-icon" aria-hidden="true"><Trophy size={18} /></span>
        <span className="ac-hub-copy">
          <strong data-testid="text-hub-greeting">Welcome back, {name}.</strong>
          <span>New rooms you create or join are credited to your account. Open My Record for your verified results.</span>
        </span>
        <ArrowUpRight size={17} aria-hidden="true" />
      </Link>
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
