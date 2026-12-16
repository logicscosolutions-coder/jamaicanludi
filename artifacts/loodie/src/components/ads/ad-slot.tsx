import { useEffect, useRef } from 'react';
import { useAccount } from '@/hooks/use-account';
import {
  ADSENSE_CLIENT,
  ADSENSE_SLOTS,
  ensureAdSenseScript,
  isAdsConfigured,
  type AdPlacement,
} from '@/lib/ad-consent';

interface AdSlotProps {
  placement: AdPlacement;
  format?: 'banner' | 'rectangle';
  className?: string;
}

/**
 * Policy-safe, fixed-height ad container placed strictly outside live board/dice controls.
 * Renders nothing until VITE_ADSENSE_CLIENT and the placement's slot ID are configured,
 * keeping the UI spotless before ad-network approval.
 */
export function AdSlot({ placement, format = 'banner', className = '' }: AdSlotProps) {
  const account = useAccount();
  const pushedRef = useRef(false);
  const slotId = ADSENSE_SLOTS[placement];
  const userId = account.kind === 'signed-in' ? account.userId : null;

  useEffect(() => {
    if (!isAdsConfigured() || !slotId || pushedRef.current) return;
    ensureAdSenseScript(userId);
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
      pushedRef.current = true;
    } catch {
      // Ad blockers or slow scripts must never break gameplay.
    }
  }, [slotId, userId]);

  if (!isAdsConfigured() || !slotId) return null;

  const minHeightClass = format === 'rectangle' ? 'min-h-[250px]' : 'min-h-[90px]';

  return (
    <aside
      aria-label="Advertisement"
      data-testid={`ad-slot-${placement}`}
      className={`my-4 rounded-2xl border border-[#d9e0d4] bg-[#f8f6ec]/80 px-3 py-2 text-center ${className}`}
    >
      <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-[#4a625b]/75">
        Advertisement
      </p>
      <div className={`w-full overflow-hidden flex items-center justify-center ${minHeightClass}`}>
        <ins
          className="adsbygoogle block w-full"
          style={{ display: 'block' }}
          data-ad-client={ADSENSE_CLIENT}
          data-ad-slot={slotId}
          data-ad-format={format === 'rectangle' ? 'rectangle' : 'horizontal'}
          data-full-width-responsive="true"
        />
      </div>
    </aside>
  );
}
