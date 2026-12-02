"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Check, X } from "lucide-react";
import { APPROVAL_BLOCKED_MESSAGE, INTERVENTION_PAGE_ENABLED } from "@/features/p2/interventions";

/**
 * Supervisor approve/reject. Posts to the supervisor-only decision API, which
 * records the review in p2_supervisor_decisions — never Accela, and never
 * something the agent can call.
 */
export function P2DecisionForm({
  runId,
  openInterventions = 0,
  date,
  blockedMessage = null,
}: {
  runId: string;
  openInterventions?: number;
  date?: string;
  /** Why approval is blocked, by category (approvalBlockSummary). */
  blockedMessage?: string | null;
}) {
  // Open Intervention Required items block approval (the server enforces the same rule); rejection stays available.
  const blocked = openInterventions > 0;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function decide(decision: "approved" | "rejected") {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/p2/runs/${encodeURIComponent(runId)}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision, note: note.trim() || null }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status}).`);
      setNote("");
      // Show the result at once. Outside History, drop a proposal pinned in the URL so the page falls back
      // to the current one (after a rejection: the approved schedule) instead of the decided proposal.
      const date = searchParams.get("date");
      if (pathname !== "/p2/history" && searchParams.get("run")) router.replace(date ? `${pathname}?date=${encodeURIComponent(date)}` : pathname);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-label text-text-secondary">
        Supervisor note (optional)
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          className="h-14 w-full rounded-md border border-border-strong bg-surface px-2.5 py-2 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-focus"
        />
      </label>
      {blocked && (
        <p role="alert" className="flex items-start gap-2 rounded-md border border-danger/50 bg-danger-bg px-3 py-2 text-table-cell font-semibold text-danger">
          <AlertTriangle size={15} className="mt-0.5 shrink-0" />
          <span>
            {blockedMessage ?? `${APPROVAL_BLOCKED_MESSAGE} (${openInterventions} open).`}{" "}
            {INTERVENTION_PAGE_ENABLED && (
              <Link href={`/p2/interventions?${new URLSearchParams({ ...(date ? { date } : {}), run: runId }).toString()}`} className="underline">
                Open Intervention Required
              </Link>
            )}
          </span>
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving || blocked}
          hidden={blocked}
          onClick={() => decide("approved")}
          className="flex h-9 items-center gap-2 rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
        >
          <Check size={16} /> Approve proposal
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => decide("rejected")}
          className="flex h-9 items-center gap-2 rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle disabled:opacity-50"
        >
          <X size={16} /> Reject proposal
        </button>
      </div>
      <p className="text-metadata text-text-muted">Records the supervisor&apos;s review in this POC only. It does not update Accela.</p>
      {error && (
        <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-table-cell text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
