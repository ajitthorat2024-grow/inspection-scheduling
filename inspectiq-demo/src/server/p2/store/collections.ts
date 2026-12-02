import type {
  P2AbsenceEntry,
  P2AssignmentLogicReference,
  P2Explanation,
  P2Inspection,
  P2InspectorDiscipline,
  P2InspectorDistrict,
  P2PocAssumptions,
  P2ScheduleRun,
  P2ScopeManifest,
  P2SourceManifest,
  P2SupervisorDecision,
  P2SupervisorIntervention,
  P2SourceCorrection,
} from "@/types/p2";

/**
 * Every P2 collection and the shape stored in it. Source collections are
 * rewritten by the workbook import; runtime collections (availability,
 * proposals, decisions) are only ever created empty by the import and are
 * otherwise written by the app.
 */
export interface P2Collections {
  p2_source_manifest: P2SourceManifest;
  p2_inspections: P2Inspection[];
  p2_inspector_disciplines: P2InspectorDiscipline[];
  p2_inspector_districts: P2InspectorDistrict[];
  p2_assignment_logic_reference: P2AssignmentLogicReference;
  p2_poc_assumptions: P2PocAssumptions;
  p2_inspector_availability: P2AbsenceEntry[];
  /** One record per agent run: its draft batches and, once the agent finalises, its proposal. */
  p2_schedule_proposals: P2ScheduleRun[];
  p2_supervisor_decisions: P2SupervisorDecision[];
  /** Versioned POC scope manifests; the highest version is active. */
  p2_poc_scope: P2ScopeManifest[];
  /** Saved on-demand explanations, one per run + inspection + decision version. */
  p2_explanations: P2Explanation[];
  /** Supervisor actions on intervention items (human overrides beside a pending proposal; never agent decisions). */
  p2_supervisor_interventions: P2SupervisorIntervention[];
  /** Supervisor corrections of inspection source data (applied on top of the imported rows; the workbook is never changed). */
  p2_source_corrections: P2SourceCorrection[];
}

export type P2CollectionName = keyof P2Collections;

export const P2_RUNTIME_COLLECTIONS = [
  "p2_inspector_availability",
  "p2_schedule_proposals",
  "p2_supervisor_decisions",
  "p2_poc_scope",
  "p2_explanations",
] as const satisfies readonly P2CollectionName[];

/**
 * Storage port for P2. The POC uses JSON files (json-file-store.ts); a
 * database-backed implementation can replace it without touching the
 * repository or any screen.
 */
export interface P2CollectionStore {
  /** Returns null when the collection has never been written. */
  read<K extends P2CollectionName>(name: K): Promise<P2Collections[K] | null>;
  write<K extends P2CollectionName>(name: K, value: P2Collections[K]): Promise<void>;
}
