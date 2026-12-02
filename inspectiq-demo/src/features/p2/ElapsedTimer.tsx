"use client";

import { useEffect, useState } from "react";
import { formatDuration } from "@/features/p2/duration";

export { formatDuration };

/** Elapsed time of a run: ticks every second while it runs, fixed once it has finished. */
export function ElapsedTimer({ startedAt, finishedAt }: { startedAt: string; finishedAt: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (finishedAt) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [finishedAt]);
  const end = finishedAt ? Date.parse(finishedAt) : now;
  return (
    <span className="font-mono tabular-nums" aria-label="Elapsed time">
      {formatDuration(end - Date.parse(startedAt))}
    </span>
  );
}
