import type { Inspection, InspectionStatus, Inspector } from "@/types";

/**
 * A minimal Accela-style permit view derived from an Inspection record.
 * Real Accela permits carry far more data; this is only what the demo
 * adapter's getPermit() needs to expose.
 */
export interface Permit {
  permitNumber: string;
  accelaRecordId: string;
  status: Inspection["permitStatus"];
  eligibility: Inspection["eligibility"];
  applicant: string;
  contractor: string;
}

export interface InspectionResult {
  id: string;
  inspectionId: string;
  outcome: "Pass" | "PartialPass" | "Fail";
  notes: string;
  recordedAt: string;
}

export interface InspectionComment {
  id: string;
  inspectionId: string;
  author: string;
  text: string;
  recordedAt: string;
}

/**
 * MASTER_BUILD_PROMPT.md §37. For the demo these methods read/write local
 * in-memory data. A real implementation could satisfy this same interface
 * against Accela's REST APIs without changing any caller.
 */
export interface AccelaAdapter {
  getInspection(id: string): Inspection | undefined;
  getPermit(permitNumber: string): Permit | undefined;
  getInspectors(): Inspector[];
  getInspectionSchedule(date: string): Inspection[];
  updateInspectionAssignment(
    inspectionId: string,
    inspectorId: string | null,
  ): Inspection;
  updateInspectionStatus(
    inspectionId: string,
    status: InspectionStatus,
  ): Inspection;
  createInspectionResult(
    inspectionId: string,
    outcome: InspectionResult["outcome"],
    notes: string,
  ): InspectionResult;
  addInspectionComment(inspectionId: string, author: string, text: string): InspectionComment;
}

function toPermit(inspection: Inspection): Permit {
  return {
    permitNumber: inspection.permitNumber,
    accelaRecordId: inspection.accelaRecordId,
    status: inspection.permitStatus,
    eligibility: inspection.eligibility,
    applicant: inspection.applicant,
    contractor: inspection.contractor,
  };
}

/**
 * Creates a mock AccelaAdapter over in-memory arrays. IDs for created
 * records are derived deterministically from existing counts — never
 * Date.now()/Math.random() — so results stay reproducible.
 */
const DEMO_DAY_BASE = "2026-09-18T16:00:00";

/** Deterministic recordedAt: base demo-day time plus N minutes per sequence number. */
function deterministicTimestamp(sequence: number): string {
  const base = new Date(DEMO_DAY_BASE);
  base.setMinutes(base.getMinutes() + sequence);
  return base.toISOString();
}

export function createMockAccelaAdapter(
  inspectors: Inspector[],
  inspections: Inspection[],
): AccelaAdapter {
  const results: InspectionResult[] = [];
  const comments: InspectionComment[] = [];

  function requireInspection(id: string): Inspection {
    const found = inspections.find((inspection) => inspection.id === id);
    if (!found) {
      throw new Error(`Unknown inspection id: ${id}`);
    }
    return found;
  }

  return {
    getInspection(id) {
      return inspections.find((inspection) => inspection.id === id);
    },

    getPermit(permitNumber) {
      const inspection = inspections.find(
        (candidate) => candidate.permitNumber === permitNumber,
      );
      return inspection ? toPermit(inspection) : undefined;
    },

    getInspectors() {
      return inspectors;
    },

    getInspectionSchedule(date) {
      return inspections.filter((inspection) =>
        inspection.serviceWindowStart.startsWith(date),
      );
    },

    updateInspectionAssignment(inspectionId, inspectorId) {
      const inspection = requireInspection(inspectionId);
      inspection.assignedInspector = inspectorId;
      return inspection;
    },

    updateInspectionStatus(inspectionId, status) {
      const inspection = requireInspection(inspectionId);
      inspection.status = status;
      return inspection;
    },

    createInspectionResult(inspectionId, outcome, notes) {
      requireInspection(inspectionId);
      const result: InspectionResult = {
        id: `result-${inspectionId}-${results.length + 1}`,
        inspectionId,
        outcome,
        notes,
        recordedAt: deterministicTimestamp(results.length + 1),
      };
      results.push(result);
      return result;
    },

    addInspectionComment(inspectionId, author, text) {
      requireInspection(inspectionId);
      const comment: InspectionComment = {
        id: `comment-${inspectionId}-${comments.length + 1}`,
        inspectionId,
        author,
        text,
        recordedAt: deterministicTimestamp(comments.length + 1),
      };
      comments.push(comment);
      return comment;
    },
  };
}
