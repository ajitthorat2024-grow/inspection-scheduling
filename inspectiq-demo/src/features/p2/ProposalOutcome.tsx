import Link from "next/link";

export function NoProposal({ date, runState, onSchedulePage = false }: { date: string | null; runState?: string | null; onSchedulePage?: boolean }) {
  return (
    <section className="rounded-lg border border-border bg-surface p-6 text-center shadow-[var(--shadow-card)]">
      <h2 className="text-section-title text-text-primary">No finalised proposal to show</h2>
      <p className="mt-2 text-body text-text-secondary">
        {runState === "agent_reviewing" || runState === "preparing_source_data"
          ? "The agent is still preparing this proposal. This screen fills in once the agent finalises it."
          : runState === "error"
            ? `The selected run ended without a proposal. ${onSchedulePage ? "Start a new run above." : "Start a new run on the Schedule page."}`
            : `No proposal exists for ${date ?? "this date"} yet. ${onSchedulePage ? "Use Create proposed schedule above." : "Create one on the Schedule page."}`}
      </p>
      {!onSchedulePage && (
        <Link href="/p2/schedule" className="mt-4 inline-flex h-9 items-center rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover">
          Go to Schedule
        </Link>
      )}
    </section>
  );
}

/** `?date=…&run=…` for links between P2 screens. */
export function viewQuery(date: string | null, runId: string | null | undefined): string {
  const q = new URLSearchParams();
  if (date) q.set("date", date);
  if (runId) q.set("run", runId);
  return q.size ? `?${q.toString()}` : "";
}
