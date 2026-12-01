import { useUser } from '@clerk/react';
import { Link } from 'wouter';
import { ArrowUpRight, Trophy } from 'lucide-react';
import Home from '@/pages/home';

export default function UserPortal() {
  const { user } = useUser();
  const name = user?.firstName || user?.username || 'friend';
  const hub = (
    <Link href="/my-record" className="ac-hub" data-testid="link-hub-record">
      <span className="ac-hub-icon" aria-hidden="true"><Trophy size={18} /></span>
      <span className="ac-hub-copy">
        <strong data-testid="text-hub-greeting">Welcome back, {name}.</strong>
        <span>New rooms you create or join are credited to your account. Open My Record for your verified results.</span>
      </span>
      <ArrowUpRight size={17} aria-hidden="true" />
    </Link>
  );
  return <div data-testid="page-user-portal"><Home hub={hub} /></div>;
}
