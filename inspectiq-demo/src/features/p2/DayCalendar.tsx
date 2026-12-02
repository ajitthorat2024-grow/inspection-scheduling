import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { formatClock } from "@/features/p2/decision-text";
import type { CalendarBlock, CalendarBlockKind, CalendarRow, DayCalendarModel } from "@/features/p2/calendar";
import { INTERVENTION_PAGE_ENABLED } from "@/features/p2/interventions";
import { SCHEDULE_STATUS } from "@/features/p2/schedule-status";

/** The export's ScheduleStatus words, used for every block, legend entry and day label. */
export const PENDING_SLOT_LABEL = SCHEDULE_STATUS.proposed;
export const APPROVED_SLOT_LABEL = `${SCHEDULE_STATUS.scheduled} — approved by the supervisor`;
export const REJECTED_SLOT_LABEL = SCHEDULE_STATUS.rejected;

const BLOCK_STATUS: Partial<Record<CalendarBlockKind, string>> = {
  scheduled: SCHEDULE_STATUS.scheduled,
  proposed: SCHEDULE_STATUS.proposed,
  rejected: SCHEDULE_STATUS.rejected,
};
export const NO_SAFE_SLOT_TODAY = "No safe eligible slot available today";

const RESULT_TEXT: Record<string, string> = {
  rescheduled_next_available: "Scheduled for future days",
  unassigned: "Requires supervisor decision",
  needs_clarification: "Needs source clarification",
};

/** Links keep the selected schedule date, proposal, calendar day and selection in the URL. */
function href(base: { date: string; run: string }, day: string, sel: string | null): string {
  const q = new URLSearchParams({ date: base.date, run: base.run, day });
  if (sel) q.set("sel", sel);
  return `/p2/calendar?${q.toString()}`;
}

const CARD = "rounded-xl border border-border bg-surface shadow-[var(--shadow-card)]";
const ICON_BUTTON =
  "flex h-9 w-9 items-center justify-center rounded-lg border border-border text-text-secondary hover:bg-surface-subtle hover:text-text-primary";
/** Travel: a flat light blue-grey, not stripes. */
const TRAVEL_FILL = "bg-[#DDE6F0] text-[#3C5670]";

const LEGEND: { key: string; label: string; swatch: string }[] = [
  { key: "scheduled", label: SCHEDULE_STATUS.scheduled, swatch: "bg-primary" },
  { key: "travel", label: "Travel time", swatch: TRAVEL_FILL },
  { key: "available", label: "Available time", swatch: "bg-success-bg ring-1 ring-inset ring-success/30" },
  { key: "proposed", label: SCHEDULE_STATUS.proposed, swatch: "border border-dashed border-warning bg-warning-bg" },
  { key: "absent", label: "Absent or unavailable", swatch: "bg-danger-bg ring-1 ring-inset ring-danger/40" },
];

/** Markers drawn on top of a block (the Proposed / Scheduled / Rejected styles are unchanged). */
const MARKER_LEGEND: { key: string; label: string; mark: string; className: string }[] = [
  { key: "fixed", label: "Fixed time (source ScheduledStartTime)", mark: "⏱", className: "bg-info-bg text-info-text" },
  { key: "intervention", label: "Intervention required", mark: "!", className: "bg-danger text-white" },
  { key: "exception", label: "Supervisor exception", mark: "SE", className: "bg-[#6B21A8] text-white" },
  { key: "override", label: "Supervisor override", mark: "SO", className: "bg-[#1F2937] text-white" },
];

function Markers({ b }: { b: CalendarBlock }) {
  const marks = [
    b.fixedTime ? { key: "fixed", title: `Fixed time ${b.fixedTime}` } : null,
    b.interventionRequired ? { key: "intervention", title: "Intervention required" } : null,
    b.supervisorOverride ? { key: b.supervisorOverride.exception ? "exception" : "override", title: b.supervisorOverride.text } : null,
  ].filter((m): m is { key: string; title: string } => m !== null);
  if (marks.length === 0) return null;
  return (
    <span className="absolute right-0.5 top-0.5 flex gap-px">
      {marks.map((m) => {
        const l = MARKER_LEGEND.find((x) => x.key === m.key)!;
        return (
          <span key={m.key} data-marker={m.key} title={m.title} className={`rounded px-0.5 text-[8px] font-bold leading-[10px] ${l.className}`}>
            {l.mark}
          </span>
        );
      })}
    </span>
  );
}

