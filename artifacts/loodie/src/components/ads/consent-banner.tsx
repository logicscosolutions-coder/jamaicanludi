import { useEffect, useState } from 'react';
import { Link } from 'wouter';
import { isAdsConfigured, readAdConsent, saveAdConsent, type AdConsentChoice } from '@/lib/ad-consent';

/**
 * Lightweight, non-blocking cookie/ad preference bar.
 * Only shown when ads are configured (VITE_ADSENSE_CLIENT) and the visitor has not chosen yet.
 */
export function AdConsentBanner() {
  const [choice, setChoice] = useState<AdConsentChoice | null>(() => readAdConsent());

  useEffect(() => {
    const onChange = () => setChoice(readAdConsent());
    window.addEventListener('loodie:ad-consent-change', onChange);
    return () => window.removeEventListener('loodie:ad-consent-change', onChange);
  }, []);

  if (!isAdsConfigured() || choice !== null) return null;

  return (
    <div
      role="region"
      aria-label="Advertising preferences"
      data-testid="banner-ad-consent"
      className="fixed bottom-3 left-3 right-3 z-40 mx-auto max-w-2xl rounded-2xl border-2 border-[#163b30] bg-[#fffdf5] p-3.5 shadow-xl sm:flex sm:items-center sm:justify-between sm:gap-4"
    >
      <p className="text-xs leading-relaxed text-[#37534a]">
        <strong className="font-extrabold text-[#142622]">Keep Jamaican Ludi free.</strong>{' '}
        We use optional ads to support the servers. Choose standard ads or non-personalized family-safe ads.{' '}
        <Link href="/privacy" className="font-bold text-[#156a4b] underline">Privacy notice</Link>
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2 sm:mt-0 sm:shrink-0">
        <button
          type="button"
          onClick={() => saveAdConsent('non-personalized')}
          data-testid="button-ad-consent-non-personalized"
          className="rounded-xl border border-[#163b30]/25 bg-[#f8f6ec] px-3 py-1.5 text-xs font-extrabold text-[#163b30] hover:bg-[#eef9f1] cursor-pointer"
        >
          Non-personalized only
        </button>
        <button
          type="button"
          onClick={() => saveAdConsent('personalized')}
          data-testid="button-ad-consent-accept"
          className="rounded-xl bg-[#156a4b] px-3.5 py-1.5 text-xs font-extrabold text-[#fffdf5] hover:bg-[#125a3f] cursor-pointer"
        >
          Accept all
        </button>
      </div>
    </div>
  );
}
