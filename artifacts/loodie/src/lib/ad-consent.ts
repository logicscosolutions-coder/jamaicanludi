import { hasConfirmedUnder18 } from '@/pages/profile';

export type AdConsentChoice = 'personalized' | 'non-personalized';

const CONSENT_KEY = 'loodie:ad-consent';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>> & { requestNonPersonalizedAds?: number };
  }
}

export const ADSENSE_CLIENT = (import.meta.env.VITE_ADSENSE_CLIENT as string | undefined)?.trim() || 'ca-pub-2420191000271905';

export const ADSENSE_SLOTS = {
  'home-footer': (import.meta.env.VITE_ADSENSE_SLOT_HOME as string | undefined)?.trim() || '',
  rules: (import.meta.env.VITE_ADSENSE_SLOT_RULES as string | undefined)?.trim() || '',
  lobby: (import.meta.env.VITE_ADSENSE_SLOT_LOBBY as string | undefined)?.trim() || '',
  'post-game': (import.meta.env.VITE_ADSENSE_SLOT_POST_GAME as string | undefined)?.trim() || '',
  leaderboard: (import.meta.env.VITE_ADSENSE_SLOT_LEADERBOARD as string | undefined)?.trim() || '',
} as const;

export type AdPlacement = keyof typeof ADSENSE_SLOTS;

export function isAdsConfigured(): boolean {
  return ADSENSE_CLIENT.startsWith('ca-pub-');
}

export function readAdConsent(): AdConsentChoice | null {
  try {
    const val = window.localStorage.getItem(CONSENT_KEY);
    if (val === 'personalized' || val === 'non-personalized') return val;
  } catch { /* ignore storage errors */ }
  return null;
}

export function saveAdConsent(choice: AdConsentChoice): void {
  try {
    window.localStorage.setItem(CONSENT_KEY, choice);
  } catch { /* ignore storage errors */ }
  applyNonPersonalizedFlag(choice === 'non-personalized');
  window.dispatchEvent(new CustomEvent('loodie:ad-consent-change', { detail: choice }));
}

export function shouldForceNonPersonalized(userId?: string | null): boolean {
  if (userId && hasConfirmedUnder18(userId)) return true;
  const saved = readAdConsent();
  return saved !== 'personalized';
}

export function applyNonPersonalizedFlag(nonPersonalized: boolean): void {
  if (typeof window === 'undefined') return;
  window.adsbygoogle = window.adsbygoogle || [];
  window.adsbygoogle.requestNonPersonalizedAds = nonPersonalized ? 1 : 0;
}

let scriptLoaded = false;

/**
 * Loads the Google AdSense script once when VITE_ADSENSE_CLIENT is configured.
 * Always configures non-personalized ads before the first request for younger or non-consenting users.
 */
export function ensureAdSenseScript(userId?: string | null): boolean {
  if (!isAdsConfigured() || typeof document === 'undefined') return false;
  applyNonPersonalizedFlag(shouldForceNonPersonalized(userId));
  if (scriptLoaded) return true;
  const existing = document.querySelector<HTMLScriptElement>('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]');
  if (existing) {
    scriptLoaded = true;
    return true;
  }
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_CLIENT)}`;
  document.head.appendChild(script);
  scriptLoaded = true;
  return true;
}
