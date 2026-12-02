"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Clock, ShieldAlert } from "lucide-react";
import { Dialog } from "@/components/Dialog";
import { StatusBadge, type StatusTone } from "@/components/StatusBadge";
import {
  INTERVENTION_ACTION_LABELS,
  INTERVENTION_GROUPS,
  INTERVENTION_STATUS,
  SUPERVISOR_EXCEPTION_LABEL,
  actionsFor,
  describeIntervention,
  type InterventionItem,
} from "@/features/p2/interventions";
import { P2_KNOWN_INSPECTION_TEAMS } from "@/server/p2/data-quality";
import { P2_CORRECTABLE_FIELDS, P2_INTERVENTION_CATEGORIES, type P2InterventionAction } from "@/types/p2";

/**
 * Intervention Required: every item of the proposal that needs a human
 * decision, and the supervisor's actions on them. An action is a human
 * override recorded beside the proposal — the agent's decision and evidence
 * stay as saved — and takes effect only when the supervisor approves the
 * proposal. Nothing here suggests an inspector, date or time.
 */

const CARD = "rounded-xl border border-border bg-surface shadow-[var(--shadow-card)]";
const INPUT = "h-9 w-full rounded-md border border-border-strong bg-surface px-2.5 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-focus";
const LABEL = "flex flex-col gap-1 text-label text-text-secondary";

const statusTone = (s: string): StatusTone => (s === INTERVENTION_STATUS.open ? "danger" : s === INTERVENTION_STATUS.approved ? "success" : "warning");

function Field({ label, value, mono = false }: { label: string; value: string | null | undefined; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">{label}</dt>
      <dd className={`break-words text-table-cell text-text-primary ${mono ? "font-mono" : ""}`}>{value && value.trim() ? value : "—"}</dd>
    </div>
  );
}

