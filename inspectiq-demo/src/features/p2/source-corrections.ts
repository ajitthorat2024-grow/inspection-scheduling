import type { DataQualityIssue } from "@/server/p2/data-quality";
import type { P2CorrectableField, P2Inspection, P2SourceCorrection } from "@/types/p2";

/**
 * Supervisor corrections of inspection source data. The imported rows are
 * never changed: the latest corrected value of each field is applied on top
 * when the app reads inspections, with a note saying so. Display text for
 * data-quality issues lives here too.
 */

/** The P2Inspection property each correctable source field maps to. */
export const CORRECTABLE_FIELD_KEYS: Record<P2CorrectableField, keyof P2Inspection> = {
  RecordType: "recordType",
  "Inspection Team": "inspectionTeam",
  InspectionType: "inspectionType",
  InspectionDistrict: "inspectionDistrict",
  ScheduledStartTime: "scheduledStartTime",
  ParcelNumber: "parcelNumber",
  RecordId: "recordId",
};

export const fieldValue = (inspection: P2Inspection, field: P2CorrectableField): string | null => {
  if (field === "ScheduledStartTime") return inspection.scheduledStartTime ?? inspection.scheduledStartTimeRaw ?? null;
  return (inspection[CORRECTABLE_FIELD_KEYS[field]] as string | null) ?? null;
};

/** The inspection with the given corrected values applied (the input object is not changed). */
export function withCorrectedValues(inspection: P2Inspection, values: Partial<Record<P2CorrectableField, string>>, note?: string): P2Inspection {
  const next: P2Inspection = { ...inspection, normalisationNotes: [...inspection.normalisationNotes] };
  for (const [field, raw] of Object.entries(values) as [P2CorrectableField, string][]) {
    const value = raw.trim();
    if (field === "ScheduledStartTime") {
      next.scheduledStartTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
      next.scheduledStartTimeRaw = value;
    } else {
      (next as unknown as Record<string, string>)[CORRECTABLE_FIELD_KEYS[field]] = value;
    }
  }
  if (note) next.normalisationNotes.push(note);
  return next;
}

/** Inspections with every recorded supervisor correction applied (oldest first, so the latest value wins). */
export function applySourceCorrections(inspections: P2Inspection[], corrections: P2SourceCorrection[]): P2Inspection[] {
  if (corrections.length === 0) return inspections;
  const byNo = new Map<string, P2SourceCorrection[]>();
  for (const c of [...corrections].sort((a, b) => a.recordedAt.localeCompare(b.recordedAt))) byNo.set(c.inspectionNo, [...(byNo.get(c.inspectionNo) ?? []), c]);
  return inspections.map((i) => {
    const list = byNo.get(i.inspectionNo);
    if (!list) return i;
    return list.reduce(
      (acc, c) => withCorrectedValues(acc, c.values, `Supervisor source correction ${c.recordedAt.slice(0, 10)} by ${c.supervisor}: ${describeValues(c.values)}.`),
      i,
    );
  });
}

export const describeValues = (values: Partial<Record<P2CorrectableField, string>>) =>
  Object.entries(values)
    .map(([f, v]) => `${f} = ${v}`)
    .join("; ");

/** Short description of what is wrong with the data, e.g. `Missing: Inspection Team, InspectionDistrict`. */
export function shortDataIssue(fields: DataQualityIssue[]): string {
  const missing = [...new Set(fields.filter((f) => ["missing", "blank", "spaces only"].includes(f.received)).map((f) => f.field))];
  const invalid = fields.filter((f) => !["missing", "blank", "spaces only"].includes(f.received));
  const parts = [
    ...(missing.length ? [`Missing: ${missing.join(", ")}`] : []),
    ...(invalid.length ? [`Invalid: ${[...new Set(invalid.map((f) => `${f.field} (${f.received})`))].join(", ")}`] : []),
  ];
  return parts.join(" · ");
}
