import { type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Show } from '@clerk/react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import Home from '@/pages/home';
import RoomPage from '@/pages/room';
import RulesPage from '@/pages/rules';
import DemoPage from '@/pages/demo';
import UserPortal from '@/pages/user-portal';
import MyRecordPage from '@/pages/my-record';
import AccomplishmentsPage from '@/pages/accomplishments';
import FeedbackInboxPage from '@/pages/feedback-inbox';
import DownloadPage from '@/pages/download';
import PrivacyPage from '@/pages/privacy';
import SupportPage from '@/pages/support';
import DeleteAccountPage from '@/pages/delete-account';
import ProfilePage, { hasConfirmedUnder18 } from '@/pages/profile';
import { readPractice, readRooms } from '@/lib/saved-games';
import { getGetMyProfileQueryKey, useGetMyProfile } from '@workspace/api-client-react';
import LeaderboardPage from '@/pages/leaderboard';
import DraftAccomplishmentsPage from '@/pages/draft-accomplishments';
import DraftLeaderboardPage from '@/pages/draft-leaderboard';
import AdminAnalyticsPage from '@/pages/admin-analytics';
import QuickMatchPage from '@/pages/quick-match';
import AdminQuickMatchPage from '@/pages/admin-quick-match';
import { DraftHubPage, DraftRoomPage, DraftSoloPage } from '@/pages/draft';
import { FeedbackFoldout } from '@/components/feedback-foldout';
import { SignInPage, SignUpPage } from '@/pages/auth';
import { ClerkProviderWithRoutes } from '@/components/auth/clerk-shell';
import { basePath } from '@/components/auth/clerk-config';
import { useAccount } from '@/hooks/use-account';
import { Redirect, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import '@/account.css';
import '@/feedback.css';
import '@/release.css';
import '@/admin.css';

const queryClient = new QueryClient();

/** Public landing for guests (also while auth loads or is unavailable); signed-in players go to their hub. */
function HomeRedirect() {
  const account = useAccount();
  if (account.kind === 'signed-in') return <Redirect to="/user-portal" />;
  return <Home />;
}

const PROFILE_PROMPTED_PREFIX = 'loodie:profile-prompted:';

function hasPromptedProfileThisSession(userId: string): boolean {
  try {
    return window.sessionStorage.getItem(`${PROFILE_PROMPTED_PREFIX}${userId}`) === '1';
  } catch {
    return false;
  }
}

function markPromptedProfileThisSession(userId: string) {
  try {
    window.sessionStorage.setItem(`${PROFILE_PROMPTED_PREFIX}${userId}`, '1');
  } catch { /* ignore storage restrictions */ }
}

function hasSavedGameToResume(): boolean {
  if (readRooms().codes.length > 0) return true;
  const practice = readPractice();
  return practice.kind === 'saved' && practice.game.status !== 'finished';
}

function SignedInPortalGate({ userId }: { userId: string }) {
  const under18 = hasConfirmedUnder18(userId);
  const profile = useGetMyProfile({
    query: {
      queryKey: [...getGetMyProfileQueryKey(), userId],
      enabled: !under18,
      staleTime: 60_000,
      retry: 0,
      refetchOnWindowFocus: false,
    },
  });
  const needsProfile = !under18 && Boolean(profile.data && !profile.data.profileConsent);
  if (needsProfile && !hasSavedGameToResume() && !hasPromptedProfileThisSession(userId)) {
    markPromptedProfileThisSession(userId);
    return <Redirect to="/profile?setup=1" />;
  }
  return <UserPortal needsProfileSetup={needsProfile} />;
}

function UserPortalRoute() {
  const account = useAccount();
  if (account.kind === 'loading' || account.kind === 'unavailable') {
    return <Home hub={<p role="status" className="ac-deck">{account.kind === 'loading'
      ? 'Checking your account. Guest rooms and practice remain available.'
      : 'Accounts are not reachable right now. You can still play as a guest.'}</p>} />;
  }
  return (
    <>
      <Show when="signed-in">{account.kind === 'signed-in' ? <SignedInPortalGate userId={account.userId} /> : <UserPortal />}</Show>
      <Show when="signed-out"><Redirect to="/" /></Show>
    </>
  );
}

function Router() {
  return (
    <RoutedErrorBoundary>
      <Switch>
        <Route path="/" component={HomeRedirect} />
        <Route path="/user-portal" component={UserPortalRoute} />
        <Route path="/my-record" component={MyRecordPage} />
        <Route path="/accomplishments" component={AccomplishmentsPage} />
        <Route path="/sign-in/*?" component={SignInPage} />
        <Route path="/sign-up/*?" component={SignUpPage} />
        <Route path="/room/:code" component={RoomPage} />
        <Route path="/feedback-inbox" component={FeedbackInboxPage} />
        <Route path="/leaderboard" component={LeaderboardPage} />
        <Route path="/rules" component={RulesPage} />
        <Route path="/demo" component={DemoPage} />
        <Route path="/download" component={DownloadPage} />
        <Route path="/privacy" component={PrivacyPage} />
        <Route path="/support" component={SupportPage} />
        <Route path="/delete-account" component={DeleteAccountPage} />
        <Route path="/profile" component={ProfilePage} />
        <Route path="/admin/analytics" component={AdminAnalyticsPage} />
        <Route path="/quick-match" component={QuickMatchPage} />
        <Route path="/admin/quick-match" component={AdminQuickMatchPage} />
        <Route path="/draft" component={DraftHubPage} />
        <Route path="/draft/solo" component={DraftSoloPage} />
        <Route path="/draft/accomplishments" component={DraftAccomplishmentsPage} />
        <Route path="/draft/leaderboard" component={DraftLeaderboardPage} />
        <Route path="/draft/:code" component={DraftRoomPage} />
        <Route component={NotFound} />
      </Switch>
      <FeedbackSlot />
    </RoutedErrorBoundary>
  );
}

/** Optional feedback foldout in normal flow below game/home content; never overlays the board. */
function FeedbackSlot() {
  const [location] = useLocation();
  const show = location === '/' || location === '/user-portal' || location === '/demo' || location.startsWith('/room/');
  return show ? <FeedbackFoldout /> : null;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>;
}

function App() {
  return (
    <div className="jl-modern"><QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={basePath}>
          <ClerkProviderWithRoutes>
            <Router />
          </ClerkProviderWithRoutes>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider></div>
  );
}

export default App;
