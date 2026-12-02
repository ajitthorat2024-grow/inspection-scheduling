/** @jest-environment node */
import { executeP2Tool, type P2ToolContext } from "@/server/p2/agent/tools";
import { P2_POC_ASSUMPTIONS } from "@/server/p2/poc-assumptions";
import { P2Repository } from "@/server/p2/repository-core";
import { createMemoryCollectionStore } from "@/server/p2/store/memory-store";
import { P2_TRAVEL_SIMULATION, simulateTravel } from "@/server/p2/travel-simulation";
import type { P2Inspection, P2ProposedAssignment, P2ScheduleRun } from "@/types/p2";

/**
 * POC simulated travel. The agent chooses inspectors, order, days and times;
 * these tests cover what code does: produce the simulated travel for a
 * movement, reject (never correct) a save whose travel does not match it, and
 * save the travel type so it is reused rather than redrawn.
 */

const DATE = "2026-09-25";
const DISCIPLINE = "Res Reno <40K - Electrical";

function inspection(no: string, row: number, parcel: string | null, overrides: Partial<P2Inspection> = {}): P2Inspection {
  return {
    id: no,
    sourceRef: { sheet: "Inspections Due", row },
    servProvCode: "MECKLENBURG",
    recordId: `REC-${no}`,
    recordType: "Building/Residential/Electrical/NA",
    recordTypeAlias: "Residential Electrical Permit",
    inspectionTeam: "Ren/Add/Garages 0 -40K Inspection Team",
    inspectionNo: no,
    inspectionType: "FI - Final Inspection",
    scheduleDate: DATE,
    scheduleDateRaw: null,
    scheduledStartTime: null,
    scheduledStartTimeRaw: null,
    currentInspectorName: "Current Person",
    siteAddress: "1 MAIN ST",
    siteCity: "CHARLOTTE",
    siteState: "NC",
    siteZip: "28202",
    parcelNumber: parcel,
    inspectionDistrict: "225",
    normalisationNotes: [],
    ...overrides,
  };
}

function run(): P2ScheduleRun {
  const now = "2026-09-25T06:00:00.000Z";
  return {
    runId: "run-t",
    scheduleDate: DATE,
    createdAt: now,
    updatedAt: now,
    state: "agent_reviewing",
    errorMessage: null,
    previousRunId: null,
    assumptions: P2_POC_ASSUMPTIONS,
    absenceEntries: [],
    totalInspections: 6,
    batches: [],
    draftAssignments: [],
    draftUnresolvedItems: [],
    proposal: null,
    agent: { name: null, version: null, model: "gpt-5", conversationIds: [], responseCount: 0, inputTokens: 0, outputTokens: 0 },
    log: [],
  };
}

function setup(): P2ToolContext {
  const repository = new P2Repository(
    createMemoryCollectionStore({
      p2_inspections: [
        // 703595 and 703741 share parcel 22548119, as in the supplied data.
        inspection("703595", 2, "22548119"),
        inspection("703741", 3, "22548119"),
        inspection("704611", 4, "22532128"),
        inspection("L1", 5, "22532128", { inspectionType: "LRI - Remote Video Inspection" }),
        inspection("NP1", 6, null),
        inspection("NP2", 7, null),
      ],
      p2_inspector_disciplines: [
        { inspectorId: "BURKEMJ", inspectorName: "Michael Burke", discipline: DISCIPLINE, sourceRef: { sheet: "Inspector-Discipline", row: 2 } },
      ],
      p2_inspector_districts: [{ inspectorId: "BURKEMJ", inspectorName: "Michael Burke", district: "225", sourceRef: { sheet: "Inspector-District", row: 2 } }],
      p2_poc_assumptions: P2_POC_ASSUMPTIONS,
      p2_schedule_proposals: [run()],
    }),
  );
  return { repository, runId: "run-t", scheduleDate: DATE };
}

async function call(ctx: P2ToolContext, name: string, args: unknown) {
  return JSON.parse((await executeP2Tool(name, JSON.stringify(args), ctx)).output);
}

