"use client";

import type { ScheduleAppointment } from "@/features/schedule/selectors";
import { MINUTE_WIDTH_PX, TIMELINE_START_MINUTES } from "@/features/schedule/selectors";

const STATUS_DOT_CLASS: Record<string, string> = {
  Scheduled: "bg-text-muted",
  Requested: "bg-text-muted",
  InProgress: "bg-primary",
  Completed: "bg-success",
  AtRisk: "bg-warning",
  Delayed: "bg-warning",
  Unassigned: "bg-danger",
};

interface ScheduleAppointmentCardProps {
  appointment: ScheduleAppointment;
  draggable: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onClick?: () => void;
  /** Side-by-side placement when this card's time window overlaps another in the same lane. */
  column?: number;
  columnCount?: number;
}

export function ScheduleAppointmentCard({
  appointment,
  draggable,
  onDragStart,
  onDragEnd,
  onClick,
  column = 0,
  columnCount = 1,
}: ScheduleAppointmentCardProps) {
  const fullWidth = Math.max(appointment.durationMinutes * MINUTE_WIDTH_PX, 48);
  const columnWidth = columnCount > 1 ? Math.max(fullWidth / columnCount, 40) : fullWidth;
  const left = (appointment.startMinutes - TIMELINE_START_MINUTES) * MINUTE_WIDTH_PX + column * columnWidth;
  const width = columnCount > 1 ? columnWidth - 3 : columnWidth;
  const showPriorityFlag = appointment.priority === "P1" || appointment.priority === "P2";

  return (
    <div
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onClick={onClick}
      title={`${appointment.inspectionTypeName} · ${appointment.permitNumber} · ${appointment.windowLabel}`}
      className={`absolute top-1 flex h-[64px] flex-col justify-center overflow-hidden rounded-md border px-2 py-1 text-left shadow-[var(--shadow-card)] ${
        draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
      } border-border-strong bg-surface hover:border-primary`}
      style={{ left, width }}
    >
      <div className="flex items-center gap-1">
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_CLASS[appointment.status] ?? "bg-text-muted"}`} />
        {showPriorityFlag && (
          <span className="rounded-sm bg-danger-bg px-1 text-[10px] font-[650] text-danger">
            {appointment.priority}
          </span>
        )}
        <span className="truncate text-[12px] font-[650] text-text-primary">
          {appointment.inspectionTypeName}
        </span>
      </div>
      <span className="truncate text-metadata text-text-muted">{appointment.permitNumber}</span>
      <span className="truncate text-metadata text-text-muted">{appointment.windowLabel}</span>
    </div>
  );
}
