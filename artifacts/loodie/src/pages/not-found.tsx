import { Link } from 'wouter';
import { SiteHeader } from '@/components/site-header';

export default function NotFound() {
  return (
    <div className="min-h-[100dvh]">
      <SiteHeader />
      <main className="max-w-md mx-auto px-4 text-center py-20 rise">
        <p className="font-display text-[7rem] leading-none text-[#d9342b]">404</p>
        <h1 className="font-display text-3xl mt-2">This square not on the board.</h1>
        <p className="mt-3 text-foreground/70">The page you followed went off the track. Head back and roll again.</p>
        <Link href="/" className="sticker btn-press inline-flex mt-8 rounded-xl bg-[#0f8a43] text-[#fff6e6] px-5 py-3 font-bold" data-testid="link-404-home">
          Back to the table
        </Link>
      </main>
    </div>
  );
}