/** The simulator's value for a movement (what the agent gets from get_poc_travel_times). */
const sim = (from: string | null, to: string, fromParcel: string | null, toParcel: string | null) =>
  simulateTravel({ inspectorId: "BURKEMJ", scheduleDate: DATE, fromInspectionNo: from, toInspectionNo: to, fromParcelNumber: fromParcel, toParcelNumber: toParcel, toIsRemote: false })
    .travelMinutes;

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** One decision exactly as the agent would send it (strict schema: every field present). */
function stop(no: string, startMin: number, travel: number) {
  return {
    inspectionNo: no,
    result: "assigned",
    originalDate: DATE,
    proposedDate: DATE,
    proposedInspectorId: "BURKEMJ",
    startTime: clock(startMin),
    endTime: clock(startMin + 15),
    travelMinutesBefore: travel,
    requiredDiscipline: DISCIPLINE,
    reasonCode: "QUALIFIED_FREE_WINDOW",
    sourceRefs: [`INSP:${no}`, "DISC:BURKEMJ"],
    comparisonWithCurrentAssignment: "not_comparable",
    changeFromPreviousProposal: null,
    changeNote: null,
    unassignedEvidence: null,
  };
}

const save = (ctx: P2ToolContext, ...assignments: unknown[]) => call(ctx, "save_schedule_proposal_batch", { runId: "run-t", assignments, unresolvedItems: [] });
const saved = async (ctx: P2ToolContext, no: string): Promise<P2ProposedAssignment> =>
  (await ctx.repository.getRun("run-t"))!.draftAssignments.find((a) => a.inspectionNo === no)!;

const trip = (overrides: Record<string, unknown> = {}) => ({
  inspectorId: "BURKEMJ",
  scheduleDate: DATE,
  fromParcelNumber: "22548119",
  toParcelNumber: "22548119",
  fromInspectionNo: "703595",
  toInspectionNo: "703741",
  ...overrides,
});
const batch = (ctx: P2ToolContext, trips: unknown[]) => call(ctx, "get_poc_travel_times", { trips });

describe("get_poc_travel_times (read-only POC simulator, many trips per call)", () => {
  const cases = [
    // Same parcel back to back (703595 -> 703741).
    trip(),
    // Normal physical trip to another parcel.
    trip({ fromInspectionNo: "703741", toInspectionNo: "704611", toParcelNumber: "22532128" }),
    // Remote / LRI.
    trip({ fromInspectionNo: "703741", toInspectionNo: "L1", toParcelNumber: "22532128" }),
    // Blank parcels on both sides.
    trip({ fromInspectionNo: "NP1", toInspectionNo: "NP2", fromParcelNumber: null, toParcelNumber: null }),
    // First physical inspection of the day.
    trip({ fromInspectionNo: null, fromParcelNumber: null }),
  ];

  it("1. returns exactly what the single-trip simulator returns, one result per trip, with a source trip key", async () => {
    const ctx = setup();
    const result = await batch(ctx, cases);
    expect(result.trips).toHaveLength(cases.length);
    for (let i = 0; i < cases.length; i += 1) {
      const expected = await call(ctx, "get_poc_travel_time", cases[i]);
      delete expected.note;
      expect(result.trips[i]).toEqual(expected);
      expect(result.trips[i].tripKey).toBe(`BURKEMJ|${DATE}|${cases[i].fromInspectionNo ?? "START"}|${cases[i].toInspectionNo}`);
    }
  });

  it("2. handles remote / LRI, same parcel, blank parcels and normal physical trips", async () => {
    const [sameParcel, normal, remote, blank, first] = (await batch(setup(), cases)).trips;
    expect(sameParcel).toMatchObject({ travelType: "same_parcel", travelMinutes: 0, reason: "Same parcel — no travel required", configVersion: P2_TRAVEL_SIMULATION.version });
    expect(remote).toMatchObject({ travelType: "remote_lri", travelMinutes: 0, reason: "Remote/LRI — no travel" });
    for (const t of [normal, blank, first]) {
      expect(t.travelType).toBe("simulated");
      expect(t.travelMinutes).toBeGreaterThanOrEqual(5);
      expect(t.travelMinutes).toBeLessThanOrEqual(45);
    }
    // The agent claims a matching parcel, but the source says otherwise: no free "same parcel" trip.
    const [claimed] = (await batch(setup(), [trip({ fromInspectionNo: "703741", toInspectionNo: "704611" })])).trips;
    expect(claimed.travelType).toBe("simulated");
  });

  it("3. rejects more than 40 trips (and an empty list), and reports a bad trip without failing the others", async () => {
    const ctx = setup();
    expect((await batch(ctx, Array.from({ length: 41 }, () => trip()))).error).toMatch(/1–40 trips/);
    expect((await batch(ctx, Array.from({ length: 40 }, () => trip()))).trips).toHaveLength(40);
    expect((await batch(ctx, [])).error).toMatch(/1–40 trips/);
    const mixed = (await batch(ctx, [trip({ scheduleDate: "2027-01-01" }), trip()])).trips;
    expect(mixed[0].error).toMatch(/scheduleDate must be/);
    expect(mixed[1].travelType).toBe("same_parcel");
  });
});