function nowLocal(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

interface FormState {
  action: P2InterventionAction;
  supervisor: string;
  actedAt: string;
  reason: string;
  inspectorId: string;
  proposedDate: string;
  startTime: string;
  endTime: string;
  exceptionReason: string;
}

function ActionDialog({
  item,
  runId,
  scheduleDate,
  inspectors,
  onClose,
  correctionOnly = false,
}: {
  item: InterventionItem;
  runId: string;
  scheduleDate: string;
  inspectors: { inspectorId: string; inspectorName: string | null }[];
  onClose: () => void;
  /** The proposal is already decided: only a source-data correction (which starts a new targeted review) is possible. */
  correctionOnly?: boolean;
}) {
  const router = useRouter();
  // The source fields that fail the data-quality check, in a fixed order; the supervisor enters each corrected value.
  const failing = P2_CORRECTABLE_FIELDS.filter((f) => item.dataIssues.some((d) => d.field === f));
  const [values, setValues] = useState<Record<string, string>>(
    Object.fromEntries(failing.map((f) => {
      const d = item.dataIssues.find((x) => x.field === f)!;
      return [f, d.received.startsWith('"') ? d.received.slice(1, -1) : ""];
    })),
  );
  const [form, setForm] = useState<FormState>({
    action: actionsFor(item).includes("confirm_future_day") ? "confirm_future_day" : item.agentResult === "unassigned" ? "keep_unassigned" : "correct_source",
    supervisor: "",
    actedAt: nowLocal(),
    reason: "",
    inspectorId: "",
    proposedDate: item.agentResult === "rescheduled_next_available" ? "" : scheduleDate,
    startTime: item.fixedSourceTime ?? "",
    endTime: "",
    exceptionReason: "",
  });
  const [review, setReview] = useState<{ warnings: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const booking = form.action === "assign_manually" || form.action === "reschedule_manually";
  const editing = form.action === "correct_source" && failing.length > 0;
  const set = (patch: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...patch }));
    setReview(null);
  };

  /** Saves the corrected source data; the agent then re-schedules only this inspection. */
  async function submitCorrection() {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/p2/runs/${encodeURIComponent(runId)}/corrections`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inspectionNo: item.inspectionNo,
          values,
          supervisor: form.supervisor,
          actedAt: form.actedAt ? new Date(form.actedAt).toISOString() : "",
          reason: form.reason,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status}).`);
      onClose();
      router.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function post(dryRun: boolean) {
    if (editing) {
      if (dryRun) {
        const blankField = failing.find((f) => !(values[f] ?? "").trim());
        const missing = [!form.reason.trim() && "A supervisor reason is required.", !form.supervisor.trim() && "The supervisor name is required.", blankField && `Enter a value for ${blankField}.`].filter(Boolean);
        if (missing.length) setError(missing.join(" "));
        else {
          setError(null);
          setReview({ warnings: [] });
        }
        return;
      }
      return submitCorrection();
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/p2/runs/${encodeURIComponent(runId)}/interventions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dryRun,
          inspectionNo: item.inspectionNo,
          action: form.action,
          supervisor: form.supervisor,
          actedAt: form.actedAt ? new Date(form.actedAt).toISOString() : "",
          reason: form.reason,
          inspectorId: booking ? form.inspectorId : null,
          proposedDate: booking ? form.proposedDate : null,
          startTime: booking ? form.startTime : null,
          endTime: booking ? form.endTime : null,
          exceptionReason: form.exceptionReason || null,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string; warnings?: string[] };
      if (!response.ok) throw new Error(body.error ?? `Request failed (${response.status}).`);
      if (dryRun) setReview({ warnings: body.warnings ?? [] });
      else {
        onClose();
        router.refresh();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      width={680}
      title={`Supervisor action — inspection ${item.inspectionNo}`}
      footer={
        <>
          <button type="button" onClick={onClose} className="h-9 rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle">
            Cancel
          </button>
          {!review ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => post(true)}
              className="h-9 rounded-md bg-primary px-3.5 text-[13px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
            >
              Review action
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => post(false)}
              className={`h-9 rounded-md px-3.5 text-[13px] font-semibold text-white disabled:opacity-50 ${review.warnings.length ? "bg-danger" : "bg-primary hover:bg-primary-hover"}`}
            >
              {review.warnings.length ? `Confirm ${SUPERVISOR_EXCEPTION_LABEL.toLowerCase()} and save` : editing ? "Submit and re-schedule" : "Confirm and save"}
            </button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-metadata text-text-muted">
          A human override recorded beside the agent&apos;s proposal. The agent&apos;s decision and evidence are kept. It takes effect only when the proposal is approved,
          and it does not update Accela.
        </p>
        <label className={LABEL}>
          Action
          <select value={form.action} onChange={(e) => set({ action: e.target.value as P2InterventionAction })} className={INPUT}>
            {actionsFor(item).filter((a) => !correctionOnly || a === "correct_source").map((a) => (
              <option key={a} value={a}>
                {INTERVENTION_ACTION_LABELS[a]}
              </option>
            ))}
          </select>
        </label>
        {editing && (
          <fieldset className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
            <legend className="px-1 text-label font-semibold text-text-primary">Correct the source data</legend>
            {failing.map((f) => (
              <label key={f} className={LABEL}>
                {f}
                {f === "Inspection Team" ? (
                  <select value={values[f] ?? ""} onChange={(e) => { setValues((v) => ({ ...v, [f]: e.target.value })); setReview(null); }} className={INPUT}>
                    <option value="">Select a team…</option>
                    {Object.keys(P2_KNOWN_INSPECTION_TEAMS).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={f === "ScheduledStartTime" ? "time" : "text"}
                    value={values[f] ?? ""}
                    onChange={(e) => { setValues((v) => ({ ...v, [f]: e.target.value })); setReview(null); }}
                    className={INPUT}
                  />
                )}
              </label>
            ))}
          </fieldset>
        )}
        {booking && (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className={LABEL}>
              Inspector
              <select value={form.inspectorId} onChange={(e) => set({ inspectorId: e.target.value })} className={INPUT}>
                <option value="">Select an inspector…</option>
                {inspectors.map((i) => (
                  <option key={i.inspectorId} value={i.inspectorId}>
                    {i.inspectorId}
                    {i.inspectorName ? ` — ${i.inspectorName}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className={LABEL}>
              Proposed date
              <input type="date" value={form.proposedDate} onChange={(e) => set({ proposedDate: e.target.value })} className={INPUT} />
            </label>
            <label className={LABEL}>
              Start time
              <input type="time" value={form.startTime} onChange={(e) => set({ startTime: e.target.value })} className={INPUT} />
            </label>
            <label className={LABEL}>
              End time
              <input type="time" value={form.endTime} onChange={(e) => set({ endTime: e.target.value })} className={INPUT} />
            </label>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={LABEL}>
            POC supervisor name (this POC has no sign-in)
            <input value={form.supervisor} onChange={(e) => set({ supervisor: e.target.value })} maxLength={120} className={INPUT} />
          </label>
          <label className={LABEL}>
            Action date and time
            <input type="datetime-local" value={form.actedAt} onChange={(e) => set({ actedAt: e.target.value })} className={INPUT} />
          </label>
        </div>
        <label className={LABEL}>
          Supervisor reason (required)
          <textarea
            value={form.reason}
            onChange={(e) => set({ reason: e.target.value })}
            maxLength={1000}
            className="h-16 w-full rounded-md border border-border-strong bg-surface px-2.5 py-2 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-focus"
          />
        </label>
        {review && (
          <div role="status" className={`rounded-md p-3 text-table-cell ${review.warnings.length ? "border border-danger/50 bg-danger-bg" : "bg-neutral-bg"}`}>
            {review.warnings.length ? (
              <>
                <p className="flex items-center gap-1.5 font-semibold text-danger">
                  <ShieldAlert size={15} /> {SUPERVISOR_EXCEPTION_LABEL}: this override bypasses a safety condition
                </p>
                <ul className="mt-1 list-disc pl-5 text-danger">
                  {review.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
                <label className={`${LABEL} mt-2`}>
                  Exception reason (required to save)
                  <textarea
                    value={form.exceptionReason}
                    onChange={(e) => setForm((f) => ({ ...f, exceptionReason: e.target.value }))}
                    maxLength={1000}
                    className="h-14 w-full rounded-md border border-danger/60 bg-surface px-2.5 py-2 text-[13px] text-text-primary focus:outline-none focus:ring-2 focus:ring-focus"
                  />
                </label>
              </>
            ) : (
              editing ? (
                <p>
                  Confirm: correct {failing.map((f) => `${f} = ${values[f]}`).join("; ")}. The scheduling agent will then re-schedule only inspection {item.inspectionNo}; every
                  other decision stays as it is, and the result is a new proposal awaiting supervisor approval.
                </p>
              ) : (
              form.action === "confirm_future_day" ? (
                <p>
                  Confirm the agent&apos;s move: <strong>{item.proposedInspectorId} on {item.proposedDate}, {item.proposedStart}–{item.proposedEnd}</strong>. The booking is kept
                  exactly as proposed and stays pending until the proposal is approved.
                </p>
              ) : (
              <p>
                Confirm: <strong>{INTERVENTION_ACTION_LABELS[form.action]}</strong>
                {booking ? ` — ${form.inspectorId} on ${form.proposedDate}, ${form.startTime}–${form.endTime}` : ""}. The action stays pending until the proposal is approved.
              </p>
              )
              )
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-table-cell text-danger">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}

export function InterventionQueue({
  runId,
  scheduleDate,
  items,
  inspectors,
  actionsAllowed,
  initialCategory = "all",
  initialStatus = "open",
}: {
  runId: string;
  scheduleDate: string;
  items: InterventionItem[];
  inspectors: { inspectorId: string; inspectorName: string | null }[];
  /** Actions are recorded only on a pending proposal. */
  actionsAllowed: boolean;
  initialCategory?: string;
  initialStatus?: string;
}) {
  const [category, setCategory] = useState(initialCategory);
  const [status, setStatus] = useState(initialStatus);
  const [acting, setActing] = useState<InterventionItem | null>(null);
  const shown = useMemo(
    () =>
      items.filter(
        (i) => (category === "all" || i.category === category) && (status === "all" || (status === "open" ? i.status === INTERVENTION_STATUS.open : i.status !== INTERVENTION_STATUS.open)),
      ),
    [items, category, status],
  );
  // A revision of an approved schedule: changed items, inherited issues, and read-only inherited approved decisions.
  const grouped = items.some((i) => i.group !== null);
  const sections = grouped
    ? [
        { key: "changed", title: INTERVENTION_GROUPS.changed, note: null },
        { key: "inherited-issues", title: INTERVENTION_GROUPS.inheritedIssue, note: null },
        { key: "inherited-approved", title: INTERVENTION_GROUPS.inheritedApproved, note: "Read-only — no action required." },
      ]
        .map((g) => ({ ...g, items: shown.filter((i) => i.group === g.title) }))
        .filter((g) => g.items.length > 0)
    : [{ key: "all", title: null as string | null, note: null as string | null, items: shown }];
  const counts = Object.fromEntries(P2_INTERVENTION_CATEGORIES.map((c) => [c, items.filter((i) => i.category === c && i.status === INTERVENTION_STATUS.open).length]));

  return (
    <section aria-label="Intervention items" className="flex flex-col gap-3">
      <div className={`${CARD} flex flex-wrap items-end gap-3 px-4 py-3`}>
        <label className={LABEL}>
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${INPUT} w-64`}>
            <option value="all">All categories</option>
            {P2_INTERVENTION_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c} ({counts[c]} open)
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${INPUT} w-56`}>
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
            <option value="all">All</option>
          </select>
        </label>
        <p className="ml-auto text-metadata text-text-muted">
          Showing {shown.length} of {items.length} item{items.length === 1 ? "" : "s"}
        </p>
      </div>

      {shown.length === 0 && <p className={`${CARD} p-6 text-center text-body text-text-secondary`}>No items match these filters.</p>}

      {sections.map((sec) => (
      <div key={sec.key} className="flex flex-col gap-2" data-testid={`group-${sec.key}`}>
        {sec.title && (
          <h2 className="text-section-title text-text-primary">
            {sec.title} <span className="text-text-muted">({sec.items.length})</span>
            {sec.note && <span className="ml-2 text-metadata font-normal text-text-muted">{sec.note}</span>}
          </h2>
        )}
      <ul className="flex flex-col gap-3">
        {sec.items.map((i) => (
          <li key={i.inspectionNo} data-testid={`intervention-${i.inspectionNo}`} className={`${CARD} p-4 ${i.validationAlert ? "border-danger/60" : ""}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-section-title text-text-primary">
                  {i.validationAlert && <AlertTriangle size={16} className="text-danger" aria-label="Validation alert" />}
                  Inspection <span className="font-mono">{i.inspectionNo}</span>
                  <StatusBadge label={i.category} tone={i.validationAlert ? "danger" : "warning"} />
                  {i.fixedSourceTime && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-info-bg px-2 py-px text-[11px] font-semibold text-info-text">
                      <Clock size={11} /> Fixed time {i.fixedSourceTime}
                    </span>
                  )}
                </p>
                <p className={`mt-1 text-table-cell ${i.validationAlert ? "font-semibold text-danger" : "text-text-primary"}`}>{i.issue}</p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <StatusBadge label={i.status} tone={statusTone(i.status)} />
                {i.status !== INTERVENTION_STATUS.inherited && (actionsAllowed || (i.dataIssues.length > 0 && !i.correction)) && (
                  <button
                    type="button"
                    onClick={() => setActing(i)}
                    className="h-8 rounded-md bg-primary px-3 text-[12px] font-semibold text-white hover:bg-primary-hover"
                  >
                    {!actionsAllowed ? "Correct data" : i.lastAction ? "Change action" : "Take action"}
                  </button>
                )}
              </div>
            </div>
            <details className="mt-3 text-table-cell">
              <summary className="cursor-pointer font-semibold text-primary">Record details</summary>
              <dl className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Record ID" value={i.recordId} mono />
              <Field label="Record type / alias" value={[i.recordType, i.recordTypeAlias].filter(Boolean).join(" / ")} />
              <Field label="Inspection type" value={i.inspectionType} />
              <Field label="Inspection Team" value={i.inspectionTeam} />
              <Field label="Required discipline" value={i.requiredDiscipline} />
              <Field label="Schedule date" value={i.scheduleDate} />
              <Field label="Fixed source time" value={i.fixedSourceTime ?? "None (flexible)"} />
              <Field label="Proposed date and time" value={i.proposedDate ? `${i.proposedDate} ${i.proposedStart}–${i.proposedEnd}` : null} />
              <Field label="Proposed inspector" value={i.proposedInspectorId ? `${i.proposedInspectorId}${i.proposedInspectorName ? ` — ${i.proposedInspectorName}` : ""}` : null} />
              <Field label="Site address" value={i.siteAddress} />
              <Field label="Parcel number" value={i.parcelNumber} mono />
              <Field label="Inspection district" value={i.inspectionDistrict} />
              </dl>
            </details>
            <details className="mt-3 text-table-cell">
              <summary className="cursor-pointer font-semibold text-primary">Agent evidence and source references</summary>
              <p className="mt-1 text-text-secondary">
                Agent result: {i.agentResult} ({i.agentReasonCode})
              </p>
              {i.evidence.length > 0 && (
                <ul className="mt-1 list-disc pl-5 text-text-secondary">
                  {i.evidence.map((e, n) => (
                    <li key={n}>{e}</li>
                  ))}
                </ul>
              )}
              <p className="mt-1 font-mono text-[12px] text-text-muted">{i.sourceRefs.join(" · ") || "No source references recorded."}</p>
            </details>
            {i.actions.length > 0 && (
              <div className="mt-3 rounded-md bg-surface-subtle p-3 text-table-cell">
                <p className="font-semibold text-text-primary">Supervisor actions</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {i.actions.map((x) => (
                    <li key={x.id} className={x.exception ? "text-danger" : "text-text-secondary"}>
                      {x.exception && <ShieldAlert size={13} className="mr-1 inline" aria-label={SUPERVISOR_EXCEPTION_LABEL} />}
                      <strong>{describeIntervention(x)}</strong> — {x.supervisor}, {new Date(x.actedAt).toLocaleString("en-US")}. Reason: {x.reason}
                      {x.exceptionReason ? ` Exception reason: ${x.exceptionReason} (${x.exceptionWarnings.join(" ")})` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </li>
        ))}
      </ul>
      </div>
      ))}
      {acting && <ActionDialog item={acting} runId={runId} scheduleDate={scheduleDate} inspectors={inspectors} onClose={() => setActing(null)} correctionOnly={!actionsAllowed} />}
    </section>
  );
}
