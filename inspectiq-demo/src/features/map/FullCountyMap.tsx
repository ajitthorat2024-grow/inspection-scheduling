"use client";

import { useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { Compass, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import { DISTRICT_LABELS } from "@/types";
import type { DistrictId, MapMarker } from "@/types";
import type { ScenarioStage } from "@/data/scenario-state";
import type { Inspection } from "@/types";
import { INSPECTORS } from "@/data/inspectors";
import { formatDuration, formatMiles } from "@/lib/format";
import {
  getSelectedInspectionRecord,
  getSelectedInspectorRecord,
  type DistrictSummary,
  type FullMapRoute,
} from "@/features/map/selectors";

type Point = { x: number; y: number };

/**
 * Hand-authored irregular polygons — deterministic, not real GIS data (no
 * paid map API per requirement #10). Shapes occupy roughly the same overall
 * arrangement as the old rectangular zones (Huntersville north, Charlotte
 * center, Matthews east, Pineville south, Steele Creek west) but with
 * organic, visually-connected edges instead of right angles.
 */
const DISTRICT_POLYGONS: Record<DistrictId, Point[]> = {
  huntersville: [
    { x: 260, y: 20 }, { x: 520, y: 10 }, { x: 660, y: 70 }, { x: 600, y: 160 },
    { x: 460, y: 175 }, { x: 340, y: 150 }, { x: 280, y: 95 },
  ],
  charlotte: [
    { x: 460, y: 175 }, { x: 600, y: 160 }, { x: 670, y: 225 }, { x: 660, y: 320 },
    { x: 500, y: 365 }, { x: 390, y: 320 }, { x: 350, y: 240 },
  ],
  matthews: [
    { x: 670, y: 225 }, { x: 830, y: 140 }, { x: 960, y: 200 }, { x: 950, y: 360 },
    { x: 780, y: 420 }, { x: 640, y: 350 }, { x: 660, y: 320 },
  ],
  pineville: [
    { x: 500, y: 365 }, { x: 660, y: 320 }, { x: 700, y: 410 }, { x: 610, y: 470 },
    { x: 430, y: 480 }, { x: 370, y: 420 },
  ],
  steelecreek: [
    { x: 280, y: 95 }, { x: 340, y: 150 }, { x: 350, y: 240 }, { x: 390, y: 320 },
    { x: 370, y: 420 }, { x: 200, y: 440 }, { x: 60, y: 380 }, { x: 40, y: 220 },
    { x: 90, y: 110 }, { x: 180, y: 70 },
  ],
};

const COUNTY_BOUNDARY: Point[] = [
  { x: 30, y: 60 }, { x: 220, y: 15 }, { x: 520, y: 5 }, { x: 680, y: 40 },
  { x: 900, y: 90 }, { x: 975, y: 220 }, { x: 955, y: 380 }, { x: 830, y: 455 },
  { x: 620, y: 490 }, { x: 380, y: 495 }, { x: 180, y: 460 }, { x: 45, y: 340 },
  { x: 20, y: 180 },
];

function pointsAttr(points: Point[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(" ");
}

function computeBounds(points: Point[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

const DISTRICT_BOUNDS = Object.fromEntries(
  (Object.entries(DISTRICT_POLYGONS) as [DistrictId, Point[]][]).map(([id, poly]) => [id, computeBounds(poly)]),
) as Record<DistrictId, ReturnType<typeof computeBounds>>;

const BOUNDS_INSET = 0.16;

function project(district: DistrictId, relX: number, relY: number): Point {
  const b = DISTRICT_BOUNDS[district];
  const w = b.maxX - b.minX;
  const h = b.maxY - b.minY;
  return {
    x: b.minX + w * BOUNDS_INSET + relX * w * (1 - BOUNDS_INSET * 2),
    y: b.minY + h * BOUNDS_INSET + relY * h * (1 - BOUNDS_INSET * 2),
  };
}

/**
 * Sits in the bounding box's top margin, which is outside the region
 * `project()` ever places a marker in (markers are confined to the inset
 * BOUNDS_INSET..1-BOUNDS_INSET band) — guarantees the label never collides
 * with a marker, regardless of how many land nearby.
 */
function districtLabelAnchor(district: DistrictId): Point {
  const b = DISTRICT_BOUNDS[district];
  return {
    x: (b.minX + b.maxX) / 2,
    y: b.minY + (b.maxY - b.minY) * (BOUNDS_INSET * 0.5),
  };
}

const TOKEN_TO_HEX: Record<string, string> = {
  success: "var(--success)",
  primary: "var(--primary)",
  warning: "var(--warning)",
  danger: "var(--danger)",
  "border-strong": "var(--border-strong)",
};

const BASE_VIEWBOX = { x: 0, y: 0, w: 1000, h: 500 };
const MIN_VIEWBOX_W = 220;
const MIN_VIEWBOX_H = 110;
const FIT_PADDING = 48;

function clampViewBox(vb: { x: number; y: number; w: number; h: number }) {
  const w = Math.min(BASE_VIEWBOX.w, Math.max(MIN_VIEWBOX_W, vb.w));
  const h = Math.min(BASE_VIEWBOX.h, Math.max(MIN_VIEWBOX_H, vb.h));
  const x = Math.min(BASE_VIEWBOX.w - w, Math.max(0, vb.x));
  const y = Math.min(BASE_VIEWBOX.h - h, Math.max(0, vb.y));
  return { x, y, w, h };
}

const LEGEND_ITEMS: { shape: "circle" | "diamond" | "avatar"; color: string; label: string }[] = [
  { shape: "circle", color: "var(--border-strong)", label: "Scheduled" },
  { shape: "circle", color: "var(--success)", label: "Completed" },
  { shape: "circle", color: "var(--primary)", label: "In progress" },
  { shape: "diamond", color: "var(--warning)", label: "At risk" },
  { shape: "diamond", color: "var(--danger)", label: "Critical / unassigned" },
  { shape: "avatar", color: "var(--primary)", label: "Inspector" },
];

interface TooltipState {
  x: number;
  y: number;
  containerWidth: number;
  lines: { label: string; value: string }[];
  title: string;
}

interface FullCountyMapProps {
  markers: MapMarker[];
  inspections: Inspection[];
  stage: ScenarioStage;
  routes?: FullMapRoute[];
  showRoutes?: boolean;
  districtFills?: Partial<Record<DistrictId, string>>;
  showDistrictBoundaries?: boolean;
  districtSummaries?: DistrictSummary[];
  showDistrictSummaries?: boolean;
  selectedMarkerId?: string | null;
  onMarkerSelect?: (marker: MapMarker) => void;
  onClearFilters?: () => void;
  hasActiveFilters?: boolean;
  /** Chrome toggles for embedding this map in smaller panels (Overview, Inspector Detail, recovery maps) without crowding them. All default on, matching the full Map screen's original behavior. */
  showLegend?: boolean;
  /** The legend defaults to bottom-left; some screens (Control Tower) already put their own overlay there, so this lets them move it to the free corner instead. */
  legendPosition?: "bottom-left" | "bottom-right";
  showZoomControls?: boolean;
  showNorthIndicator?: boolean;
}

export function FullCountyMap({
  markers,
  inspections,
  stage,
  routes = [],
  showRoutes = false,
  districtFills,
  showDistrictBoundaries = true,
  districtSummaries = [],
  showDistrictSummaries = false,
  selectedMarkerId = null,
  onMarkerSelect,
  onClearFilters,
  hasActiveFilters = false,
  showLegend = true,
  legendPosition = "bottom-left",
  showZoomControls = true,
  showNorthIndicator = true,
}: FullCountyMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewBox, setViewBox] = useState(BASE_VIEWBOX);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const routedInspectionIds = useMemo(() => {
    const ids = new Set<string>();
    if (!showRoutes) return ids;
    for (const route of routes) {
      for (const point of route.points) ids.add(point.inspectionId);
    }
    return ids;
  }, [routes, showRoutes]);

  function zoomBy(factor: number) {
    setViewBox((vb) => {
      const cx = vb.x + vb.w / 2;
      const cy = vb.y + vb.h / 2;
      const w = vb.w * factor;
      const h = vb.h * factor;
      return clampViewBox({ x: cx - w / 2, y: cy - h / 2, w, h });
    });
  }

  function fitToResults() {
    if (markers.length === 0) {
      setViewBox(BASE_VIEWBOX);
      return;
    }
    const projected = markers.map((m) => project(m.district, m.relX, m.relY));
    const xs = projected.map((p) => p.x);
    const ys = projected.map((p) => p.y);
    const minX = Math.min(...xs) - FIT_PADDING;
    const maxX = Math.max(...xs) + FIT_PADDING;
    const minY = Math.min(...ys) - FIT_PADDING;
    const maxY = Math.max(...ys) + FIT_PADDING;
    setViewBox(clampViewBox({ x: minX, y: minY, w: maxX - minX, h: maxY - minY }));
  }

  function handleMarkerHover(event: ReactMouseEvent, marker: MapMarker) {
    const containerRect = containerRef.current?.getBoundingClientRect();
    if (!containerRect) return;
    const x = event.clientX - containerRect.left;
    const y = event.clientY - containerRect.top;
    const containerWidth = containerRect.width;

    if (marker.kind === "inspection") {
      const record = getSelectedInspectionRecord(marker.id, inspections);
      if (!record) return;
      setTooltip({
        x,
        y,
        containerWidth,
        title: `${record.permitNumber} · ${record.inspectionTypeName}`,
        lines: [
          { label: "Window", value: record.windowLabel },
          { label: "Inspector", value: record.assignedInspectorName },
          { label: "Status", value: record.status },
        ],
      });
    } else {
      const record = getSelectedInspectorRecord(marker.id, stage, inspections);
      if (!record) return;
      setTooltip({
        x,
        y,
        containerWidth,
        title: record.name,
        lines: [
          { label: "Status", value: record.status },
          { label: "Next", value: record.nextActivity },
        ],
      });
    }
  }

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-canvas">
      <svg
        viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
        className="h-full w-full"
        role="img"
        aria-label="Live operations map of Mecklenburg County"
      >
        <polygon
          points={pointsAttr(COUNTY_BOUNDARY)}
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth={2}
          strokeLinejoin="round"
        />

        {/* Schematic primary roads: white line over a subtle gray casing, per Map System §6.1 */}
        <g aria-hidden strokeLinecap="round">
          <line x1={500} y1={15} x2={500} y2={485} stroke="var(--border)" strokeWidth={6} />
          <line x1={500} y1={15} x2={500} y2={485} stroke="var(--surface)" strokeWidth={3} />
          <line x1={50} y1={260} x2={950} y2={260} stroke="var(--border)" strokeWidth={6} />
          <line x1={50} y1={260} x2={950} y2={260} stroke="var(--surface)" strokeWidth={3} />
        </g>

        {(Object.entries(DISTRICT_POLYGONS) as [DistrictId, Point[]][]).map(([id, poly]) => {
          const anchor = districtLabelAnchor(id);
          const summary = districtSummaries.find((s) => s.district === id);
          const showSummary = showDistrictSummaries && Boolean(summary);
          const summaryText = summary
            ? `${summary.inspectionCount} insp · ${summary.activeInspectorCount} on duty${
                summary.atRiskCount > 0 ? ` · ${summary.atRiskCount} at risk` : ""
              }`
            : "";
          const labelWidth = DISTRICT_LABELS[id].length * 7.5;
          const summaryWidth = summaryText.length * 5.6;
          const boxWidth = Math.max(labelWidth, summaryWidth) + 16;
          const boxHeight = showSummary ? 36 : 20;

          return (
            <g key={id}>
              <polygon
                points={pointsAttr(poly)}
                fill={districtFills?.[id] ?? "var(--map-land)"}
                fillOpacity={districtFills?.[id] ? 1 : 0.08}
                stroke={showDistrictBoundaries ? "var(--map-boundary)" : "none"}
                strokeWidth={1}
                strokeLinejoin="round"
              />
              {/* Label backing so text stays legible over markers/roads underneath;
                  anchored in the bounding-box top margin, outside project()'s marker zone. */}
              <rect
                x={anchor.x - boxWidth / 2}
                y={anchor.y - 12}
                width={boxWidth}
                height={boxHeight}
                rx={6}
                fill="var(--surface)"
                fillOpacity={0.92}
                stroke="var(--border)"
                strokeWidth={1}
              />
              <text
                x={anchor.x}
                y={anchor.y + 2}
                textAnchor="middle"
                fontSize={13}
                fontWeight={650}
                fill="var(--text-secondary)"
              >
                {DISTRICT_LABELS[id]}
              </text>
              {showSummary && (
                <text x={anchor.x} y={anchor.y + 18} textAnchor="middle" fontSize={10} fill="var(--text-muted)">
                  {summaryText}
                </text>
              )}
            </g>
          );
        })}

        {showRoutes &&
          routes.map((route) => {
            const completedPoints = route.points.filter((p) => p.completed);
            const lastCompletedIndex = route.points.reduce(
              (last, p, index) => (p.completed ? index : last),
              -1,
            );
            const remainingPoints = route.points.slice(Math.max(0, lastCompletedIndex));

            return (
              <g key={route.id}>
                {completedPoints.length > 1 && (
                  <polyline
                    points={pointsAttr(completedPoints.map((p) => project(p.district, p.relX, p.relY)))}
                    fill="none"
                    stroke="var(--border-strong)"
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    opacity={0.8}
                  />
                )}
                {remainingPoints.length > 1 && (
                  <polyline
                    points={pointsAttr(remainingPoints.map((p) => project(p.district, p.relX, p.relY)))}
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth={3}
                    opacity={0.85}
                  />
                )}
                {route.points.map((point) => {
                  const { x, y } = project(point.district, point.relX, point.relY);
                  const fill = point.completed ? "var(--border-strong)" : "var(--primary)";
                  return (
                    <g key={point.inspectionId}>
                      <circle cx={x} cy={y} r={10} fill={fill} stroke="var(--surface)" strokeWidth={2} />
                      <text
                        x={x}
                        y={y + 3.5}
                        textAnchor="middle"
                        fontSize={9.5}
                        fontWeight={650}
                        fill="var(--surface)"
                      >
                        {point.sequence}
                      </text>
                    </g>
                  );
                })}
                {route.points.length > 0 &&
                  (() => {
                    const first = project(route.points[0].district, route.points[0].relX, route.points[0].relY);
                    return (
                      <text
                        x={first.x}
                        y={first.y - 16}
                        textAnchor="middle"
                        fontSize={10}
                        fontWeight={650}
                        fill="var(--text-secondary)"
                      >
                        {route.inspectorName} · {formatMiles(route.totalMiles)} · {formatDuration(route.totalMinutes)}
                      </text>
                    );
                  })()}
              </g>
            );
          })}

        {markers.map((marker) => {
          if (showRoutes && routedInspectionIds.has(marker.id)) return null;

          const { x, y } = project(marker.district, marker.relX, marker.relY);
          const color = TOKEN_TO_HEX[marker.colorToken] ?? TOKEN_TO_HEX["border-strong"];
          const isSelected = marker.id === selectedMarkerId;
          const halo = isSelected ? (
            <circle cx={x} cy={y} r={marker.kind === "inspector" ? 20 : 14} fill="none" stroke="var(--focus)" strokeWidth={2.5} />
          ) : null;

          const shared = {
            onClick: onMarkerSelect ? () => onMarkerSelect(marker) : undefined,
            onMouseEnter: (e: ReactMouseEvent) => handleMarkerHover(e, marker),
            onMouseLeave: () => setTooltip(null),
            style: { cursor: onMarkerSelect ? "pointer" : "default" },
          };

          if (marker.kind === "inspector") {
            const inspector = INSPECTORS.find((i) => i.id === marker.id);
            const initials = inspector?.avatar ?? "?";
            return (
              <g key={marker.id} data-marker-id={marker.id} data-marker-kind={marker.kind} {...shared}>
                {halo}
                <circle cx={x} cy={y} r={14} fill="var(--surface)" stroke={color} strokeWidth={3} />
                <text x={x} y={y + 4} textAnchor="middle" fontSize={10.5} fontWeight={650} fill="var(--text-primary)">
                  {initials}
                </text>
              </g>
            );
          }

          if (marker.shape === "diamond") {
            const half = 7;
            return (
              <g key={marker.id} data-marker-id={marker.id} data-marker-kind={marker.kind} {...shared}>
                {halo}
                <polygon
                  points={`${x},${y - half} ${x + half},${y} ${x},${y + half} ${x - half},${y}`}
                  fill={color}
                  stroke="var(--surface)"
                  strokeWidth={2}
                />
              </g>
            );
          }

          return (
            <g key={marker.id} data-marker-id={marker.id} data-marker-kind={marker.kind} {...shared}>
              {halo}
              <circle cx={x} cy={y} r={6} fill={color} stroke="var(--surface)" strokeWidth={2} />
            </g>
          );
        })}
      </svg>

      {/* North indicator */}
      {showNorthIndicator && (
        <div className="absolute left-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface shadow-[var(--shadow-card)]" aria-hidden>
          <Compass size={16} strokeWidth={1.75} className="text-text-secondary" />
        </div>
      )}

      {/* Zoom / fit controls, stacked below the screen's layer switcher */}
      {showZoomControls && (
        <div className="absolute right-3 top-14 flex flex-col overflow-hidden rounded-md border border-border bg-surface shadow-[var(--shadow-card)]">
          <button
            type="button"
            aria-label="Zoom in"
            title="Zoom in"
            onClick={() => zoomBy(1 / 1.35)}
            className="flex h-8 w-8 items-center justify-center border-b border-border text-text-secondary hover:bg-surface-subtle"
          >
            <ZoomIn size={15} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            title="Zoom out"
            onClick={() => zoomBy(1.35)}
            className="flex h-8 w-8 items-center justify-center border-b border-border text-text-secondary hover:bg-surface-subtle"
          >
            <ZoomOut size={15} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            aria-label="Fit to results"
            title="Fit to results"
            onClick={fitToResults}
            className="flex h-8 w-8 items-center justify-center text-text-secondary hover:bg-surface-subtle"
          >
            <Maximize2 size={14} strokeWidth={1.75} />
          </button>
        </div>
      )}

      {/* Persistent legend. "bottom-right" is for screens (Control Tower) that
          already put their own status bar at bottom-left — stacked above it
          with bottom-16 rather than beside it, since the map area is often
          too narrow to fit both a status bar and a 420px-wide legend
          side by side without overlapping. */}
      {showLegend && (
        <div
          className={`absolute flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border bg-surface px-3 py-2 text-metadata text-text-secondary shadow-[var(--shadow-card)] ${
            legendPosition === "bottom-right" ? "bottom-16 right-3" : "bottom-3 left-3"
          }`}
          style={{ maxWidth: 420 }}
        >
          {LEGEND_ITEMS.map((item) => (
            <span key={item.label} className="flex items-center gap-1.5">
              <LegendGlyph shape={item.shape} color={item.color} />
              {item.label}
            </span>
          ))}
        </div>
      )}

      {tooltip && (
        <div
          className="pointer-events-none absolute z-20 w-56 rounded-md border border-border bg-surface px-3 py-2 text-metadata shadow-[var(--shadow-overlay)]"
          style={{ left: Math.min(tooltip.x + 12, tooltip.containerWidth - 230), top: tooltip.y + 12 }}
        >
          <p className="text-body-strong text-text-primary">{tooltip.title}</p>
          {tooltip.lines.map((line) => (
            <p key={line.label} className="text-text-secondary">
              <span className="text-text-muted">{line.label}:</span> {line.value}
            </p>
          ))}
        </div>
      )}

      {markers.length === 0 && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-canvas/80">
          <p className="text-body-strong text-text-primary">No locations match these filters.</p>
          {onClearFilters && hasActiveFilters && (
            <button type="button" onClick={onClearFilters} className="text-body-strong text-primary hover:underline">
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function LegendGlyph({ shape, color }: { shape: "circle" | "diamond" | "avatar"; color: string }) {
  if (shape === "avatar") {
    return (
      <span
        className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-2"
        style={{ borderColor: color }}
      />
    );
  }
  if (shape === "diamond") {
    return <span className="h-2.5 w-2.5 shrink-0 rotate-45" style={{ backgroundColor: color }} />;
  }
  return <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />;
}
