"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { notFound } from "next/navigation";
import { ArrowLeft, MoreVertical, Phone } from "lucide-react";
import { MobileShell } from "@/features/mobile/MobileShell";
import { useScenarioStore } from "@/data/scenario-state";
import { CHECKLIST_SECTIONS, getMobileTaskData } from "@/features/mobile/selectors";
import { formatClockTime } from "@/lib/format";

type ResultOutcome = "Pass" | "PartialPass" | "Fail";

const OUTCOME_LABEL: Record<ResultOutcome, string> = {
  Pass: "Pass",
  PartialPass: "Conditional approval",
  Fail: "Fail",
};

interface MobileTaskScreenProps {
  inspectionId: string;
}

export function MobileTaskScreen({ inspectionId }: MobileTaskScreenProps) {
  const router = useRouter();
  const inspections = useScenarioStore((s) => s.inspections);
  const completeInspection = useScenarioStore((s) => s.completeInspection);

  const data = useMemo(() => getMobileTaskData(inspectionId, inspections), [inspectionId, inspections]);

  const [started, setStarted] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [outcome, setOutcome] = useState<ResultOutcome | null>(null);
  const [notes, setNotes] = useState("");
  const [completed, setCompleted] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [piipSynced, setPiipSynced] = useState(false);

  useEffect(() => {
    if (!started || !startedAt) return;
    const timer = setInterval(() => setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [started, startedAt]);

  if (!data) {
    notFound();
  }

  const { inspection, inspectionTypeName } = data;
  const requiredItems = CHECKLIST_SECTIONS.filter((item) => item.required);
  const allRequiredChecked = requiredItems.every((item) => checked[item.id]);
  const needsNotes = outcome === "PartialPass" || outcome === "Fail";
  const canComplete = outcome !== null && (!needsNotes || notes.trim().length > 0);

  const sections = Array.from(new Set(CHECKLIST_SECTIONS.map((i) => i.section)));

  async function handleComplete() {
    if (!outcome) return;
    setCompleteError(null);
    setCompleting(true);
    try {
      const { piipUpdated } = await completeInspection(inspectionId, outcome, notes);
      setPiipSynced(piipUpdated);
      setCompleted(true);
    } catch (err) {
      setCompleteError(err instanceof Error ? err.message : "Failed to save the result to the database.");
    } finally {
      setCompleting(false);
    }
  }

  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${inspection.latitude},${inspection.longitude}`;

  return (
    <MobileShell title={inspectionTypeName}>
      <div className="flex h-11 items-center justify-between border-b border-border bg-surface px-3">
        <button type="button" onClick={() => router.back()} aria-label="Back" className="flex h-8 w-8 items-center justify-center">
          <ArrowLeft size={18} strokeWidth={1.75} className="text-text-secondary" />
        </button>
        <span className="text-body-strong text-text-primary">{inspectionTypeName}</span>
        <button type="button" aria-label="More" className="flex h-8 w-8 items-center justify-center">
          <MoreVertical size={18} strokeWidth={1.75} className="text-text-secondary" />
        </button>
      </div>

      {started && !completed && (
        <div className="flex h-10 items-center justify-between bg-primary px-4 text-[13px] font-[650] text-white">
          <span>Inspection in progress</span>
          <span>
            {formatClockTime(new Date(startedAt!).toISOString())} · {String(Math.floor(elapsedSeconds / 60)).padStart(2, "0")}:
            {String(elapsedSeconds % 60).padStart(2, "0")}
          </span>
        </div>
      )}

      <div className="px-4 pt-4">
        <p className="text-metadata text-text-muted">{inspection.permitNumber}</p>
        <p className="text-body-strong text-text-primary">{inspection.address}</p>
        <p className="text-body text-text-secondary">
          {inspection.applicant} / {inspection.contractor}
        </p>
        <p className="text-body text-text-secondary">
          {formatClockTime(inspection.serviceWindowStart)}–{formatClockTime(inspection.serviceWindowEnd)}
        </p>
        <p className="text-metadata text-text-muted">Permit status: {inspection.permitStatus}</p>

        {!completed && (
          <div className="mt-3 flex items-center gap-2">
            {!started && (
              <button
                type="button"
                onClick={() => {
                  setStarted(true);
                  setStartedAt(Date.now());
                }}
                className="flex h-10 flex-1 items-center justify-center rounded-md bg-primary text-[14px] font-semibold text-white hover:bg-primary-hover"
              >
                Start inspection
              </button>
            )}
            {inspection.applicantPhone && (
              <a
                href={`tel:${inspection.applicantPhone.replace(/[^\d+]/g, "")}`}
                className="flex h-10 w-10 items-center justify-center rounded-md border border-border-strong"
                aria-label="Call contact"
              >
                <Phone size={16} strokeWidth={1.75} className="text-text-secondary" />
              </a>
            )}
            <a
              href={mapUrl}
              target="_blank"
              rel="noreferrer"
              className="flex h-10 items-center justify-center rounded-md border border-border-strong px-3 text-[13px] font-semibold text-text-primary"
            >
              Navigate
            </a>
          </div>
        )}

        {started && !completed && (
          <div className="mt-4 flex flex-col gap-3">
            {sections.map((section) => (
              <div key={section}>
                <p className="text-body-strong text-text-primary">{section}</p>
                <ul className="mt-1 flex flex-col divide-y divide-border rounded-lg border border-border">
                  {CHECKLIST_SECTIONS.filter((item) => item.section === section).map((item) => (
                    <li key={item.id} className="flex min-h-[52px] items-center gap-2.5 px-3">
                      <input
                        type="checkbox"
                        checked={Boolean(checked[item.id])}
                        onChange={(e) => setChecked((c) => ({ ...c, [item.id]: e.target.checked }))}
                        className="h-4 w-4"
                      />
                      <span className="text-body text-text-primary">{item.label}</span>
                      {item.required && <span className="ml-auto text-metadata text-danger">Required</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <div>
              <p className="text-body-strong text-text-primary">Result</p>
              <div className="mt-1 flex gap-2">
                {(["Pass", "PartialPass", "Fail"] as ResultOutcome[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setOutcome(value)}
                    className={`flex h-9 flex-1 items-center justify-center rounded-md border text-[13px] font-semibold ${
                      outcome === value
                        ? "border-primary bg-surface-selected text-primary"
                        : "border-border-strong text-text-primary"
                    }`}
                  >
                    {OUTCOME_LABEL[value]}
                  </button>
                ))}
              </div>
              {needsNotes && (
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={outcome === "Fail" ? "Corrective action required..." : "Notes required..."}
                  className="mt-2 w-full rounded-md border border-border-strong p-2 text-[13px]"
                  rows={3}
                />
              )}
            </div>

            {!allRequiredChecked && (
              <p className="text-metadata text-warning">Complete all required items before finishing.</p>
            )}

            {completeError && (
              <p className="rounded-md bg-danger-bg px-3 py-2 text-[13px] font-semibold text-danger">{completeError}</p>
            )}

            <button
              type="button"
              disabled={!canComplete || !allRequiredChecked || completing}
              onClick={handleComplete}
              className="mb-4 flex h-11 items-center justify-center rounded-md bg-primary text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {completing ? "Saving…" : "Review and complete"}
            </button>
          </div>
        )}

        {completed && (
          <div className="mt-4 rounded-lg border border-success bg-success-bg p-4">
            <p className="text-body-strong text-success">Result recorded: {OUTCOME_LABEL[outcome!]}</p>
            <p className="mt-1 text-body text-text-secondary">
              Saved to the database — visible from any device, not just this one.
            </p>
            <p className="mt-1 text-metadata text-text-muted">
              {piipSynced
                ? `Also synced to the real PIIP permit record (${inspection.permitNumber}).`
                : `No matching real PIIP permit record for ${inspection.permitNumber} — this demo permit only exists in InspectIQ.`}
            </p>
            <button
              type="button"
              onClick={() => router.push("/mobile/inspector")}
              className="mt-3 flex h-10 w-full items-center justify-center rounded-md bg-primary text-[14px] font-semibold text-white"
            >
              Back to route
            </button>
          </div>
        )}
      </div>
    </MobileShell>
  );
}
