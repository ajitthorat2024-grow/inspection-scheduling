"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, Play, RotateCcw, Square, UserX, X } from "lucide-react";
import { Dialog } from "@/components/Dialog";
import { StatusBadge } from "@/components/StatusBadge";
import { P2DecisionForm } from "@/features/p2/P2DecisionForm";
import { ElapsedTimer } from "@/features/p2/ElapsedTimer";
import { runModeLabel, runStateLabel } from "@/features/p2/proposal-view";
import type { P2AbsenceRecoveryStatus, P2ExistingProposal } from "@/server/p2/absence-recovery";
import type { P2KnownInspector } from "@/server/p2/repository";
import type { P2RunSummary } from "@/server/p2/run-summary";
import type { P2AbsenceEntry } from "@/types/p2";

interface P2RunControlsProps {
  date: string | null;
  dates: string[];
  activeRun: P2RunSummary | null;
  absences: P2AbsenceEntry[];
  inspectors: P2KnownInspector[];
  /** Whether an absence recovery can start and what it would reopen (server-computed, storage lookups only). */
  recovery: P2AbsenceRecoveryStatus | null;
  /** In-scope inspections a full initial schedule would plan. */
  inScopeCount: number;
  /** The finalised proposal already saved for the date, if any: then no new initial run is offered by default. */
  existingProposal?: P2ExistingProposal | null;
  /** The most recent run for the date (shown with how long it took once it has finished). */
  lastRun?: P2RunSummary | null;
  /** The pending proposal is an absence recovery whose own panel (with Approve / Reject) is shown below. */
  approvalShownBelow?: boolean;
}

type RunKind = "initial_schedule" | "absence_recovery";

const PRIMARY_BUTTON =
  "flex h-9 items-center gap-2 rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50";
const SECONDARY_BUTTON =
  "flex h-9 items-center gap-2 rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle disabled:opacity-50";
/** The page's main action: large and highlighted. */
const MARK_ABSENT_BUTTON =
  "flex h-12 items-center gap-2.5 rounded-lg bg-warning px-6 text-[15px] font-semibold text-white shadow-md ring-2 ring-warning/30 ring-offset-2 hover:opacity-90 disabled:opacity-50";
const BOX = "rounded-lg border border-border bg-surface p-5";
const BOX_TITLE = "text-[15px] font-semibold text-text-primary";
const FIELD =
  "h-9 w-full rounded-md border border-border-strong bg-surface px-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-focus";
const POLL_MS = 5000;

/** e.g. "Chris Dellinger (DELLIC) is absent on 2026-09-25. No assigned inspections are affected." */
export function describeAbsenceImpact(name: string, id: string, date: string, affected: number, fromUnapprovedProposal: boolean): string {
  const impact = affected === 0 ? "No assigned inspections are affected" : `${affected} assigned inspection${affected === 1 ? " is" : "s are"} affected`;
  return `${name} (${id}) is absent on ${date}. ${impact}${affected > 0 && fromUnapprovedProposal ? " in the current proposal (not yet approved)" : ""}.`;
}

async function send(url: string, init: RequestInit): Promise<Record<string, unknown>> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json" },
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : `Request failed (${response.status}).`);
  return body;
}

