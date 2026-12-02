"use client";

import Link from "next/link";
import { Dialog } from "@/components/Dialog";
import { StatusBadge, type StatusTone } from "@/components/StatusBadge";
import { getInspectionType } from "@/data/inspection-types";
import { formatClockTime } from "@/lib/format";
import { DISTRICT_LABELS } from "@/types";
import type { Inspection, InspectionStatus } from "@/types";

const STATUS_TONE: Record<InspectionStatus, StatusTone> = {
  Scheduled: "neutral",
  Requested: "neutral",
  InProgress: "info",
  Completed: "success",
  AtRisk: "warning",
  Delayed: "warning",
  Unassigned: "danger",
};

interface TaskDetailDialogProps {
  inspection: Inspection | null;
  inspectorName: string;
  onClose: () => void;
}

/** Full-detail popup for a single scheduled task, opened from either the
 *  Timeline card or the List row — both represent the same underlying
 *  Inspection record, so this reads straight from it rather than the
 *  narrower ScheduleAppointment view-model used for layout. */
export function TaskDetailDialog({ inspection, inspectorName, onClose }: TaskDetailDialogProps) {
  if (!inspection) return null;
  const type = getInspectionType(inspection.inspectionType);

  return (
    <Dialog open onClose={onClose} title={`${type.name} · ${inspection.permitNumber}`} width={560}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge label={inspection.status} tone={STATUS_TONE[inspection.status]} />
          <span className="rounded-full bg-neutral-bg px-2 py-0.5 text-[11px] font-[650] text-text-secondary">
            {inspection.priority}
          </span>
          <span className="rounded-full bg-neutral-bg px-2 py-0.5 text-[11px] font-[650] text-text-secondary">
            {inspection.trade}
          </span>
        </div>

        <DetailGrid
          rows={[
            ["Address", inspection.address],
            ["District", DISTRICT_LABELS[inspection.district]],
            ["Service window", `${formatClockTime(inspection.serviceWindowStart)}–${formatClockTime(inspection.serviceWindowEnd)}`],
            ["Estimated duration", `${inspection.estimatedDuration} min`],
            ["Assigned inspector", inspectorName],
          ]}
        />

        <Section title="Permit">
          <DetailGrid
            rows={[
              ["Permit number", inspection.permitNumber],
              ["Accela record ID", inspection.accelaRecordId],
              ["Permit status", inspection.permitStatus],
              ["Eligibility", inspection.eligibility],
              ["Requested date", inspection.requestedDate],
            ]}
          />
        </Section>

        <Section title="Applicant & contractor">
          <DetailGrid
            rows={[
              ["Applicant", inspection.applicant],
              ["Phone", inspection.applicantPhone ?? "Not provided"],
              ["Contractor", inspection.contractor],
            ]}
          />
        </Section>

        <Section title="Requirements">
          <p className="text-body text-text-secondary">
            Requires: {type.requiredSkills.join(", ")}
            {type.requiredCertifications.length > 0 && (
              <> · Certifications: {type.requiredCertifications.join(", ")}</>
            )}
          </p>
        </Section>

        {inspection.dependencies.length > 0 && (
          <Section title="Dependencies">
            <ul className="list-inside list-disc text-body text-text-secondary">
              {inspection.dependencies.map((dep) => (
                <li key={dep}>{dep}</li>
              ))}
            </ul>
          </Section>
        )}

        {inspection.specialInstructions && (
          <Section title="Special instructions">
            <p className="text-body text-text-secondary">{inspection.specialInstructions}</p>
          </Section>
        )}

        {inspection.assignedInspector && (
          <Link
            href={`/inspectors/${inspection.assignedInspector}`}
            onClick={onClose}
            className="flex h-9 items-center justify-center rounded-md border border-border-strong px-3.5 text-[13px] font-semibold text-text-primary hover:bg-surface-subtle"
          >
            View {inspectorName}&apos;s inspector detail
          </Link>
        )}
      </div>
    </Dialog>
  );
}

function DetailGrid({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="grid grid-cols-2 gap-y-1.5 text-body">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-text-secondary">{label}</dt>
          <dd className="text-text-primary">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-label text-text-secondary">{title}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}
