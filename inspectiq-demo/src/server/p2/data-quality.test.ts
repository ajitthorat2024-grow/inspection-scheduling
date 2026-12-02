/** @jest-environment node */
import { createP2ScheduleRun } from "@/server/p2/agent/scheduling-agent";
import { executeP2Tool } from "@/server/p2/agent/tools";
import { checkInspectionDataQuality, derivableDiscipline, isUnusableText } from "@/server/p2/data-quality";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import type { P2Inspection } from "@/types/p2";

/**
 * TC-20 / TC-21: the data-quality gate validates records before the agent sees
 * them. It never chooses an inspector, order, date or time and never corrects
 * a value; invalid records get Needs Clarification with a supervisor action.
 */

const WED = "2026-09-23";
const D = "Res SFH New <175K - Building";

function inspection(no: string, o: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no, sourceRef: { sheet: "Inspections Due", row: 5 }, servProvCode: "MECK", recordId: `R-${no}`, recordType: "Building/Residential/New/NA",
    recordTypeAlias: "Res", inspectionTeam: "SFR New - 0-175K Inspection Team", inspectionNo: no, inspectionType: "FR - Framing", scheduleDate: WED,
    scheduleDateRaw: null, scheduledStartTime: null, scheduledStartTimeRaw: null, currentInspectorName: null, siteAddress: null, siteCity: null,
    siteState: null, siteZip: null, parcelNumber: `P${no}`, inspectionDistrict: "49", normalisationNotes: [], ...o,
  };
}

describe("data-quality gate", () => {
  it("treats blank, spaces-only and special-character-only text as unusable", () => {
    expect([null, "", "   ", "###", "--*"].map(isUnusableText)).toEqual([true, true, true, true, true]);
    expect(["49", "FR - Framing"].map(isUnusableText)).toEqual([false, false]);
  });

  it("passes a complete record whose team and record type map to a discipline, even if no inspector holds it", () => {
    expect(checkInspectionDataQuality(inspection("1"))).toMatchObject({ ok: true, issues: [] });
    // Mapping validity is separate from inspector availability (TC-21 / TC-24).
    expect(checkInspectionDataQuality(inspection("2", { recordType: "Building/Residential/Electrical/NA" })).ok).toBe(true);
    expect(derivableDiscipline("Building/Residential/Plumbing/NA", "Ren/Add/Garages 0 -40K Inspection Team").discipline).toBe("Res Reno <40K - Plumbing");
    // Free text keeps normal punctuation; a valid district code no inspector covers is still valid input.
    expect(checkInspectionDataQuality(inspection("3", { siteAddress: "Unit #4 / 12-14 Oak & Elm Rd", inspectionDistrict: "999" })).ok).toBe(true);
  });

  it("stops missing, invalid and unknown values field by field, showing the exact field and the value received, and never corrects them", () => {
    const issues = (o: Partial<P2Inspection>) => checkInspectionDataQuality(inspection("x", o)).issues.join(" | ");
    expect(issues({ recordType: null })).toBe("RecordType: received missing — required value is missing");
    expect(issues({ inspectionTeam: "###" })).toBe('Inspection Team: received "###" — special characters only; not a configured value');
    expect(issues({ inspectionTeam: "Unknown Team" })).toBe('Inspection Team: received "Unknown Team" — not a configured Inspection Team');
    expect(issues({ inspectionTeam: null })).toBe("Inspection Team: received missing — required value is missing");
    expect(issues({ inspectionDistrict: "   " })).toBe("InspectionDistrict: received spaces only — spaces only");
    expect(issues({ inspectionDistrict: null })).toMatch(/^InspectionDistrict: received missing/);
    expect(issues({ inspectionDistrict: "North" })).toMatch(/InspectionDistrict: received "North" — not a valid configured district code/);
    expect(issues({ inspectionType: "***" })).toMatch(/^InspectionType: received "\*\*\*"/);
    expect(issues({ scheduledStartTimeRaw: "##" })).toBe('ScheduledStartTime: received "##" — not a usable time');
    expect(issues({ scheduleDate: null, scheduleDateRaw: "32/13/2026" })).toBe('ScheduleDate: received "32/13/2026" — not a usable date');
    expect(issues({ parcelNumber: "@@@" })).toMatch(/^ParcelNumber: received "@@@" — does not match the identifier pattern/);
    expect(issues({ inspectionNo: "70#51" })).toMatch(/^InspectionNo: received "70#51" — does not match the identifier pattern/);
    expect(issues({ recordType: "Building/Residential/Electrical/Service" })).toMatch(/^RecordType: received .* not a configured record type for its trade/);
    expect(issues({ recordType: "Building/Commercial/New/NA" })).toMatch(/cannot use Inspection Team/);
    expect(issues({ recordType: "ServiceRequest/Request/NA/NA" })).toMatch(/^RecordType: received "ServiceRequest\/Request\/NA\/NA" — not a configured record type/);
    expect(checkInspectionDataQuality(inspection("x", { inspectionTeam: "###" })).supervisorAction).toBe('Correct the source record before scheduling: supply a valid Inspection Team (received "###").');
  });
});

