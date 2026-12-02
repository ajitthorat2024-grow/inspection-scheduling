import { create } from "zustand";
import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import { createMockAccelaAdapter } from "@/adapters/accela-adapter";
import { buildEmergencyInspection, EMERGENCY_INSPECTION_ID } from "@/features/scenarios/selectors";
import type { AssignmentChange, AuditEvent, Inspection, Inspector, RecoveryStrategyId } from "@/types";

/**
 * Deterministic demo scenario state machine, per MASTER_BUILD_PROMPT.md §48:
 * NORMAL_DAY -> INSPECTOR_ABSENT -> IMPACT_CALCULATED -> RECOVERY_OPTIONS
 * -> PLAN_APPROVED -> SCHEDULE_REBALANCED -> ACCELA_SYNCED
 */
export type ScenarioStage =
  | "NORMAL_DAY"
  | "INSPECTOR_ABSENT"
  | "IMPACT_CALCULATED"
  | "RECOVERY_OPTIONS"
  | "PLAN_APPROVED"
  | "SCHEDULE_REBALANCED"
  | "ACCELA_SYNCED";

export const DEMO_SUPERVISOR_NAME = "Sarah Mitchell";
export const RECOVERY_PLAN_ID = "RP-0918-001";

/**
 * Fixed demo-narrative timestamps (MASTER_BUILD_PROMPT.md §39's own example
 * times) — never real wall-clock time, consistent with every other
 * deterministic timestamp already in this app.
 */
export const DEMO_TIMESTAMPS = {
  planApplied: "2026-09-18T07:12:41",
  accelaSynced: "2026-09-18T07:13:42",
} as const;

let auditSequence = 0;
function nextAuditId(): string {
  auditSequence += 1;
  return `audit-${auditSequence}`;
}

interface ScenarioState {
  stage: ScenarioStage;
  /** True once `hydrate()` has loaded real state from Cosmos at least once. */
  hydrated: boolean;
  /**
   * Reactive copy of inspection state. Starts as the static seed (so first
   * paint isn't blank) and is replaced by the real Cosmos-backed list once
   * `hydrate()` resolves — see src/app/api/inspectiq/state.
   */
  inspections: Inspection[];
  /** Same pattern as `inspections`: seed data until Cosmos hydration lands. */
  inspectors: Inspector[];
  selectedStrategyId: RecoveryStrategyId | null;
  /** Non-null once the supervisor edits a strategy in Modify Assignments mode. */
  modifiedAssignments: AssignmentChange[] | null;
  auditEvents: AuditEvent[];
  approvedAt: string | null;

  setStage: (stage: ScenarioStage) => void;
  selectStrategy: (id: RecoveryStrategyId) => void;
  setModifiedAssignments: (assignments: AssignmentChange[] | null) => void;
  recordAuditEvent: (event: Omit<AuditEvent, "id">) => void;
  /**
   * Applies the given assignments via the (mock) AccelaAdapter, producing a
   * new `inspections` reference so the rest of the app re-renders with the
   * rebalanced state. Never mutates the original seeded INSPECTIONS array.
   */
  applyRecoveryPlan: (assignments: AssignmentChange[]) => void;
  /**
   * Applies one or more ad-hoc Schedule-screen reassignments (Screen 10 drag
   * and drop), distinct from a recovery-plan approval: it never changes
   * `stage`, and each audit entry is labeled "Manual schedule change" rather
   * than attributed to a recovery plan. Each change goes through POST
   * /api/inspectiq/inspections/[id]/assign so it's durable in Cosmos, not
   * just the tab that made it — throws on failure, same as completeInspection.
   * Resolves with whether at least one Graph notification email actually sent.
   */
  applyManualReassignment: (
    changes: { inspectionId: string; newInspectorId: string | null }[],
  ) => Promise<{ emailSent: boolean }>;
  /** Injects the fixed synthetic emergency inspection into the live array (a no-op if already present). */
  triggerEmergencyInspection: () => void;
  /** Assigns the emergency inspection to the chosen inspector via the same AccelaAdapter pattern. */
  applyEmergencyInsertion: (inspectorId: string) => void;
  /**
   * Records a field inspection result (mobile task completion) and marks the
   * inspection Completed. Goes through /api/inspectiq/inspections/[id]/complete
   * so the change is durable in Cosmos and visible from any tab/device that
   * next loads or re-hydrates — not just the tab that recorded it.
   */
  /** Resolves with whether a matching real PIIP permit record was found and updated too — see the route for why that's expected to be false for most of this demo's synthetic permit numbers. */
  completeInspection: (
    inspectionId: string,
    outcome: "Pass" | "PartialPass" | "Fail",
    notes: string,
  ) => Promise<{ piipUpdated: boolean }>;
  /**
   * Adds a new inspector to the live roster (Inspectors screen "Add inspector"
   * form), via POST /api/inspectiq/inspectors. Throws on failure — the caller
   * is expected to surface that to the user rather than silently going
   * local-only, since "every change goes through the database" is the point.
   */
  addInspector: (inspector: Inspector) => Promise<void>;
  /**
   * Removes an inspector from the live roster via DELETE
   * /api/inspectiq/inspectors/[id]. The server unassigns any inspections
   * still pointing at them first, so no inspection is left referencing a
   * roster member that no longer exists.
   */
  removeInspector: (inspectorId: string) => Promise<void>;
  /** Loads the real inspector/inspection state from Cosmos. Called once on mount by CosmosHydrator. */
  hydrate: () => Promise<void>;
  reset: () => void;
}