describe("saving decisions: the travel must match the simulator (reported, never corrected)", () => {
  it("accepts the simulator's values, and saves the travel type and settings version with each trip", async () => {
    const ctx = setup();
    const t1 = sim(null, "703595", null, "22548119");
    expect((await save(ctx, stop("703595", 480 + t1, t1), stop("703741", 480 + t1 + 15, 0))).saved).toBe(true);
    expect(await saved(ctx, "703595")).toMatchObject({ travelMinutesBefore: t1, travelType: "simulated", travelFromInspectionNo: null, travelConfigVersion: P2_TRAVEL_SIMULATION.version });
    expect(await saved(ctx, "703741")).toMatchObject({ travelMinutesBefore: 0, travelType: "same_parcel", travelFromInspectionNo: "703595" });
  });

  it("rejects travel that is not the simulator's value, stating the right one (e.g. 15 min between same-parcel stops)", async () => {
    const ctx = setup();
    const t1 = sim(null, "703595", null, "22548119");
    const result = await save(ctx, stop("703595", 480 + t1, t1), stop("703741", 480 + t1 + 30, 15));
    expect(result.saved).toBe(false);
    expect(result.errors[0]).toMatch(/703741 .* travel from 703595 is 0 min \(same_parcel\) in the POC travel simulator, not 15/);
  });

  it("a remote / LRI stop is 0 travel and does not move the inspector", async () => {
    const ctx = setup();
    const t1 = sim(null, "703595", null, "22548119");
    // 703595 (physical) -> L1 (remote, 0) -> 703741: 703741 still leaves from 703595's parcel, so it is 0 too.
    expect((await save(ctx, stop("703595", 480 + t1, t1), stop("L1", 480 + t1 + 15, 0), stop("703741", 480 + t1 + 30, 0))).saved).toBe(true);
    expect((await saved(ctx, "L1")).travelType).toBe("remote_lri");
    expect((await saved(ctx, "703741")).travelType).toBe("same_parcel");
  });

  it("missing parcel numbers never give free travel", async () => {
    const ctx = setup();
    const t1 = sim(null, "NP1", null, null);
    const result = await save(ctx, stop("NP1", 480 + t1, t1), stop("NP2", 480 + t1 + 15, 0));
    expect(result.saved).toBe(false);
    expect(result.errors[0]).toMatch(/NP2 .* travel from NP1 is \d+ min \(simulated\)/);
  });

  it("inserting a stop re-checks the next stop's incoming trip", async () => {
    const ctx = setup();
    const t1 = sim(null, "703595", null, "22548119");
    await save(ctx, stop("703595", 480 + t1, t1), stop("703741", 600, 0));
    // Insert 704611 (another parcel) between them: 703741 now travels from 704611, so 0 no longer fits.
    const t2 = sim("703595", "704611", "22548119", "22532128");
    const result = await save(ctx, stop("704611", 480 + t1 + 15 + t2, t2));
    expect(result.saved).toBe(false);
    expect(result.errors.join(" ")).toMatch(/703741 .* travel from 704611 is \d+ min \(simulated\).*re-save it/);
  });

  it("5. saved travel is reused: a later save does not redraw it", async () => {
    const ctx = setup();
    const t1 = sim(null, "703595", null, "22548119");
    await save(ctx, stop("703595", 480 + t1, t1), stop("703741", 480 + t1 + 15, 0));
    const before = await saved(ctx, "703595");
    await save(ctx, {
      ...stop("NP1", 900, 0),
      result: "needs_clarification",
      proposedInspectorId: null,
      proposedDate: null,
      startTime: null,
      endTime: null,
      reasonCode: "NEEDS_SOURCE_CLARIFICATION",
      sourceRefs: ["INSP:NP1"],
    });
    expect(await saved(ctx, "703595")).toEqual(before);
  });
});
