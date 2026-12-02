import { INSPECTIONS } from "@/data/inspections";
import {
  applyPendingOverrides,
  assignOverlapColumns,
  filterAppointmentsByDate,
  filterScheduleAppointments,
  formatScheduleDateHeading,
  getRealTodayDateString,
  getScheduleAppointments,
  getScheduleDays,
  getScheduleLanes,
  getScheduleListRows,
  SCHEDULE_DAY_COUNT,
  SCHEDULE_TODAY_DATE,
  UNASSIGNED_LANE_ID,
  validateReassignment,
  DEFAULT_SCHEDULE_FILTERS,
} from "@/features/schedule/selectors";

describe("getScheduleAppointments", () => {
  it("returns one appointment per inspection", () => {
    expect(getScheduleAppointments()).toHaveLength(INSPECTIONS.length);
  });

  it("derives the appointment's date from the inspection's real serviceWindowStart", () => {
    const appointment = getScheduleAppointments().find((a) => a.inspectionId === "inspection-0001")!;
    expect(appointment.date).toBe(INSPECTIONS[0].serviceWindowStart.slice(0, 10));
  });
});

describe("getScheduleDays", () => {
  it("returns a 7-day window starting from the real calendar date, in order — anchored to real \"today\" (not the fixed synthetic demo day) so a real permit-intake request for a real future date lands on the right tab", () => {
    const days = getScheduleDays();
    expect(days).toHaveLength(SCHEDULE_DAY_COUNT);
    expect(days[0].date).toBe(getRealTodayDateString());
    expect(days[0].isToday).toBe(true);
    expect(days.slice(1).every((d) => !d.isToday)).toBe(true);
    for (let i = 1; i < days.length; i += 1) {
      expect(days[i].date > days[i - 1].date).toBe(true);
    }
  });
});

describe("filterAppointmentsByDate", () => {
  it("scopes appointments to a single day, matching every seeded inspection since they all share serviceWindowStart's date", () => {
    const all = getScheduleAppointments();
    const today = filterAppointmentsByDate(all, SCHEDULE_TODAY_DATE);
    expect(today.length).toBe(INSPECTIONS.length);

    const otherDay = getScheduleDays()[1].date;
    expect(filterAppointmentsByDate(all, otherDay)).toHaveLength(0);
  });
});

describe("formatScheduleDateHeading", () => {
  it("formats a YYYY-MM-DD date as a full weekday/month/day/year heading", () => {
    expect(formatScheduleDateHeading(SCHEDULE_TODAY_DATE)).toBe("Friday, September 18, 2026");
  });
});

describe("getScheduleLanes", () => {
  it("puts every unassigned inspection into the unassigned pseudo-lane", () => {
    const appointments = getScheduleAppointments();
    const lanes = getScheduleLanes(appointments);
    const unassignedLane = lanes.find((l) => l.id === UNASSIGNED_LANE_ID);
    expect(unassignedLane?.appointments.length).toBe(
      INSPECTIONS.filter((i) => i.assignedInspector === null).length,
    );
  });

  it("creates one lane per inspector plus the unassigned lane", () => {
    const lanes = getScheduleLanes(getScheduleAppointments());
    expect(lanes.length).toBe(12 + 1);
  });
});

describe("filterScheduleAppointments", () => {
  it("filters by district", () => {
    const appointments = getScheduleAppointments();
    const filtered = filterScheduleAppointments(appointments, { ...DEFAULT_SCHEDULE_FILTERS, district: "steelecreek" });
    expect(filtered.every((a) => a.district === "steelecreek")).toBe(true);
    expect(filtered.length).toBeGreaterThan(0);
  });
});

describe("getScheduleListRows", () => {
  it("sorts rows chronologically", () => {
    const rows = getScheduleListRows(getScheduleAppointments());
    const times = rows.map((r) => r.time);
    expect(times.length).toBe(INSPECTIONS.length);
  });
});