describe("data-quality gate at run creation", () => {
  beforeAll(() => {
    process.env.AZURE_AI_PROJECT_ENDPOINT = "https://res.services.ai.azure.com/api/projects/p";
    process.env.AZURE_AI_MODEL_DEPLOYMENT_NAME = "test-deployment";
    delete process.env.P2_AGENT_RUNTIME;
  });

  it("records Needs Clarification with a supervisor action, never offers the record to the agent, and rejects a save for it", async () => {
    const repository = new P2Repository(
      createMemoryCollectionStore({
        p2_source_manifest: { workbookFileName: "w", workbookSha256: "x", importedAt: "t", sheets: [], scheduleDates: [{ date: WED, inspectionCount: 2 }], dataChecks: [] },
        p2_assignment_logic_reference: { available: true, fileName: "l.js", content: "//", sha256: "y", importedAt: "t" },
        p2_poc_assumptions: P2_POC_ASSUMPTIONS,
        p2_inspections: [inspection("GOOD"), inspection("BAD", { inspectionTeam: "Unknown Team" })],
        p2_inspector_disciplines: [{ inspectorId: "AAA", inspectorName: "A", discipline: D, sourceRef: { sheet: "Inspector-Discipline", row: 5 } }],
        p2_inspector_districts: [{ inspectorId: "AAA", inspectorName: "A", district: "49", sourceRef: { sheet: "Inspector-District", row: 5 } }],
        p2_schedule_proposals: [],
        p2_supervisor_decisions: [],
        p2_inspector_availability: [],
      }),
    );
    const run = await createP2ScheduleRun(repository, WED, { mode: "initial" });
    expect(run.dataQuality?.invalid).toEqual([{ inspectionNo: "BAD", issues: ['Inspection Team: received "Unknown Team" — not a configured Inspection Team'] }]);
    expect(run.draftAssignments).toEqual([expect.objectContaining({ inspectionNo: "BAD", result: "needs_clarification", reasonCode: "NEEDS_SOURCE_CLARIFICATION", proposedInspectorId: null })]);
    expect(run.draftUnresolvedItems[0]).toMatchObject({ inspectionNo: "BAD", requiredClientInput: expect.stringMatching(/^Supervisor action: Correct the source record before scheduling/) });
    expect(run.totalInspections).toBe(2);

    const ctx = { repository, runId: run.runId, scheduleDate: WED };
    const call = async (name: string, args: unknown) => JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output);
    const listed = await call("get_inspections_for_date", { date: WED, offset: 0, limit: 50 });
    expect(listed.inspections.map((i: { inspectionNo: string }) => i.inspectionNo)).toEqual(["GOOD"]);
    expect((await call("get_inspections_by_id", { inspectionNos: ["BAD"] })).inspections).toEqual([]);
    const save = await call("save_schedule_proposal_batch", {
      runId: run.runId,
      unresolvedItems: [],
      assignments: [
        { inspectionNo: "BAD", result: "assigned", originalDate: WED, proposedDate: WED, proposedInspectorId: "AAA", startTime: "10:00", endTime: "10:15", travelMinutesBefore: 20, requiredDiscipline: D, reasonCode: "QUALIFIED_FREE_WINDOW", sourceRefs: ["INSP:BAD"], comparisonWithCurrentAssignment: "not_comparable", changeFromPreviousProposal: null, changeNote: null, unassignedEvidence: null },
      ],
    });
    expect(save.saved).not.toBe(true);
    expect(JSON.stringify(save)).toMatch(/failed the data-quality check \(Inspection Team: received \\"Unknown Team\\" — not a configured Inspection Team\)/);
  });
});
