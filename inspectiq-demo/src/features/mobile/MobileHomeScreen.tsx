"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { MobileShell } from "@/features/mobile/MobileShell";
import { useScenarioStore } from "@/data/scenario-state";
import { getMobileHomeData } from "@/features/mobile/selectors";

export function MobileHomeScreen() {
  const inspections = useScenarioStore((s) => s.inspections);
  const router = useRouter();
  const data = useMemo(() => getMobileHomeData(inspections), [inspections]);
  const progressPercent = data.totalStops === 0 ? 0 : Math.round((data.completedCount / data.totalStops) * 100);

  return (
    <MobileShell title="Today" activeTab="route">
      <div className="px-4 pt-4">
        <h1 className="text-[22px] font-[650] text-text-primary">Good morning, {data.inspectorName.split(" ")[0]}</h1>
        <p className="text-body text-text-secondary">Friday, September 18</p>

        {data.routeUpdated && (
          <div className="mt-3 rounded-lg border border-primary bg-info-bg px-3 py-2.5">
            <p className="text-body-strong text-primary">
              Route updated at 7:13 AM · {data.addedStopCount} inspection{data.addedStopCount === 1 ? "" : "s"} added
            </p>
          </div>
        )}

        <div className="mt-3 rounded-lg border border-border bg-surface p-4">
          <p className="text-body-strong text-text-primary">Today&apos;s route</p>
          <p className="text-body text-text-secondary">{data.totalStops} inspections</p>
          <p className="mt-1 text-body text-text-secondary">
            {data.completedCount} completed · {data.remainingCount} remaining
          </p>
          <div className="mt-2 h-2 rounded-full bg-neutral-bg">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${progressPercent}%` }} />
          </div>
          <p className="mt-2 text-metadata text-text-muted">
            {data.milesRemainingLabel} remaining · {data.estimatedFinishLabel}
          </p>
        </div>

        {data.nextStop ? (
          <div className="mt-3 rounded-lg border border-border bg-surface p-4">
            <p className="text-metadata font-[650] text-text-muted">NEXT INSPECTION</p>
            <p className="mt-1 text-body-strong text-text-primary">{data.nextStop.inspectionTypeName}</p>
            <p className="text-body text-text-secondary">{data.nextStop.permitNumber}</p>
            <p className="text-body text-text-secondary">{data.nextStop.address}</p>
            <p className="mt-1 text-body text-text-secondary">Arrival window {data.nextStop.windowLabel}</p>
            <p className="text-metadata text-text-muted">{data.nextStopTravelLabel}</p>
            {data.nextStopApplicant && (
              <p className="mt-1 text-body text-text-secondary">Applicant: {data.nextStopApplicant}</p>
            )}
            <button
              type="button"
              onClick={() => router.push(`/mobile/inspector/inspections/${data.nextStop!.inspectionId}`)}
              className="mt-3 flex h-10 w-full items-center justify-center rounded-md bg-primary text-[14px] font-semibold text-white hover:bg-primary-hover"
            >
              Navigate
            </button>
            <button
              type="button"
              onClick={() => router.push(`/mobile/inspector/inspections/${data.nextStop!.inspectionId}`)}
              className="mt-2 flex h-10 w-full items-center justify-center rounded-md border border-border-strong text-[14px] font-semibold text-text-primary"
            >
              View permit
            </button>
          </div>
        ) : (
          <div className="mt-3 rounded-lg border border-border bg-surface p-4 text-center">
            <p className="text-body-strong text-text-primary">No further inspections today.</p>
          </div>
        )}

        {data.remainingStops.length > 0 && (
          <div className="mt-4">
            <p className="text-body-strong text-text-primary">Remaining route</p>
            <ul className="mt-2 flex flex-col gap-2">
              {data.remainingStops.map((stop) => (
                <li
                  key={stop.inspectionId}
                  onClick={() => router.push(`/mobile/inspector/inspections/${stop.inspectionId}`)}
                  className="rounded-lg border border-border bg-surface p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-neutral-bg text-[11px] font-[650] text-text-secondary">
                      {stop.sequence}
                    </span>
                    <span className="text-metadata text-text-muted">{stop.windowLabel}</span>
                  </div>
                  <p className="mt-1 text-body-strong text-text-primary">{stop.inspectionTypeName}</p>
                  <p className="text-metadata text-text-muted">{stop.permitNumber} · {stop.address}</p>
                  {stop.isReassigned && (
                    <p className="mt-1 text-metadata font-[650] text-primary">Added by supervisor</p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </MobileShell>
  );
}
