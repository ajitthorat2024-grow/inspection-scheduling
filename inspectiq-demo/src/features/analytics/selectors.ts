import { INSPECTIONS } from "@/data/inspections";
import { INSPECTORS } from "@/data/inspectors";
import { DISTRICT_LABELS } from "@/types";
import type { DistrictId, Inspection, Trade } from "@/types";
import { getRecoveryStrategies } from "@/features/recovery/selectors";
import type { ScenarioStage } from "@/data/scenario-state";

const OFF_SCHEDULE_STATUSES = new Set(["AtRisk", "Delayed", "Unassigned"]);

function onTimeRatePercent(inspections: Inspection[]): number {
  if (inspections.length === 0) return 100;
  const offSchedule = inspections.filter((i) => OFF_SCHEDULE_STATUSES.has(i.status)).length;
  return Math.round(((inspections.length - offSchedule) / inspections.length) * 100);
}

export interface AnalyticsKpis {
  onTimeRatePercent: number;
  sameDayRecoveryRatePercent: number;
  sameDayRecoveryBasis: string;
  averageTravelMinutesPerInspector: number;
  averageUtilizationPercent: number;
}

/**
 * The first, third and fourth KPI are 100% real, derived from today's actual
 * inspection/inspector data. The second ("same-day recovery rate") is only
 * meaningful once a disruption has actually been recovered from this
 * session — before that there is nothing to measure, so it reads 100% with
 * an honest "no disruption recorded today" basis rather than a fabricated
 * number.
 */
export function getAnalyticsKpis(
  stage: ScenarioStage = "NORMAL_DAY",
  inspections: Inspection[] = INSPECTIONS,
  appliedStrategyId: string | null = null,
): AnalyticsKpis {
  const activeInspectors = INSPECTORS.filter((i) => i.status !== "OffDuty");
  const averageTravelMinutesPerInspector = Math.round(
    activeInspectors.reduce((sum, i) => sum + i.travelMinutes, 0) / activeInspectors.length,
  );
  const averageUtilizationPercent = Math.round(
    activeInspectors.reduce((sum, i) => sum + i.utilization, 0) / activeInspectors.length,
  );

  let sameDayRecoveryRatePercent = 100;
  let sameDayRecoveryBasis = "No disruption recorded today.";
  if (appliedStrategyId && (stage === "SCHEDULE_REBALANCED" || stage === "ACCELA_SYNCED")) {
    const strategy = getRecoveryStrategies().find((s) => s.id === appliedStrategyId);
    if (strategy && strategy.impact.totalAffected > 0) {
      sameDayRecoveryRatePercent = Math.round(
        (strategy.impact.sameDayCompleted / strategy.impact.totalAffected) * 100,
      );
      sameDayRecoveryBasis = `${strategy.impact.sameDayCompleted} of ${strategy.impact.totalAffected} affected inspections completed same-day.`;
    }
  }

  return {
    onTimeRatePercent: onTimeRatePercent(inspections),
    sameDayRecoveryRatePercent,
    sameDayRecoveryBasis,
    averageTravelMinutesPerInspector,
    averageUtilizationPercent,
  };
}

export interface DistrictMetricsRow {
  district: DistrictId;
  label: string;
  inspectionVolume: number;
  onTimeRatePercent: number;
  averageTravelMinutes: number;
  averageUtilizationPercent: number;
  reassignmentRatePercent: number;
  backlog: number;
}

const ALL_DISTRICTS: DistrictId[] = ["huntersville", "charlotte", "matthews", "pineville", "steelecreek"];