function minutesToHhmm(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "8:45" — compact clock for a card; the full times stay in the tooltip. */
function shortClock(m: number): string {
  return formatClock(minutesToHhmm(m)).replace(/\s?[AP]M$/, "");
}

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

function BlockContent({ b }: { b: CalendarBlock }) {
  if (b.kind === "travel") {
    // Saved minutes, shown as saved: "Est." marks a POC-simulated trip.
    return (
      <>
        {b.travel?.type === "simulated" && <span className="block truncate opacity-80">Est.</span>}
        <span className="block truncate">{b.travel?.minutes ?? b.to - b.from}m</span>
      </>
    );
  }
  return (
    <>
      <span className="block truncate font-semibold">{`${b.atRisk ? "⚠ " : ""}${b.inspectionNo}`}</span>
      <span className="block truncate text-[9px] opacity-90">
        {b.noTravelReason ? "0m · " : ""}
        {shortClock(b.from)}–{shortClock(b.to)}
      </span>
      {b.fixedTime && (
        <span className="block truncate text-[9px] font-semibold">
          <Clock size={8} className="mr-0.5 inline" />
          Fixed time {b.fixedTime}
        </span>
      )}
      <Markers b={b} />
    </>
  );
}

function Timeline({ row, model, hours }: { row: CalendarRow; model: DayCalendarModel; hours: number[] }) {
  const span = model.shiftEnd - model.shiftStart;
  const pct = (m: number) => `${((m - model.shiftStart) / span) * 100}%`;
  const pos = (from: number, to: number) => ({
    left: pct(Math.max(from, model.shiftStart)),
    width: `${((Math.min(to, model.shiftEnd) - Math.max(from, model.shiftStart)) / span) * 100}%`,
  });
  const gridLines = hours.slice(1, -1).map((m) => <div key={m} aria-hidden className="absolute inset-y-0 w-px bg-border/60" style={{ left: pct(m) }} />);

  if (row.absent && row.blocks.length === 0) {
    return (
      <div className="relative h-12 rounded-lg bg-danger-bg ring-1 ring-inset ring-danger/30" data-testid="absent-row">
        <span className="absolute inset-0 flex items-center justify-center text-metadata font-semibold text-danger">Absent</span>
      </div>
    );
  }
  return (
    <div
      className={`relative h-12 rounded-lg ${row.atRisk > 0 ? "bg-danger-bg ring-1 ring-inset ring-danger/40" : "bg-surface-subtle"}`}
      data-at-risk={row.atRisk > 0 || undefined}
    >
      {row.free.map((f, i) => (
        <div
          key={`f${i}`}
          data-kind="available"
          className="absolute inset-y-0 rounded-lg bg-success-bg"
          style={pos(f.from, f.to)}
          title={`Available ${formatClock(minutesToHhmm(f.from))}–${formatClock(minutesToHhmm(f.to))}`}
        />
      ))}
      {gridLines}
      {row.blocks.map((b, i) => (
        <div
          key={`b${i}`}
          data-kind={b.kind}
          data-fixed-time={b.fixedTime}
          data-intervention={b.interventionRequired || undefined}
          data-supervisor={b.supervisorOverride ? (b.supervisorOverride.exception ? "exception" : "override") : undefined}
          title={BLOCK_STATUS[b.kind] ? `${b.label} — ${BLOCK_STATUS[b.kind]}` : b.label}
          className={[
            // A thin surface-coloured ring separates neighbouring blocks without moving them off their exact times.
            "absolute inset-y-1 overflow-hidden rounded-md px-1 py-1 text-[10px] leading-tight shadow-[0_0_0_1.5px_var(--surface)]",
            b.kind === "scheduled" && !b.atRisk ? "bg-primary text-white" : "",
            // Reached without travel (remote / LRI or same parcel): a green edge, with the reason in the tooltip.
            b.kind !== "travel" && b.noTravelReason ? "border-l-4 border-success" : "",
            b.kind === "proposed" && !b.atRisk ? "border-2 border-dashed border-warning bg-warning-bg text-warning" : "",
            // A rejected proposal (opened from History): never drawn as scheduled.
            b.kind === "rejected" && !b.atRisk ? "border-2 border-dashed border-border bg-surface-subtle text-text-secondary line-through" : "",
            b.kind !== "travel" && b.atRisk ? "bg-danger font-semibold text-white" : "",
            b.kind === "travel" ? `${TRAVEL_FILL} inset-y-2 font-medium` : "",
            b.selected ? "outline outline-2 outline-offset-1 outline-focus" : "",
          ].join(" ")}
          style={pos(b.from, b.to)}
        >
          <BlockContent b={b} />
        </div>
      ))}
    </div>
  );
}

function InspectorCell({ r }: { r: CalendarRow }) {
  const inspections = r.blocks.filter((b) => b.kind !== "travel").length;
  const risk = r.atRisk > 0;
  return (
    <div className="flex min-w-0 items-center gap-3" title={risk ? `${r.inspectorName} is absent: ${r.atRisk} inspection(s) need reassignment` : r.inspectorId}>
      <span
        aria-hidden
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${
          risk || r.absent ? "bg-danger-bg text-danger" : "bg-info-bg text-info-text"
        }`}
      >
        {initials(r.inspectorName)}
      </span>
      <div className="min-w-0">
        <p className={`truncate text-[13px] font-semibold ${risk ? "text-danger" : "text-nav-bg"}`}>
          {risk && <AlertTriangle size={13} className="mr-1 inline" aria-label="Critical" />}
          {r.inspectorName}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-1">
          {inspections > 0 && (
            <span className="rounded-full bg-neutral-bg px-2 py-px text-[11px] font-medium text-text-secondary">
              {inspections} inspection{inspections === 1 ? "" : "s"}
            </span>
          )}
          {risk ? (
            <span className="text-[11px] font-semibold text-danger">(absent · {r.atRisk} to reassign)</span>
          ) : (
            r.absent && <span className="text-[11px] font-semibold text-danger">(absent)</span>
          )}
        </div>
      </div>
    </div>
  );
}

export function DayCalendar({ model, base }: { model: DayCalendarModel; base: { date: string; run: string } }) {
  const sel = model.selection?.inspectionNo ?? null;
  const hasProposed = model.rows.some((r) => r.blocks.some((b) => b.kind === "proposed"));
  const hours: number[] = [];
  for (let m = model.shiftStart; m <= model.shiftEnd; m += 60) hours.push(m);
  const span = model.shiftEnd - model.shiftStart;

  return (
    <section id="calendar" aria-label="Day calendar" className="flex flex-col gap-4">
      {/* Date controls: previous / today / next, a date picker, and the business-day window. */}
      <div className={`${CARD} flex flex-wrap items-center gap-3 px-4 py-3`}>
        <div className="flex items-center gap-1.5">
          <Link href={href(base, model.prevDay, sel)} aria-label="Previous day" className={ICON_BUTTON}>
            <ChevronLeft size={16} />
          </Link>
          <Link
            href={href(base, model.originalDate, sel)}
            className="flex h-9 items-center rounded-lg border border-border px-3 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
          >
            Today
          </Link>
          <Link href={href(base, model.nextDay, sel)} aria-label="Next day" className={ICON_BUTTON}>
            <ChevronRight size={16} />
          </Link>
          <form method="get" action="/p2/calendar" className="ml-1 flex items-center gap-1">
            <input type="hidden" name="date" value={base.date} />
            <input type="hidden" name="run" value={base.run} />
            {sel && <input type="hidden" name="sel" value={sel} />}
            <label className="sr-only" htmlFor="calendar-day">
              Go to date
            </label>
            <input
              id="calendar-day"
              type="date"
              name="day"
              defaultValue={model.day}
              className="h-9 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-text-primary"
            />
            <button
              type="submit"
              className="flex h-9 items-center rounded-lg border border-border px-3 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
            >
              Go
            </button>
          </form>
        </div>

        <nav aria-label="Five-business-day search window" className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {model.window.map((w) => {
            const current = w.date === model.day;
            return (
              <Link
                key={w.date}
                href={href(base, w.date, sel)}
                aria-current={current ? "date" : undefined}
                title={w.isOriginal ? "Schedule date" : undefined}
                className={[
                  "flex min-w-[104px] flex-col rounded-lg border px-3 py-1.5 leading-tight",
                  current ? "border-primary bg-primary text-white shadow-sm" : "border-border bg-surface text-text-primary hover:border-primary/50",
                ].join(" ")}
              >
                <span className="text-[13px] font-semibold">
                  {w.label.replace(/, \d{4}$/, "")}
                  {w.isOriginal && <span className={`ml-1 text-[10px] font-medium ${current ? "text-white/80" : "text-primary"}`}>●</span>}
                </span>
                <span className={`text-[11px] ${current ? "text-white/85" : "text-text-muted"}`}>
                  {w.bookings} inspection{w.bookings === 1 ? "" : "s"}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      <ul aria-label="Legend" className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-1 text-metadata text-text-secondary">
        {[...LEGEND, ...(model.rejected ? [{ key: "rejected", label: SCHEDULE_STATUS.rejected, swatch: "border border-dashed border-border bg-surface-subtle" }] : [])].map((l) => (
          <li key={l.key} className="flex items-center gap-1.5">
            <span className={`inline-block h-3 w-5 rounded ${l.swatch}`} />
            {l.label}
          </li>
        ))}
        {MARKER_LEGEND.filter((l) => l.key !== "intervention" || INTERVENTION_PAGE_ENABLED).map((l) => (
          <li key={l.key} className="flex items-center gap-1.5">
            <span className={`inline-flex h-3 min-w-[14px] items-center justify-center rounded px-0.5 text-[8px] font-bold ${l.className}`}>{l.mark}</span>
            {l.label}
          </li>
        ))}
        {/* This day's status in the export's words: any slot awaiting approval, a rejected proposal, or an approved proposal's later day. */}
        {(hasProposed || model.rejected || (model.approved && model.isBusinessDay && !model.isOriginalDay && model.inWindow)) && (
          <li
            className={`ml-auto rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              hasProposed ? "bg-warning-bg text-warning" : model.rejected ? "bg-danger-bg text-danger" : "bg-success-bg text-success"
            }`}
          >
            {hasProposed ? PENDING_SLOT_LABEL : model.rejected ? REJECTED_SLOT_LABEL : APPROVED_SLOT_LABEL}
          </li>
        )}
      </ul>

      {model.selection && (
        <div role="status" className="rounded-xl border border-warning/60 bg-warning-bg p-4 text-table-cell text-text-primary">
          <p className="font-semibold">
            Inspection {model.selection.inspectionNo} · {RESULT_TEXT[model.selection.result] ?? model.selection.result} · {model.selection.requiredDiscipline}
          </p>
          {model.selection.noSafeSlotToday && <p className="mt-1 font-semibold text-warning">{NO_SAFE_SLOT_TODAY}</p>}
          {model.selection.result === "needs_clarification" && <p className="mt-1">Not scheduled: the source data needs clarification first.</p>}
          {model.selection.eligibleInspectorIds.length > 0 && (
            <p className="mt-1 text-text-secondary">
              Highlighted rows: the {model.selection.eligibleInspectorIds.length} qualified inspectors the agent checked. Green is their free time on this day.
            </p>
          )}
          {model.selection.proposed && (
            <p className="mt-1">
              Proposed: <strong>{model.selection.proposed.dayLabel}</strong>, {formatClock(model.selection.proposed.startTime)}–
              {formatClock(model.selection.proposed.endTime)}, {model.selection.proposed.inspectorName} —{" "}
              <em>{model.approved ? APPROVED_SLOT_LABEL : model.rejected ? REJECTED_SLOT_LABEL : PENDING_SLOT_LABEL}</em>.{" "}
              {model.day !== model.selection.proposed.date && (
                <Link href={href(base, model.selection.proposed.date, sel)} className="font-semibold text-primary hover:underline">
                  Go to proposed date
                </Link>
              )}
            </p>
          )}
          {model.selection.changeNote && <p className="mt-1 text-text-secondary">Agent: {model.selection.changeNote}</p>}
          <Link href={href(base, model.day, null)} className="mt-1 inline-block text-metadata text-primary hover:underline">
            Clear selection
          </Link>
        </div>
      )}

      {model.atRiskCount > 0 && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-danger/50 bg-danger-bg p-4 text-table-cell text-danger">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" />
          <p>
            <strong>Critical:</strong> {model.atRiskCount} inspection{model.atRiskCount === 1 ? " is" : "s are"} booked on this day with{" "}
            {model.rows
              .filter((r) => r.atRisk > 0)
              .map((r) => r.inspectorName)
              .join(", ")}
            , marked absent. They need reassignment — run absence recovery.
          </p>
        </div>
      )}

      <div className={`${CARD} p-4`}>
        {!model.isBusinessDay ? (
          <p className="rounded-lg bg-neutral-bg p-6 text-center text-body text-text-secondary">
            {model.dayLabel} is not a working day in this POC (Saturday and Sunday are excluded).
          </p>
        ) : (
          <>
            {!model.inWindow && (
              <p className="mb-3 text-table-cell text-text-muted">This day is outside the schedule date and its five-business-day search window.</p>
            )}
            <div className="overflow-x-auto">
              <div className="min-w-[900px]">
                {/* Hour scale, positioned exactly like the blocks. */}
                <div className="grid grid-cols-[220px_minmax(0,1fr)] gap-4 pb-2" aria-hidden>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-text-muted">Inspector</span>
                  <div className="relative h-4">
                    {hours.map((m, i) => (
                      <span
                        key={m}
                        className="absolute text-[11px] font-medium text-text-muted"
                        style={{
                          left: `${((m - model.shiftStart) / span) * 100}%`,
                          transform: i === 0 ? "none" : i === hours.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
                        }}
                      >
                        {formatClock(minutesToHhmm(m))}
                      </span>
                    ))}
                  </div>
                </div>
                {model.rows.length === 0 ? (
                  <p className="py-8 text-center text-table-cell text-text-muted">No bookings or absences on this day.</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-border/70">
                    {model.rows.map((r) => (
                      <li
                        key={r.inspectorId}
                        data-highlighted={r.highlighted || undefined}
                        className={`grid grid-cols-[220px_minmax(0,1fr)] items-center gap-4 rounded-lg py-2.5 ${r.highlighted ? "bg-info-bg px-2 ring-1 ring-primary/40" : ""}`}
                      >
                        <InspectorCell r={r} />
                        <Timeline row={r} model={model} hours={hours} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
