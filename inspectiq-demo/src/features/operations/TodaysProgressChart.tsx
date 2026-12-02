"use client";

import {
  Bar,
  BarChart,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from "recharts";
import type { ProgressBucket } from "@/features/operations/selectors";

interface TodaysProgressChartProps {
  buckets: ProgressBucket[];
}

interface TooltipPayloadItem {
  payload: ProgressBucket;
}

function ProgressTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) return null;
  const bucket = payload[0].payload;
  const planned = bucket.completed + bucket.remaining;

  return (
    <div className="rounded-md border border-border bg-surface px-3 py-2 text-[13px] shadow-[var(--shadow-overlay)]">
      <p className="text-body-strong text-text-primary">{bucket.hourLabel} o&apos;clock</p>
      <p className="text-text-secondary">Planned: {planned}</p>
      <p className="text-text-secondary">Completed: {bucket.completed}</p>
      <p className="text-text-secondary">At risk: {bucket.atRisk}</p>
    </div>
  );
}

const hasAnyData = (buckets: ProgressBucket[]) =>
  buckets.some((bucket) => bucket.completed + bucket.remaining > 0);

export function TodaysProgressChart({ buckets }: TodaysProgressChartProps) {
  if (!hasAnyData(buckets)) {
    return (
      <div className="flex h-[180px] flex-col rounded-lg border border-border bg-surface">
        <div className="border-b border-border px-4 py-3">
          <span className="text-panel-title text-text-primary">Today&apos;s progress</span>
        </div>
        <div className="flex flex-1 items-center justify-center">
          <p className="text-body text-text-secondary">No inspections are scheduled today.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-[180px] flex-col rounded-lg border border-border bg-surface">
      <div className="border-b border-border px-4 py-2">
        <span className="text-panel-title text-text-primary">Today&apos;s progress</span>
      </div>
      <div className="min-h-0 flex-1 px-2 py-1">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={buckets} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
            <XAxis
              dataKey="hourLabel"
              tickLine={false}
              axisLine={{ stroke: "var(--border)" }}
              tick={{ fontSize: 11, fill: "var(--text-muted)" }}
            />
            <Tooltip content={<ProgressTooltip />} />
            <Legend
              verticalAlign="top"
              align="left"
              iconType="circle"
              wrapperStyle={{ fontSize: 11, color: "var(--text-secondary)" }}
            />
            <ReferenceLine x="7" stroke="var(--primary)" strokeWidth={2} />
            <Bar dataKey="completed" name="Completed" stackId="a" fill="var(--success)" />
            <Bar
              dataKey="remaining"
              name="Planned"
              stackId="a"
              fill="var(--primary)"
              radius={[2, 2, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
