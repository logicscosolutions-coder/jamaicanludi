import { Award, X } from "lucide-react";
import type { MilestoneAnnouncement } from "@workspace/api-client-react";

export function MilestoneNotice({ awards, dismiss }: { awards: MilestoneAnnouncement[]; dismiss: () => void }) {
  if (!awards.length) return null;
  return <section data-testid="milestone-notice" className="mt-3 flex items-center gap-3 rounded-xl border border-primary/30 bg-card px-3 py-2 text-foreground">
    <Award className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
    <div className="min-w-0 flex-1" role="status" aria-live="polite" aria-atomic="true">
      <p className="text-sm font-bold">{awards.length === 1 ? 'Milestone earned' : `${awards.length} milestones earned`}</p>
      <p className="text-sm">{awards.map(a => a.title).join(' · ')}</p>
    </div>
    <button type="button" aria-label="Dismiss milestone acknowledgement" data-testid="dismiss-milestone" onClick={dismiss}
      className="grid min-h-11 min-w-11 shrink-0 place-items-center rounded-lg focus-visible:outline focus-visible:outline-2">
      <X size={18} aria-hidden="true" />
    </button>
  </section>;
}
