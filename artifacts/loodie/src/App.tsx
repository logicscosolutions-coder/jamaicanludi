import { lazy, Suspense, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Show } from '@clerk/react';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import Home from '@/pages/home';
import RoomPage from '@/pages/room';
import { hasConfirmedUnder18 } from '@/pages/profile';
import { readPractice, readRooms } from '@/lib/saved-games';
import { getGetMyProfileQueryKey, useGetMyProfile } from '@workspace/api-client-react';
import { FeedbackFoldout } from '@/components/feedback-foldout';
import { AdConsentBanner } from '@/components/ads/consent-banner';
import { RouteSeo } from '@/components/route-seo';
import { ClerkProviderWithRoutes } from '@/components/auth/clerk-shell';
import { basePath } from '@/components/auth/clerk-config';
import { useAccount } from '@/hooks/use-account';
import { Redirect, Route, Switch, useLocation, Router as WouterRouter } from 'wouter';
import '@/account.css';
import '@/feedback.css';
import '@/release.css';
import '@/admin.css';

// Lazy-load secondary pages so Home and Invite Room pages stay lean on mobile data.
const NotFound = lazy(() => import('@/pages/not-found'));
const RulesPage = lazy(() => import('@/pages/rules'));
const DemoPage = lazy(() => import('@/pages/demo'));
const UserPortal = lazy(() => import('@/pages/user-portal'));
const MyRecordPage = lazy(() => import('@/pages/my-record'));
const AccomplishmentsPage = lazy(() => import('@/pages/accomplishments'));
const FeedbackInboxPage = lazy(() => import('@/pages/feedback-inbox'));
const DownloadPage = lazy(() => import('@/pages/download'));
const PrivacyPage = lazy(() => import('@/pages/privacy'));
const SupportPage = lazy(() => import('@/pages/support'));
const DeleteAccountPage = lazy(() => import('@/pages/delete-account'));
const ProfilePage = lazy(() => import('@/pages/profile'));
const LeaderboardPage = lazy(() => import('@/pages/leaderboard'));
const DraftAccomplishmentsPage = lazy(() => import('@/pages/draft-accomplishments'));
const DraftLeaderboardPage = lazy(() => import('@/pages/draft-leaderboard'));
const AdminAnalyticsPage = lazy(() => import('@/pages/admin-analytics'));
const QuickMatchPage = lazy(() => import('@/pages/quick-match'));
const AdminQuickMatchPage = lazy(() => import('@/pages/admin-quick-match'));
const DraftHubPage = lazy(() => import('@/pages/draft').then((m) => ({ default: m.DraftHubPage })));
const DraftRoomPage = lazy(() => import('@/pages/draft').then((m) => ({ default: m.DraftRoomPage })));
const DraftSoloPage = lazy(() => import('@/pages/draft').then((m) => ({ default: m.DraftSoloPage })));
const SignInPage = lazy(() => import('@/pages/auth').then((m) => ({ default: m.SignInPage })));
const SignUpPage = lazy(() => import('@/pages/auth').then((m) => ({ default: m.SignUpPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      gcTime: 5 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteLoading() {
  return (
    <div className="min-h-[40vh] grid place-items-center p-8 text-sm font-semibold text-[#4a625b]" role="status">
      Loading Jamaican Ludi…
    </div>
  );
}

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
      <RouteSeo />
      <Suspense fallback={<RouteLoading />}>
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
      </Suspense>
      <FeedbackSlot />
      <AdConsentBanner />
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
