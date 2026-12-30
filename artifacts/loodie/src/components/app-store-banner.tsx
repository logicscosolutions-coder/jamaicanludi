import { useGetRelease, getGetReleaseQueryKey } from '@workspace/api-client-react';
import { isHttpsUrl } from '@/components/release-shell';

/** Shown only once a real store listing is configured. */
export function AppStoreBanner() {
  const release = useGetRelease({ query: { queryKey: getGetReleaseQueryKey(), staleTime: 60_000, retry: 1 } });
  const url = isHttpsUrl(release.data?.iosUrl, ['apps.apple.com']);
  if (!url) return null;
  return <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-2 px-3 py-2 text-sm font-bold text-[#163b30]">
    <span>Jamaican Ludi is on iPhone.</span>
    <a href={url} target="_blank" rel="noopener noreferrer" data-testid="link-home-app-store"
      className="inline-flex min-h-11 items-center rounded-full bg-[#163b30] px-4 py-2 text-[#fff6e6]">Download on the App Store</a>
  </div>;
}
