"use client";

import { ScheduleAppointmentCard } from "@/features/schedule/ScheduleAppointmentCard";
import { DISTRICT_LABELS } from "@/types";
import type { DistrictId } from "@/types";
import {
  assignOverlapColumns,
  LABEL_COLUMN_PX,
  LANE_HEIGHT_PX,
  MINUTE_WIDTH_PX,
  SCHEDULE_CURRENT_TIME_ISO,
  TIMELINE_END_MINUTES,
  TIMELINE_START_MINUTES,
  UNASSIGNED_LANE_ID,
  type ReassignmentLevel,
  type ScheduleLane,
} from "@/features/schedule/selectors";

const TOTAL_WIDTH_PX = (TIMELINE_END_MINUTES - TIMELINE_START_MINUTES) * MINUTE_WIDTH_PX;
const DISTRICT_ORDER: DistrictId[] = ["huntersville", "charlotte", "matthews", "pineville", "steelecreek"];

/** Unassigned lane first (ungrouped), then every inspector lane grouped and
 *  ordered by home district so supervisors can find nearby coverage fast. */
function groupLanesByDistrict(lanes: ScheduleLane[]): { district: DistrictId | null; lanes: ScheduleLane[] }[] {
  const unassigned = lanes.filter((lane) => lane.id === UNASSIGNED_LANE_ID);
  const groups = DISTRICT_ORDER.map((district) => ({
    district,
    lanes: lanes.filter((lane) => lane.homeDistrict === district),
  })).filter((group) => group.lanes.length > 0);
  return [{ district: null, lanes: unassigned }, ...groups].filter((group) => group.lanes.length > 0);
}

const LANE_HIGHLIGHT_CLASS: Record<ReassignmentLevel | "none", string> = {
  valid: "bg-info-bg/40 ring-2 ring-inset ring-primary",
  "soft-risk": "bg-warning-bg/40 ring-2 ring-inset ring-warning",
  invalid: "cursor-not-allowed bg-danger-bg/30",
  none: "",
};

function currentTimeMinutes(): number {
  const date = new Date(SCHEDULE_CURRENT_TIME_ISO);
  return date.getHours() * 60 + date.getMinutes();
}

interface ScheduleTimelineViewProps {
  lanes: ScheduleLane[];
  draggingInspectionId: string | null;
  hoverLaneId: string | null;
  hoverLevel: ReassignmentLevel | null;
  onDragStart: (inspectionId: string, fromLaneId: string | null) => void;
  onDragEnd: () => void;
  onLaneDragOver: (laneId: string) => void;
  onLaneDrop: (laneId: string) => void;
  onCardClick?: (inspectionId: string) => void;
  /** Only the day matching SCHEDULE_TODAY_DATE should show the "now" line. Default true preserves prior single-day behavior. */
  showCurrentTime?: boolean;
}

export function ScheduleTimelineView({
  lanes,
  draggingInspectionId,
  hoverLaneId,
  hoverLevel,
  onDragStart,
  onDragEnd,
  onLaneDragOver,
  onLaneDrop,
  onCardClick,
  showCurrentTime = true,
}: ScheduleTimelineViewProps) {
  const laneGroups = groupLanesByDistrict(lanes);
  const hourMarks: number[] = [];
  for (let hour = Math.ceil(TIMELINE_START_MINUTES / 60); hour <= Math.floor(TIMELINE_END_MINUTES / 60); hour += 1) {
    hourMarks.push(hour);
  }
  const currentLineLeft = (currentTimeMinutes() - TIMELINE_START_MINUTES) * MINUTE_WIDTH_PX;
  const showCurrentLine = showCurrentTime && currentLineLeft >= 0 && currentLineLeft <= TOTAL_WIDTH_PX;

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <div style={{ width: LABEL_COLUMN_PX + TOTAL_WIDTH_PX }}>
        <div className="flex border-b border-border" style={{ position: "sticky", top: 0, zIndex: 1 }}>
          <div className="shrink-0 border-r border-border bg-surface" style={{ width: LABEL_COLUMN_PX }} />
          <div className="relative flex-1 bg-surface" style={{ height: 32 }}>
            {hourMarks.map((hour) => (
              <span
                key={hour}
                className="absolute top-1.5 text-metadata text-text-muted"
                style={{ left: (hour * 60 - TIMELINE_START_MINUTES) * MINUTE_WIDTH_PX + 4 }}
              >
                {hour <= 12 ? hour : hour - 12}:00 {hour < 12 ? "AM" : "PM"}
              </span>
            ))}
          </div>
        </div>

        {laneGroups.map((group) => (
          <div key={group.district ?? "unassigned"}>
            {group.district && (
              <div
                className="flex items-center border-b border-border bg-surface-subtle px-3 text-metadata font-[650] uppercase tracking-wide text-text-muted"
                style={{ height: 24 }}
              >
                {DISTRICT_LABELS[group.district]}
              </div>
            )}
            {group.lanes.map((lane) => {
              const isHovered = hoverLaneId === lane.id;
              const highlightClass = isHovered && hoverLevel ? LANE_HIGHLIGHT_CLASS[hoverLevel] : "";
              const columnLayout = assignOverlapColumns(lane.appointments);

              return (
                <div key={lane.id} className="flex border-b border-border last:border-b-0">
                  <div
                    className="flex shrink-0 items-center gap-2 border-r border-border px-3"
                    style={{ width: LABEL_COLUMN_PX, height: LANE_HEIGHT_PX }}
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-neutral-bg text-[11px] font-[650] text-text-secondary">
                      {lane.avatar}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-body-strong text-text-primary">{lane.name}</p>
                      {lane.skills.length > 0 && (
                        <div className="mt-0.5 flex flex-wrap gap-1">
                          {lane.skills.slice(0, 3).map((skill) => (
                            <span
                              key={skill}
                              className="inline-flex h-4 items-center rounded-full bg-neutral-bg px-1.5 text-[9px] font-[650] leading-none text-text-secondary"
                            >
                              {skill}
                            </span>
                          ))}
                          {lane.skills.length > 3 && (
                            <span className="text-[9px] leading-none text-text-muted">
                              +{lane.skills.length - 3}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    className={`relative flex-1 transition-colors ${highlightClass}`}
                    style={{ height: LANE_HEIGHT_PX }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      onLaneDragOver(lane.id);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      onLaneDrop(lane.id);
                    }}
                  >
                    {hourMarks.map((hour) => (
                      <div
                        key={hour}
                        className="absolute top-0 h-full w-px bg-border"
                        style={{ left: (hour * 60 - TIMELINE_START_MINUTES) * MINUTE_WIDTH_PX }}
                      />
                    ))}
                    {showCurrentLine && (
                      <div
                        className="absolute top-0 z-[2] h-full w-[2px] bg-primary"
                        style={{ left: currentLineLeft }}
                      />
                    )}
                    {lane.appointments.map((appointment) => {
                      const layout = columnLayout.get(appointment.inspectionId);
                      return (
                        <ScheduleAppointmentCard
                          key={appointment.inspectionId}
                          appointment={appointment}
                          draggable
                          onDragStart={() => onDragStart(appointment.inspectionId, lane.id)}
                          onDragEnd={onDragEnd}
                          onClick={() => onCardClick?.(appointment.inspectionId)}
                          column={layout?.column}
                          columnCount={layout?.columnCount}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p className="sr-only" aria-live="polite">
        {draggingInspectionId ? "Dragging an inspection to a new inspector lane." : ""}
      </p>
    </div>
  );
}
