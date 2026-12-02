import type { ReactNode } from "react";
import type { P2SourceSummary } from "@/server/p2/repository";

interface P2WorkspaceScreenProps {
  summary: P2SourceSummary | null;
  /** Date / proposal picker. */
  picker?: ReactNode;
  /** Source / scope / scheduled / clarification / capacity-exception cards. */
  scopeCards?: ReactNode;
  /** Outcome cards for the selected proposal. */
  outcome?: ReactNode;
}

export function P2WorkspaceScreen({ summary, picker, scopeCards, outcome }: P2WorkspaceScreenProps) {
  return (
    <div className="mx-auto flex max-w-[1280px] flex-col gap-5">
      <h1 className="text-page-title text-text-primary">Supervisor Dashboard</h1>

      {picker}
      {scopeCards}
      {outcome}

      {!summary && (
          <section className="rounded-lg border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
            <h2 className="text-section-title text-text-primary">Source data not imported</h2>
            <p className="mt-2 text-body text-text-secondary">
              Place the workbook in the repository <code>data/</code> folder, then run{" "}
              <code className="rounded bg-neutral-bg px-1">npm run p2:import</code> in <code>inspectiq-demo/</code>.
            </p>
          </section>
      )}
    </div>
  );
}
