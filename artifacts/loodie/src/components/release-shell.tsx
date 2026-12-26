import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { SiteHeader } from '@/components/site-header';

export const RELEASE_LINKS = [
  { href: '/download', label: 'Get the app' },
  { href: '/support', label: 'Support' },
  { href: '/privacy', label: 'Privacy' },
  { href: '/delete-account', label: 'Delete account' },
];

/** Quiet footer row for release pages; safe to place under game surfaces. */
export function ReleaseFooterLinks() {
  return (
    <nav aria-label="App and policy links" className="rl-footlinks">
      {/* Written guides are plain pages outside the app, so these are ordinary links. */}
      <a href={`${import.meta.env.BASE_URL}how-to-play-ludi.html`}>Ludi guide</a>
      <a href={`${import.meta.env.BASE_URL}how-to-play-draughts.html`}>Draughts guide</a>
      <a href={`${import.meta.env.BASE_URL}about.html`}>About</a>
      {RELEASE_LINKS.map(l => (
        <Link key={l.href} href={l.href} data-testid={`link-footer-${l.href.slice(1)}`}>{l.label}</Link>
      ))}
    </nav>
  );
}

export function ReleaseShell({ eyebrow, title, deck, children }: { eyebrow: string; title: ReactNode; deck: ReactNode; children: ReactNode }) {
  return (
    <div className="rl-page">
      <SiteHeader />
      <main className="rl-main">
        <header className="rl-hero">
          <p className="jm-eyebrow">{eyebrow}</p>
          <h1 className="rl-title">{title}</h1>
          <p className="rl-deck">{deck}</p>
        </header>
        {children}
        <div className="rl-back"><Link href="/" className="jm-ghost" data-testid="link-play-browser">Play in your browser</Link></div>
      </main>
      <footer className="rl-footer"><span><strong>Jamaican Ludi</strong> · A private family board game</span><ReleaseFooterLinks /></footer>
    </div>
  );
}

export function isHttpsUrl(raw: string | null | undefined, hosts?: string[]): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return null;
    if (hosts && !hosts.includes(u.hostname)) return null;
    return u.toString();
  } catch { return null; }
}
