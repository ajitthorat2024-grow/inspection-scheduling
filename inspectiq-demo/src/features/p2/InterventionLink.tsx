import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { INTERVENTION_PAGE_ENABLED } from "@/features/p2/interventions";

/** "Intervention Required" with the active item count, linking to the queue for this proposal. */
export function InterventionLink({ active, date, runId }: { active: number; date: string; runId: string }) {
  if (!INTERVENTION_PAGE_ENABLED) return null;
  return (
    <Link
      href={`/p2/interventions?${new URLSearchParams({ date, run: runId }).toString()}`}
      data-testid="intervention-link"
      className={`inline-flex h-9 items-center gap-2 self-start rounded-lg border px-3 text-[13px] font-semibold shadow-sm ${
        active > 0 ? "border-danger/50 bg-danger-bg text-danger" : "border-border bg-surface text-text-primary"
      }`}
    >
      <AlertTriangle size={15} />
      Intervention Required
      <span className={`min-w-[24px] rounded-full px-1.5 text-center text-[12px] font-bold ${active > 0 ? "bg-danger text-white" : "bg-success-bg text-success"}`}>{active}</span>
    </Link>
  );
}