/** Workspace actions. They only call the P2 APIs; the agent run itself happens on the server. */
export function P2RunControls({
  date,
  dates,
  activeRun,
  absences,
  inspectors,
  recovery,
  inScopeCount,
  existingProposal = null,
  lastRun = null,
  approvalShownBelow = false,
}: P2RunControlsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [run, setRun] = useState<P2RunSummary | null>(activeRun);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [absentOpen, setAbsentOpen] = useState(false);
  const [confirmInitial, setConfirmInitial] = useState(false);
  const [stopping, setStopping] = useState(false);
  const recoveryReady = recovery?.ready === true;
  // Absences already dealt with by a completed recovery are no longer listed (they stay recorded).
  const handled = new Set((recovery?.absences ?? []).filter((a) => a.handled).map((a) => `${a.inspectorId}|${a.date}`));
  const openRecoveryAbsences = (recovery?.absences ?? []).filter((a) => !a.handled);
  const listedAbsences = absences.filter((a) => !handled.has(`${a.inspectorId}|${a.date}`));
  const affectedCount = recovery?.affectedInspectionNos.length ?? 0;

  const running = run !== null && (run.state === "preparing_source_data" || run.state === "agent_reviewing");

  const poll = useCallback(async () => {
    if (!run || !date) return;
    try {
      const body = await send(`/api/p2/runs?date=${encodeURIComponent(date)}`, {
        method: "GET",
      });
      const latest = (body.runs as P2RunSummary[]).find((r) => r.runId === run.runId) ?? null;
      setRun(latest);
      if (latest && latest.state !== "preparing_source_data" && latest.state !== "agent_reviewing") {
        // Reload the page's data at once: it opens on the current proposal (the one just finished, if it
        // produced one), so the calendar, cards and pending-proposal panel update without a browser refresh.
        router.push(`${pathname}?date=${encodeURIComponent(date)}`);
        router.refresh();
      }
    } catch {
      // Keep polling; a transient failure should not end the progress view.
    }
  }, [run, date, router, pathname]);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(poll, POLL_MS);
    return () => clearInterval(timer);
  }, [running, poll]);

  /** Starts exactly the run the supervisor chose; the mode is always explicit. */
  async function startRun(mode: RunKind) {
    if (!date) return;
    setConfirmInitial(false);
    setBusy(true);
    setError(null);
    try {
      // Re-planning a day that already has a proposal is sent as an explicit request.
      const replan = mode === "initial_schedule" && existingProposal !== null;
      const body = await send("/api/p2/runs", {
        method: "POST",
        body: JSON.stringify(replan ? { date, mode, replan: true } : { date, mode }),
      });
      setRun(body.run as P2RunSummary);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** Supervisor "Stop": halts the running agent; nothing further is processed. */
  async function stopRun() {
    if (!run) return;
    setStopping(true);
    setError(null);
    try {
      const body = await send(`/api/p2/runs/${encodeURIComponent(run.runId)}/stop`, { method: "POST" });
      setRun(body.run as P2RunSummary);
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setStopping(false);
    }
  }

  async function removeAbsence(id: string) {
    setError(null);
    try {
      await send(`/api/p2/absences/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="rounded-xl border border-border bg-surface-subtle p-6 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-page-title text-text-primary">Re-schedule</h2>
          <p className="mt-1.5 max-w-[720px] text-body text-text-secondary">
            Mark an inspector absent, then let the agent re-plan only their affected inspections. Nothing changes until a supervisor approves.
          </p>
        </div>
        <button type="button" className={MARK_ABSENT_BUTTON} onClick={() => setAbsentOpen(true)} disabled={!date}>
          <UserX size={20} strokeWidth={2} />
          Mark inspector absent
        </button>
      </div>

      <div className={`mt-6 grid gap-4 ${existingProposal ? "" : "lg:grid-cols-2"}`}>
        {!existingProposal && (
          <div className={BOX}>
            <h3 className={BOX_TITLE}>Initial schedule</h3>
            <p className="mt-2 text-table-cell text-text-primary">
              Plans all {inScopeCount} in-scope inspections for {date ?? "the selected date"} (a full-day run; several minutes).
            </p>
            <button
              type="button"
              className={`${PRIMARY_BUTTON} mt-4`}
              onClick={() => setConfirmInitial(true)}
              disabled={!date || busy || running || recoveryReady}
            >
              {busy || running ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} strokeWidth={1.75} />}
              Create proposed schedule
            </button>
          </div>
        )}

        <div className={BOX} aria-label="Absence recovery">
          <h3 className={BOX_TITLE}>Absence recovery</h3>
          {recovery?.approved ? (
            <p className="mt-1 text-metadata text-text-muted">
              Approved proposal <span className="font-mono">{recovery.approved.runId}</span>
              {recovery.approved.technicalTest ? " (technical test approval)" : ""}
            </p>
          ) : null}
          {recovery && openRecoveryAbsences.length ? (
            <ul className="mt-3 flex flex-col gap-2 text-table-cell text-text-primary">
              {openRecoveryAbsences.map((a) => (
                <li key={`${a.inspectorId}|${a.date}`} className="rounded-md border-l-4 border-warning bg-warning-bg px-3 py-2">
                  {describeAbsenceImpact(
                    a.inspectorName ?? a.inspectorId,
                    a.inspectorId,
                    a.date,
                    a.affectedInspectionNos.length,
                    !!recovery.countedFrom && !recovery.countedFrom.approved,
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {recoveryReady ? (
            <>
              <p className="mt-4 font-semibold text-table-cell text-text-primary">
                Absence recovery will review only {affectedCount} affected inspection{affectedCount === 1 ? "" : "s"}.
              </p>
              <button type="button" className={`${PRIMARY_BUTTON} mt-3`} onClick={() => startRun("absence_recovery")} disabled={busy || running}>
                {busy || running ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} strokeWidth={1.75} />}
                Run absence recovery
              </button>
            </>
          ) : (
            <>
              <p className="mt-2 text-table-cell text-text-secondary">{recovery?.blockedReason ?? "Select a schedule date."}</p>
              {recovery && !recovery.approved && recovery.affectedInspectionNos.length > 0 && recovery.countedFrom && (
                <p className="mt-1 text-table-cell text-text-primary">
                  Once proposal <span className="font-mono">{recovery.countedFrom.runId}</span> is approved on History &amp; approval, absence recovery will
                  review only these {recovery.affectedInspectionNos.length} inspections.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {!running && lastRun && lastRun.finishedAt && lastRun.runId !== run?.runId && (
        <p className="mt-4 text-table-cell text-text-secondary" aria-label="Last run">
          Last run: {runModeLabel(lastRun.mode)} · {runStateLabel(lastRun.state, lastRun.proposalStatus).label} · took{" "}
          <ElapsedTimer startedAt={lastRun.startedAt} finishedAt={lastRun.finishedAt} /> · finished{" "}
          {new Date(lastRun.finishedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
        </p>
      )}

      {run && (running || run.state === "error" || run.state === "cancelled") && (
        <div
          role="status"
          className={`mt-5 rounded-lg px-4 py-3 text-table-cell ${
            run.state === "error" ? "bg-danger-bg text-danger" : run.state === "cancelled" ? "bg-neutral-bg text-text-primary" : "bg-info-bg text-info-text"
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge {...runStateLabel(run.state, run.proposalStatus)} />
            {running && (
              <span>
                {runModeLabel(run.mode)} ·{" "}
                {run.reopenedInspections !== null
                  ? `${run.redecidedInspections} of ${run.reopenedInspections} affected inspections re-decided`
                  : `${run.decidedInspections} of ${run.totalInspections} inspections decided`}{" "}
                · elapsed <ElapsedTimer startedAt={run.startedAt} finishedAt={run.finishedAt} />
              </span>
            )}
            {!running && (
              <span>
                {runModeLabel(run.mode)} · took <ElapsedTimer startedAt={run.startedAt} finishedAt={run.finishedAt} />
              </span>
            )}
            {running && (
              <button
                type="button"
                onClick={stopRun}
                disabled={stopping}
                className="ml-auto flex h-8 items-center gap-1.5 rounded-md bg-danger px-3 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {stopping ? <Loader2 size={14} className="animate-spin" /> : <Square size={14} strokeWidth={2} />}
                Stop
              </button>
            )}
          </div>
          {run.state === "cancelled" ? (
            <p className="mt-1">Stopped by the supervisor. Nothing further is processed; the agent&apos;s partial draft is kept and no proposal was saved.</p>
          ) : run.state === "error" ? (
            <p className="mt-1">The agent did not finish a proposal: {run.errorMessage ?? "unknown error"}. No schedule was saved from this run.</p>
          ) : (
            run.lastLogMessage && <p className="mt-1 text-text-secondary">{run.lastLogMessage}</p>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-5 rounded-lg bg-danger-bg px-4 py-3 text-table-cell text-danger">
          {error}
        </p>
      )}

      {/* Shown only while an inspector is marked absent or a proposal awaits the supervisor. */}
      {(listedAbsences.length > 0 || (existingProposal && !existingProposal.approved && !approvalShownBelow)) && (
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          {listedAbsences.length > 0 && (
            <div className={BOX}>
              <h3 className={BOX_TITLE}>Inspectors marked absent</h3>
              <p className="mt-0.5 text-metadata text-text-muted">Schedule date and the next five business days</p>
              <ul className="mt-3 flex flex-wrap gap-2">
                {listedAbsences.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 rounded-full bg-warning-bg py-1 pl-3 pr-1 text-table-cell text-warning">
                    <span>
                      {a.date} · {a.inspectorName ?? a.inspectorId} <span className="font-mono">({a.inspectorId})</span>
                      {a.note ? ` — ${a.note}` : ""}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove absence for ${a.inspectorName ?? a.inspectorId}`}
                      onClick={() => removeAbsence(a.id)}
                      className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-surface"
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {existingProposal && !existingProposal.approved && !approvalShownBelow && (
            <div className={BOX} aria-label="Supervisor approval">
              <h3 className={`flex flex-wrap items-center gap-2 ${BOX_TITLE}`}>
                Supervisor approval
                <StatusBadge label="Awaiting supervisor" tone="neutral" />
              </h3>
              <p className="mt-1 text-metadata text-text-muted">
                Proposal <span className="font-mono">{existingProposal.runId}</span>: {existingProposal.assigned} assigned. Approve it to enable absence
                recovery.
              </p>
              <div className="mt-3">
                <P2DecisionForm runId={existingProposal.runId} openInterventions={existingProposal.openInterventions ?? 0} date={date ?? undefined} blockedMessage={existingProposal.approvalBlockedMessage ?? null} />
              </div>
            </div>
          )}
        </div>
      )}

      <Dialog
        open={confirmInitial}
        onClose={() => setConfirmInitial(false)}
        title={existingProposal ? "Re-plan the whole day?" : "Create an initial schedule?"}
        footer={
          <>
            <button type="button" className={SECONDARY_BUTTON} onClick={() => setConfirmInitial(false)}>
              Cancel
            </button>
            <button type="button" className={PRIMARY_BUTTON} onClick={() => startRun("initial_schedule")}>
              {existingProposal ? `Re-plan all ${inScopeCount} inspections` : `Plan all ${inScopeCount} inspections`}
            </button>
          </>
        }
      >
        {existingProposal && (
          <p className="mb-2 rounded-md bg-warning-bg px-3 py-2 text-table-cell text-warning">
            A proposal already exists for {date} ({existingProposal.assigned} assigned). Re-planning repeats the full run: it takes several minutes, uses model
            tokens, and creates a new proposal that needs review again.
          </p>
        )}
        <p className="text-table-cell text-text-primary">
          This is a full-day initial schedule of all {inScopeCount} in-scope inspections for {date}. It is not an absence recovery.
        </p>
        {absences.length > 0 && (
          <p className="mt-2 text-table-cell text-warning">
            Inspectors marked absent will be excluded from the whole-day plan. To review only an absent inspector&apos;s work, approve an initial proposal first
            and then use Run absence recovery.
          </p>
        )}
      </Dialog>

      {/* Mounted only while open, so each opening starts from a clean form. */}
      {absentOpen && (
        <MarkAbsentDialog
          open
          onClose={() => setAbsentOpen(false)}
          defaultDate={date}
          dates={dates}
          inspectors={inspectors}
          onSaved={() => {
            setAbsentOpen(false);
            router.refresh();
          }}
        />
      )}
    </section>
  );
}

function MarkAbsentDialog({
  open,
  onClose,
  defaultDate,
  dates,
  inspectors,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  defaultDate: string | null;
  dates: string[];
  inspectors: P2KnownInspector[];
  onSaved: () => void;
}) {
  const [inspectorId, setInspectorId] = useState("");
  const [date, setDate] = useState(defaultDate ?? "");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await send("/api/p2/absences", {
        method: "POST",
        body: JSON.stringify({ inspectorId, date, note: note.trim() || null }),
      });
      setInspectorId("");
      setNote("");
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const sorted = [...inspectors].sort((a, b) => (a.inspectorName ?? a.inspectorId).localeCompare(b.inspectorName ?? b.inspectorId));

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Mark inspector absent"
      footer={
        <>
          <button type="button" className={SECONDARY_BUTTON} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={PRIMARY_BUTTON} onClick={save} disabled={!inspectorId || !date || saving}>
            Submit
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-table-cell">
        <label className="flex flex-col gap-1 text-label text-text-secondary">
          Inspector
          <select className={FIELD} value={inspectorId} onChange={(e) => setInspectorId(e.target.value)}>
            <option value="">Select an inspector…</option>
            {sorted.map((i) => (
              <option key={i.inspectorId} value={i.inspectorId}>
                {i.inspectorName ?? "(name not in source)"} · {i.inspectorId}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-label text-text-secondary">
          Date
          <select className={FIELD} value={date} onChange={(e) => setDate(e.target.value)}>
            {dates.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-label text-text-secondary">
          Note (optional)
          <textarea className={`${FIELD} h-20 py-2`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </label>
        {error && (
          <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-danger">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
