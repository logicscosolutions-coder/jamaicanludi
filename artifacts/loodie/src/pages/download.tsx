import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Download, ExternalLink, RefreshCw } from 'lucide-react';
import { useGetRelease, getGetReleaseQueryKey } from '@workspace/api-client-react';
import { ReleaseShell, isHttpsUrl } from '@/components/release-shell';

function appleReviewUrl(url: string) {
  const u = new URL(url);
  u.searchParams.set('action', 'write-review');
  return u.toString();
}

function StoreCard({ name, url, note }: { name: string; url: string | null; note: string }) {
  return (
    <div className="rl-store" data-pending={url ? undefined : ''} data-testid={`card-store-${name.toLowerCase().replace(/\s/g, '-')}`}>
      <div className="rl-store-head"><strong>{name}</strong><span className="rl-tag">{url ? 'Available' : 'Not yet listed'}</span></div>
      <p style={{ margin: 0, fontSize: 14, color: '#4f665d' }}>{url ? note : 'This listing is not published yet. There is no store link to follow until it is.'}</p>
      {url
        ? <a className="rl-btn" href={url} target="_blank" rel="noopener noreferrer" data-testid={`link-store-${name.toLowerCase().replace(/\s/g, '-')}`}>Open {name} <ExternalLink size={15} aria-hidden="true" /></a>
        : <button type="button" className="rl-btn" disabled aria-disabled="true">Unavailable</button>}
    </div>
  );
}

function QrBlock({ url }: { url: string }) {
  const [png, setPng] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setFailed(false);
    QRCode.toDataURL(url, { width: 640, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#142622', light: '#fbf7e8' } })
      .then(d => { if (live) setPng(d); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [url]);
  return (
    <div className="rl-qr">
      {png ? <img className="rl-qr-img" src={png} alt={`QR code linking to ${url}`} data-testid="img-download-qr" />
        : failed ? <div className="rl-err">The QR code could not be drawn. The link below still works.</div>
        : <div className="rl-qr-img rl-skel" aria-label="Drawing QR code" />}
      <div>
        <h2>Scan for download options</h2>
        <p>Point a phone camera here. It opens <a className="rl-link" href={url} target="_blank" rel="noopener noreferrer" data-testid="link-download-url" style={{ color: '#f2bd54' }}>{url}</a></p>
        <div className="rl-row">
          {png && <a className="rl-btn rl-btn-gold" href={png} download="jamaican-ludi-download-qr.png" data-testid="button-download-qr"><Download size={16} aria-hidden="true" />Save QR as PNG</a>}
        </div>
      </div>
    </div>
  );
}

export default function DownloadPage() {
  const release = useGetRelease({ query: { queryKey: getGetReleaseQueryKey(), staleTime: 60_000 } });
  const data = release.data;
  const ios = isHttpsUrl(data?.iosUrl, ['apps.apple.com']);
  const android = isHttpsUrl(data?.androidUrl, ['play.google.com']);
  const download = isHttpsUrl(data?.downloadUrl);

  return (
    <ReleaseShell eyebrow="Get the app" title={<>Take your corner <span>with you.</span></>}
      deck="Jamaican Ludi on your phone, with the same rules and private rooms. You can always keep playing right here in the browser.">
      {release.isLoading ? (
        <div className="rl-grid" aria-busy="true"><div className="rl-skel" style={{ height: 170 }} /><div className="rl-skel" style={{ height: 170 }} /></div>
      ) : release.isError ? (
        <div className="rl-card"><div className="rl-err" role="alert">Store details could not load right now.</div>
          <div className="rl-row" style={{ marginTop: 12 }}><button type="button" className="rl-btn rl-btn-ghost" onClick={() => release.refetch()} data-testid="button-retry-release"><RefreshCw size={15} aria-hidden="true" />Try again</button></div></div>
      ) : (
        <>
          <div className="rl-grid">
            <StoreCard name="App Store" url={ios} note="For iPhone." />
            <StoreCard name="Google Play" url={android} note="For Android phones and tablets." />
          </div>
          <section className="rl-card rl-dark" aria-labelledby="qr-h">
            {download ? <QrBlock url={download} /> : (
              <div id="qr-h"><h2>QR code coming with the release</h2>
                <p>A download QR code appears here once a public download page is published. Until then there is nothing to scan, so none is shown.</p></div>
            )}
          </section>
          <section className="rl-card" aria-labelledby="rev-h">
            <h2 id="rev-h">Two ways to tell us how it plays</h2>
            <p>Both are optional, and neither comes with rewards. Pick whichever suits you, or neither.</p>
            <h3>Public store review</h3>
            <p>Visible to everyone on the store listing.</p>
            <div className="rl-row">
              {ios ? <a className="rl-btn rl-btn-ghost" href={appleReviewUrl(ios)} target="_blank" rel="noopener noreferrer" data-testid="link-review-apple">Review on the App Store</a> : null}
              {android ? <a className="rl-btn rl-btn-ghost" href={android} target="_blank" rel="noopener noreferrer" data-testid="link-review-google">Review on Google Play</a> : null}
              {!ios && !android && <span className="rl-note">Store reviews open once a listing is published.</span>}
            </div>
            <h3>Private feedback</h3>
            <p>Seen only by the game's maker. Use the feedback panel at the bottom of the home or game screen. Please leave out anything sensitive.</p>
          </section>
        </>
      )}
    </ReleaseShell>
  );
}
