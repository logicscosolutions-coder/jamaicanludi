import { publishableKeyFromHost } from '@clerk/react/internal';
import { shadcn } from '@clerk/themes';

// REQUIRED — copy verbatim. Resolves the key from window.location.hostname so the
// same build serves multiple Clerk custom domains.
export const clerkPubKey = publishableKeyFromHost(
  window.location.hostname,
  import.meta.env.VITE_CLERK_PUBLISHABLE_KEY,
);

// REQUIRED — copy verbatim. Empty in dev, auto-set in prod.
export const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;

export const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

// Clerk passes full paths to routerPush/routerReplace, but wouter's
// setLocation prepends the base — strip it to avoid doubling.
export function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || '/'
    : path;
}

/** Sign-in link that brings the player back to where they were. */
export function signInHref(kind: 'sign-in' | 'sign-up' = 'sign-in') {
  const back = typeof window !== 'undefined' ? window.location.href : '';
  return `/${kind}${back ? `?redirect_url=${encodeURIComponent(back)}` : ''}`;
}

const ink = '#142622';
const muted = '#4a625b';

export const clerkAppearance = {
  theme: shadcn,
  cssLayerName: 'clerk',
  options: {
    logoPlacement: 'inside' as const,
    logoLinkUrl: basePath || '/',
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: '#156a4b',
    colorForeground: ink,
    colorMutedForeground: muted,
    colorDanger: '#9e1f18',
    colorBackground: '#fffdf5',
    colorInput: '#f8f6ec',
    colorInputForeground: ink,
    colorNeutral: ink,
    fontFamily: "'Bricolage Grotesque', sans-serif",
    borderRadius: '12px',
  },
  elements: {
    rootBox: { width: '100%', minWidth: 0, maxWidth: '100%', display: 'flex', justifyContent: 'center' },
    cardBox: { background: '#fffdf5', borderRadius: '22px', width: '440px', maxWidth: '100%', overflow: 'hidden', border: '1px solid #d9e0d4', boxShadow: '0 6px 0 #d9e0d4, 0 30px 60px -30px rgba(20,38,34,.35)' },
    card: { boxShadow: 'none', border: 0, background: 'transparent', borderRadius: 0 },
    footer: { boxShadow: 'none', border: 0, background: '#f4f2e9', borderRadius: 0 },
    headerTitle: { color: ink, fontWeight: 800, letterSpacing: '-.03em', fontSize: '24px' },
    headerSubtitle: { color: muted },
    socialButtonsBlockButtonText: { color: ink, fontWeight: 700 },
    formFieldLabel: { color: ink, fontWeight: 700 },
    footerActionLink: { color: '#156a4b', fontWeight: 800 },
    footerActionText: { color: muted },
    dividerText: { color: muted },
    identityPreviewEditButton: { color: '#156a4b' },
    formFieldSuccessText: { color: '#156a4b' },
    alertText: { color: '#6b1a14' },
    logoBox: { height: '52px', justifyContent: 'center' },
    logoImage: { height: '52px', width: '52px' },
    socialButtonsBlockButton: { border: '1px solid #c9d3c6', background: '#fffdf5' },
    formButtonPrimary: { background: '#156a4b', color: '#fffdf5', fontWeight: 800, boxShadow: '0 4px 0 #0e5038', textTransform: 'none' as const },
    formFieldInput: { background: '#f8f6ec', color: ink, border: '1px solid #c9d3c6' },
    footerAction: { justifyContent: 'center' },
    dividerLine: { background: '#d9e0d4' },
    alert: { background: '#fdebe5', border: '1px solid #edc3b8' },
    otpCodeFieldInput: { border: '1px solid #9fb2a6', color: ink },
    formFieldRow: { marginBottom: '4px' },
    main: { gap: '18px' },
  },
};

export const clerkLocalization = {
  signIn: {
    start: {
      title: 'Back to the table',
      subtitle: 'Sign in to keep your Ludi record',
    },
  },
  signUp: {
    start: {
      title: 'Save your seat in the story',
      subtitle: 'An account keeps your verified results across devices',
    },
  },
};