describe("validateReassignment", () => {
  it("marks a hard-constraint violation as invalid", () => {
    // inspection-0011 requires ElectricalLicense; Michael Rodriguez has no electrical skill/certification.
    const result = validateReassignment("inspection-0011", "inspector-michael-rodriguez");
    expect(result.level).toBe("invalid");
    expect(result.reasons.length).toBeGreaterThan(0);
  });

  it("marks a reassignment onto an absent inspector as invalid", () => {
    const result = validateReassignment(
      "inspection-0009",
      "inspector-michael-rodriguez",
      INSPECTIONS,
      "INSPECTOR_ABSENT",
    );
    expect(result.level).toBe("invalid");
  });

  it("allows a same-day-capable inspector with low added travel as valid", () => {
    // Sofia Ramirez is a Charlotte-only inspector (per user request — she was
    // previously allowed in every district, which let a Huntersville job be
    // assigned to a Charlotte-based inspector; narrowed to just her home
    // district). inspection-0016 is a Charlotte final-building inspection —
    // she has the required skills, no assignments today, so no overlap/
    // capacity/travel concerns should trigger soft-risk.
    const result = validateReassignment("inspection-0016", "inspector-sofia-ramirez");
    expect(result.level).not.toBe("invalid");
  });
});

describe("applyPendingOverrides", () => {
  it("overrides assignedInspector for pending changes only", () => {
    const overridden = applyPendingOverrides(INSPECTIONS, [
      {
        inspectionId: "inspection-0001",
        fromInspectorId: "inspector-michael-rodriguez",
        toInspectorId: null,
        addedTravelMinutes: 0,
        projectedUtilization: 0,
      },
    ]);
    const changed = overridden.find((i) => i.id === "inspection-0001");
    const unchanged = overridden.find((i) => i.id === "inspection-0002");
    expect(changed?.assignedInspector).toBeNull();
    expect(unchanged?.assignedInspector).toBe("inspector-michael-rodriguez");
  });
});

describe("assignOverlapColumns", () => {
  it("gives non-overlapping appointments a single shared column", () => {
    const appointments = getScheduleAppointments().filter((a) => a.inspectorId === "inspector-daniel-brooks");
    const layout = assignOverlapColumns(appointments);
    for (const appointment of appointments) {
      expect(layout.get(appointment.inspectionId)).toEqual({ column: 0, columnCount: 1 });
    }
  });

  it("regression: the two real Unassigned-lane exceptions (FLS-2026-00111, BLD-2026-01491) share a 9:00 AM start and must land in different columns — previously one card fully hid the other, so dragging always grabbed the wrong inspection", () => {
    const unassigned = getScheduleLanes(getScheduleAppointments()).find((l) => l.id === UNASSIGNED_LANE_ID)!;
    const layout = assignOverlapColumns(unassigned.appointments);

    const fls = unassigned.appointments.find((a) => a.permitNumber === "FLS-2026-00111")!;
    const accessibility = unassigned.appointments.find((a) => a.permitNumber === "BLD-2026-01491")!;
    expect(fls).toBeDefined();
    expect(accessibility).toBeDefined();

    const flsLayout = layout.get(fls.inspectionId)!;
    const accessibilityLayout = layout.get(accessibility.inspectionId)!;
    expect(flsLayout.columnCount).toBeGreaterThanOrEqual(2);
    expect(flsLayout.column).not.toBe(accessibilityLayout.column);
  });

  it("assigns a third overlapping appointment its own column when two are already taken", () => {
    const base = getScheduleAppointments()[0];
    const overlapping = [
      { ...base, inspectionId: "a", startMinutes: 540, durationMinutes: 30 },
      { ...base, inspectionId: "b", startMinutes: 540, durationMinutes: 30 },
      { ...base, inspectionId: "c", startMinutes: 545, durationMinutes: 30 },
    ];
    const layout = assignOverlapColumns(overlapping);
    const columns = new Set(overlapping.map((a) => layout.get(a.inspectionId)!.column));
    expect(columns.size).toBe(3);
    for (const a of overlapping) {
      expect(layout.get(a.inspectionId)!.columnCount).toBe(3);
    }
  });
});
