import { Link } from 'wouter';
import { Smartphone } from 'lucide-react';

export function OpenMobileRoom({ code }: { code: string }) {
  if (!/^[A-Z0-9]{6}$/.test(code)) return null;
  return <aside className="my-3 rounded-xl border border-[#d9e0d4] bg-[#fffdf5] p-4" aria-label="Open this room in the mobile app">
    <p className="text-sm font-semibold">Already have Jamaican Ludi installed?</p>
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <a href={`jamaicanludi://room/${code}`} className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-[#156a4b] px-4 py-3 text-sm font-bold text-white" data-testid="link-open-mobile-room">
        <Smartphone className="h-4 w-4" aria-hidden="true" />Open this room in the app
      </a>
      <Link href="/download" className="text-sm font-semibold underline">Check app availability</Link>
    </div>
    <p className="mt-2 text-xs leading-relaxed text-[#587069]">Not installed? Stay here and play in your browser. Opening the app does not transfer an existing browser seat; its original device and account still protect it.</p>
  </aside>;
}