export function getDistrictMetricsRows(
  inspections: Inspection[] = INSPECTIONS,
): DistrictMetricsRow[] {
  return ALL_DISTRICTS.map((district) => {
    const districtInspections = inspections.filter((i) => i.district === district);
    const districtInspectors = INSPECTORS.filter((i) => i.homeDistrict === district && i.status !== "OffDuty");
    const reassigned = districtInspections.filter((i) => {
      const original = INSPECTIONS.find((seed) => seed.id === i.id);
      return original && original.assignedInspector !== i.assignedInspector;
    });
    const backlog = districtInspections.filter((i) => OFF_SCHEDULE_STATUSES.has(i.status)).length;

    return {
      district,
      label: DISTRICT_LABELS[district],
      inspectionVolume: districtInspections.length,
      onTimeRatePercent: onTimeRatePercent(districtInspections),
      averageTravelMinutes:
        districtInspectors.length === 0
          ? 0
          : Math.round(districtInspectors.reduce((sum, i) => sum + i.travelMinutes, 0) / districtInspectors.length),
      averageUtilizationPercent:
        districtInspectors.length === 0
          ? 0
          : Math.round(districtInspectors.reduce((sum, i) => sum + i.utilization, 0) / districtInspectors.length),
      reassignmentRatePercent:
        districtInspections.length === 0 ? 0 : Math.round((reassigned.length / districtInspections.length) * 100),
      backlog,
    };
  });
}

export interface TravelByDistrictPoint {
  district: string;
  averageTravelMinutes: number;
}

export function getTravelByDistrict(): TravelByDistrictPoint[] {
  return getDistrictMetricsRows().map((row) => ({
    district: row.label,
    averageTravelMinutes: row.averageTravelMinutes,
  }));
}

export interface TradeVolumePoint {
  trade: Trade;
  completed: number;
  inProgress: number;
  scheduled: number;
  atRisk: number;
  unassigned: number;
}

const ALL_TRADES: Trade[] = ["Building", "Electrical", "Plumbing", "Mechanical", "FireLifeSafety"];

export function getInspectionVolumeByTrade(
  inspections: Inspection[] = INSPECTIONS,
): TradeVolumePoint[] {
  return ALL_TRADES.map((trade) => {
    const tradeInspections = inspections.filter((i) => i.trade === trade);
    return {
      trade,
      completed: tradeInspections.filter((i) => i.status === "Completed").length,
      inProgress: tradeInspections.filter((i) => i.status === "InProgress").length,
      scheduled: tradeInspections.filter((i) => i.status === "Scheduled" || i.status === "Requested").length,
      atRisk: tradeInspections.filter((i) => i.status === "AtRisk" || i.status === "Delayed").length,
      unassigned: tradeInspections.filter((i) => i.status === "Unassigned").length,
    };
  }).filter((point) => point.completed + point.inProgress + point.scheduled + point.atRisk + point.unassigned > 0);
}

export interface InspectorUtilizationPoint {
  name: string;
  utilization: number;
}

export function getInspectorUtilizationDistribution(): InspectorUtilizationPoint[] {
  return [...INSPECTORS]
    .filter((i) => i.status !== "OffDuty")
    .sort((a, b) => b.utilization - a.utilization)
    .map((i) => ({ name: i.name.split(" ").slice(-1)[0], utilization: i.utilization }));
}

export interface CompliancePoint {
  dayLabel: string;
  onTimeRatePercent: number;
}

const COMPLIANCE_HISTORY_DAYS = 30;
const COMPLIANCE_BASELINE = 84;
const COMPLIANCE_AMPLITUDE = 6;

/**
 * MASTER_BUILD_PROMPT.md §58 excludes production ML/analytics infrastructure,
 * and this app has only one real demo day of inspection data — not 30. Per
 * the approved Milestone 8 plan, this is the one chart genuinely inherent to
 * a "last 30 days" trend, so its first 29 points are a deterministic
 * (formula-based, no Math.random()) illustrative series; the final point is
 * always today's real, computed on-time rate for continuity.
 */
export function getServiceWindowComplianceHistory(
  inspections: Inspection[] = INSPECTIONS,
): CompliancePoint[] {
  const points: CompliancePoint[] = [];
  for (let day = 1; day < COMPLIANCE_HISTORY_DAYS; day += 1) {
    const value = Math.round(COMPLIANCE_BASELINE + COMPLIANCE_AMPLITUDE * Math.sin(day * 0.7));
    points.push({ dayLabel: `Day ${day}`, onTimeRatePercent: Math.min(95, Math.max(70, value)) });
  }
  points.push({ dayLabel: "Today", onTimeRatePercent: onTimeRatePercent(inspections) });
  return points;
}
