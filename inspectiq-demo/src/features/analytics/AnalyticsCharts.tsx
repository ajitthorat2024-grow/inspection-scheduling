"use client";

import type { ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  CompliancePoint,
  InspectorUtilizationPoint,
  TradeVolumePoint,
  TravelByDistrictPoint,
} from "@/features/analytics/selectors";

function ChartFrame({ title, illustrative, children }: { title: string; illustrative?: boolean; children: ReactNode }) {
  return (
    <div className="flex h-[336px] flex-col rounded-lg border border-border bg-surface">
      <div className="border-b border-border px-4 py-2.5">
        <p className="text-panel-title text-text-primary">{title}</p>
        {illustrative && <p className="text-metadata text-text-muted">Illustrative demo estimate</p>}
      </div>
      <div className="min-h-0 flex-1 px-2 py-2" style={{ height: 280 }}>
        {children}
      </div>
    </div>
  );
}

export function ServiceWindowComplianceChart({ data }: { data: CompliancePoint[] }) {
  return (
    <ChartFrame title="Service-window compliance" illustrative>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="dayLabel"
            tickLine={false}
            axisLine={{ stroke: "var(--border)" }}
            tick={{ fontSize: 10, fill: "var(--text-muted)" }}
            interval={4}
          />
          <YAxis
            domain={[60, 100]}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 11, fill: "var(--text-muted)" }}
            width={32}
          />
          <Tooltip
            formatter={(value) => [`${value}%`, "On-time rate"]}
            contentStyle={{ fontSize: 12, borderColor: "var(--border)" }}
          />
          <Line
            type="monotone"
            dataKey="onTimeRatePercent"
            stroke="var(--primary)"
            strokeWidth={2}
            dot={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function TravelByDistrictChart({ data }: { data: TravelByDistrictPoint[] }) {
  return (
    <ChartFrame title="Travel by city">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 24, bottom: 0, left: 8 }}>
          <CartesianGrid stroke="var(--border)" horizontal={false} />
          <XAxis type="number" tickLine={false} axisLine={{ stroke: "var(--border)" }} tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
          <YAxis
            type="category"
            dataKey="district"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "var(--text-secondary)" }}
            width={64}
          />
          <Tooltip formatter={(value) => [`${value} min`, "Avg. travel"]} contentStyle={{ fontSize: 12, borderColor: "var(--border)" }} />
          <Bar dataKey="averageTravelMinutes" fill="var(--primary)" radius={[0, 3, 3, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

const TRADE_STATUS_COLORS = {
  completed: "var(--success)",
  inProgress: "var(--primary)",
  scheduled: "var(--border-strong)",
  atRisk: "var(--warning)",
  unassigned: "var(--danger)",
} as const;

export function InspectionVolumeByTradeChart({ data }: { data: TradeVolumePoint[] }) {
  return (
    <ChartFrame title="Inspection volume by trade">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="trade" tickLine={false} axisLine={{ stroke: "var(--border)" }} tick={{ fontSize: 11, fill: "var(--text-muted)" }} />
          <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--text-muted)" }} width={28} />
          <Tooltip contentStyle={{ fontSize: 12, borderColor: "var(--border)" }} />
          <Legend verticalAlign="top" align="left" iconType="circle" wrapperStyle={{ fontSize: 11, color: "var(--text-secondary)" }} />
          <Bar dataKey="completed" name="Completed" stackId="a" fill={TRADE_STATUS_COLORS.completed} />
          <Bar dataKey="inProgress" name="In progress" stackId="a" fill={TRADE_STATUS_COLORS.inProgress} />
          <Bar dataKey="scheduled" name="Scheduled" stackId="a" fill={TRADE_STATUS_COLORS.scheduled} />
          <Bar dataKey="atRisk" name="At risk" stackId="a" fill={TRADE_STATUS_COLORS.atRisk} />
          <Bar dataKey="unassigned" name="Unassigned" stackId="a" fill={TRADE_STATUS_COLORS.unassigned} radius={[2, 2, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

export function InspectorUtilizationChart({ data }: { data: InspectorUtilizationPoint[] }) {
  return (
    <ChartFrame title="Inspector utilization">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="name" tickLine={false} axisLine={{ stroke: "var(--border)" }} tick={{ fontSize: 10, fill: "var(--text-muted)" }} interval={0} angle={-30} textAnchor="end" height={50} />
          <YAxis domain={[0, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--text-muted)" }} width={32} />
          <Tooltip formatter={(value) => [`${value}%`, "Utilization"]} contentStyle={{ fontSize: 12, borderColor: "var(--border)" }} />
          <Bar dataKey="utilization" fill="var(--primary)" radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
