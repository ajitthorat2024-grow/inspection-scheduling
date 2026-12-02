"use client";

import { useState } from "react";
import { HelpCircle, Loader2 } from "lucide-react";

interface Explanation {
  text: string;
  model: string;
  createdAt: string;
}

/**
 * "Why?" — asks the read-only Explanation Agent about one saved decision, only
 * when the supervisor clicks. A decision explained before returns its saved
 * explanation without another model call.
 */
export function WhyButton({ runId, inspectionNo, question }: { runId: string; inspectionNo: string; question: string }) {
  const [explanation, setExplanation] = useState<Explanation | null>(null);
  const [cached, setCached] = useState(false);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    setOpen((o) => !o);
    if (explanation || loading) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/p2/runs/${encodeURIComponent(runId)}/explanations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inspectionNo }),
      });
      const body = (await response.json().catch(() => ({}))) as { explanation?: Explanation; cached?: boolean; error?: string };
      if (!response.ok || !body.explanation) throw new Error(body.error ?? `Request failed (${response.status}).`);
      setExplanation(body.explanation);
      setCached(body.cached === true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={ask}
        aria-expanded={open}
        aria-label={question}
        title={question}
        className="inline-flex items-center gap-1 text-metadata font-semibold text-primary hover:underline"
      >
        {loading ? <Loader2 size={12} className="animate-spin" /> : <HelpCircle size={12} />}
        Why?
      </button>
      {open && (explanation || error) && (
        <div role="note" className="mt-1 rounded-md border border-border bg-surface-subtle p-2 text-metadata text-text-primary">
          {error ? (
            <p className="text-danger">{error}</p>
          ) : (
            explanation && (
              <>
                <p className="whitespace-pre-line">{explanation.text}</p>
                <p className="mt-1 text-text-muted">
                  Explanation Agent · {explanation.model} · {cached ? "saved explanation" : "new"} · read-only; does not change the schedule
                </p>
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}