export const useScenarioStore = create<ScenarioState>((set, get) => ({
  stage: "NORMAL_DAY",
  hydrated: false,
  inspections: INSPECTIONS,
  inspectors: INSPECTORS,
  selectedStrategyId: null,
  modifiedAssignments: null,
  auditEvents: [],
  approvedAt: null,

  setStage: (stage) => set({ stage }),

  selectStrategy: (id) => set({ selectedStrategyId: id, modifiedAssignments: null }),

  setModifiedAssignments: (assignments) => set({ modifiedAssignments: assignments }),

  recordAuditEvent: (event) =>
    set((state) => ({ auditEvents: [...state.auditEvents, { ...event, id: nextAuditId() }] })),

  applyRecoveryPlan: (assignments) => {
    const state = get();
    const workingCopy = state.inspections.map((inspection) => ({ ...inspection }));
    const adapter = createMockAccelaAdapter(state.inspectors, workingCopy);

    const auditEvents: AuditEvent[] = [];
    let updatedCount = 0;

    for (const change of assignments) {
      const before = workingCopy.find((i) => i.id === change.inspectionId);
      if (!before) continue;

      adapter.updateInspectionAssignment(change.inspectionId, change.newInspectorId);
      adapter.updateInspectionStatus(
        change.inspectionId,
        change.newInspectorId ? "Scheduled" : "Unassigned",
      );
      updatedCount += 1;

      auditEvents.push({
        id: nextAuditId(),
        timestamp: DEMO_TIMESTAMPS.planApplied,
        actor: "InspectIQ",
        action: change.newInspectorId ? "Reassigned inspection" : "Unassigned inspection",
        objectType: "Inspection",
        objectId: change.inspectionId,
        before: before.assignedInspector,
        after: change.newInspectorId,
        reason: change.reasons[0] ?? "Recovery plan applied.",
      });
    }

    auditEvents.push({
      id: nextAuditId(),
      timestamp: DEMO_TIMESTAMPS.accelaSynced,
      actor: "Accela demo adapter",
      action: `${updatedCount} simulated record update${updatedCount === 1 ? "" : "s"} synchronized`,
      objectType: "RecoveryPlan",
      objectId: RECOVERY_PLAN_ID,
      before: null,
      after: null,
      reason: "Recovery plan approved and applied.",
    });

    set({
      inspections: workingCopy,
      auditEvents: [...state.auditEvents, ...auditEvents],
      stage: "ACCELA_SYNCED",
      approvedAt: DEMO_TIMESTAMPS.planApplied,
    });
  },

  applyManualReassignment: async (changes) => {
    const state = get();
    const updated: Inspection[] = [];
    const auditEvents: AuditEvent[] = [];
    let anyEmailSent = false;

    for (const change of changes) {
      const before = state.inspections.find((i) => i.id === change.inspectionId);
      if (!before) continue;

      const response = await fetch(`/api/inspectiq/inspections/${change.inspectionId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inspectorId: change.newInspectorId }),
      });
      if (!response.ok) {
        throw new Error(`Failed to save the schedule change for ${before.permitNumber} (${response.status}).`);
      }
      const { inspection, emailSent } = (await response.json()) as {
        inspection: Inspection;
        emailSent: boolean;
      };
      updated.push(inspection);
      if (emailSent) anyEmailSent = true;

      auditEvents.push({
        id: nextAuditId(),
        timestamp: DEMO_TIMESTAMPS.planApplied,
        actor: DEMO_SUPERVISOR_NAME,
        action: "Manual schedule change applied",
        objectType: "Inspection",
        objectId: change.inspectionId,
        before: before.assignedInspector,
        after: change.newInspectorId,
        reason: "Reassigned from the Schedule screen.",
      });
      if (emailSent) {
        auditEvents.push({
          id: nextAuditId(),
          timestamp: DEMO_TIMESTAMPS.planApplied,
          actor: "Microsoft Graph",
          action: "Assignment notification email sent",
          objectType: "Inspection",
          objectId: change.inspectionId,
          before: null,
          after: null,
          reason: `Notified ${inspection.assignedInspector} via Mail.Send.`,
        });
      }
    }

    const updatedById = new Map(updated.map((i) => [i.id, i]));
    set((current) => ({
      inspections: current.inspections.map((i) => updatedById.get(i.id) ?? i),
      auditEvents: [...current.auditEvents, ...auditEvents],
    }));

    return { emailSent: anyEmailSent };
  },

  triggerEmergencyInspection: () => {
    const state = get();
    if (state.inspections.some((i) => i.id === EMERGENCY_INSPECTION_ID)) return;

    set({
      inspections: [...state.inspections, buildEmergencyInspection()],
      auditEvents: [
        ...state.auditEvents,
        {
          id: nextAuditId(),
          timestamp: "2026-09-18T10:20:00",
          actor: "Dispatch",
          action: "Emergency structural inspection requested",
          objectType: "Inspection",
          objectId: EMERGENCY_INSPECTION_ID,
          before: null,
          after: "Requested",
          reason: "428 Westbridge Ave · Charlotte · P1.",
        },
      ],
    });
  },

  applyEmergencyInsertion: (inspectorId) => {
    const state = get();
    const workingCopy = state.inspections.map((inspection) => ({ ...inspection }));
    const adapter = createMockAccelaAdapter(state.inspectors, workingCopy);
    const before = workingCopy.find((i) => i.id === EMERGENCY_INSPECTION_ID);
    if (!before) return;

    adapter.updateInspectionAssignment(EMERGENCY_INSPECTION_ID, inspectorId);
    adapter.updateInspectionStatus(EMERGENCY_INSPECTION_ID, "Scheduled");

    set({
      inspections: workingCopy,
      auditEvents: [
        ...state.auditEvents,
        {
          id: nextAuditId(),
          timestamp: "2026-09-18T10:22:00",
          actor: DEMO_SUPERVISOR_NAME,
          action: "Emergency inspection inserted",
          objectType: "Inspection",
          objectId: EMERGENCY_INSPECTION_ID,
          before: null,
          after: inspectorId,
          reason: "Emergency insertion approved.",
        },
      ],
    });
  },

  completeInspection: async (inspectionId, outcome, notes) => {
    const state = get();
    const before = state.inspections.find((i) => i.id === inspectionId);
    if (!before) return { piipUpdated: false };

    const response = await fetch(`/api/inspectiq/inspections/${inspectionId}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ outcome, notes }),
    });
    if (!response.ok) {
      throw new Error(`Failed to record inspection result (${response.status}).`);
    }
    const { inspection: updated, piipUpdated } = (await response.json()) as {
      inspection: Inspection;
      piipUpdated: boolean;
    };

    set((current) => ({
      inspections: current.inspections.map((i) => (i.id === inspectionId ? updated : i)),
      auditEvents: [
        ...current.auditEvents,
        {
          id: nextAuditId(),
          timestamp: DEMO_TIMESTAMPS.planApplied,
          actor: DEMO_SUPERVISOR_NAME,
          action: `Inspection result recorded: ${outcome}`,
          objectType: "Inspection",
          objectId: inspectionId,
          before: before.status,
          after: "Completed",
          reason: notes || "Recorded from mobile inspector app.",
        },
        {
          id: nextAuditId(),
          timestamp: DEMO_TIMESTAMPS.planApplied,
          actor: "PIIP sync",
          action: piipUpdated ? "Real permit record updated" : "No matching real permit record found",
          objectType: "Permit",
          objectId: before.permitNumber,
          before: null,
          after: piipUpdated ? outcome : null,
          reason: piipUpdated
            ? `piip.permittable status/description updated for permit_number ${before.permitNumber}.`
            : `No document in piip.permittable has permit_number ${before.permitNumber} — this is expected for most of this demo's synthetic permits.`,
        },
      ],
    }));

    return { piipUpdated };
  },

  addInspector: async (inspector) => {
    const response = await fetch("/api/inspectiq/inspectors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(inspector),
    });
    if (!response.ok) {
      throw new Error(`Failed to save the new inspector (${response.status}).`);
    }
    const created = (await response.json()) as Inspector;

    set((state) => ({
      inspectors: [...state.inspectors, created],
      auditEvents: [
        ...state.auditEvents,
        {
          id: nextAuditId(),
          timestamp: DEMO_TIMESTAMPS.planApplied,
          actor: DEMO_SUPERVISOR_NAME,
          action: "Inspector added",
          objectType: "Inspector",
          objectId: created.id,
          before: null,
          after: created.name,
          reason: `Added from the Inspectors screen — home district ${created.homeDistrict}.`,
        },
      ],
    }));
  },

  removeInspector: async (inspectorId) => {
    const state = get();
    const removed = state.inspectors.find((i) => i.id === inspectorId);
    if (!removed) return;

    const response = await fetch(`/api/inspectiq/inspectors/${inspectorId}`, { method: "DELETE" });
    if (!response.ok) {
      throw new Error(`Failed to remove the inspector (${response.status}).`);
    }
    const { unassignedInspections } = (await response.json()) as { unassignedInspections: Inspection[] };
    const unassignedById = new Map(unassignedInspections.map((i) => [i.id, i]));

    const auditEvents: AuditEvent[] = unassignedInspections.map((inspection) => ({
      id: nextAuditId(),
      timestamp: DEMO_TIMESTAMPS.planApplied,
      actor: DEMO_SUPERVISOR_NAME,
      action: "Unassigned inspection",
      objectType: "Inspection",
      objectId: inspection.id,
      before: inspectorId,
      after: null,
      reason: `${removed.name} was removed from the roster.`,
    }));
    auditEvents.push({
      id: nextAuditId(),
      timestamp: DEMO_TIMESTAMPS.planApplied,
      actor: DEMO_SUPERVISOR_NAME,
      action: "Inspector removed",
      objectType: "Inspector",
      objectId: inspectorId,
      before: removed.name,
      after: null,
      reason: "Removed from the Inspectors screen.",
    });

    set((current) => ({
      inspectors: current.inspectors.filter((i) => i.id !== inspectorId),
      inspections: current.inspections.map((i) => unassignedById.get(i.id) ?? i),
      auditEvents: [...current.auditEvents, ...auditEvents],
    }));
  },

  hydrate: async () => {
    const response = await fetch("/api/inspectiq/state");
    if (!response.ok) {
      throw new Error(`Failed to load state from Cosmos (${response.status}).`);
    }
    const { inspectors, inspections } = (await response.json()) as {
      inspectors: Inspector[];
      inspections: Inspection[];
    };
    set({ inspectors, inspections, hydrated: true });
  },

  reset: () =>
    set({
      stage: "NORMAL_DAY",
      inspections: INSPECTIONS,
      inspectors: INSPECTORS,
      selectedStrategyId: null,
      modifiedAssignments: null,
      auditEvents: [],
      approvedAt: null,
    }),
}));
