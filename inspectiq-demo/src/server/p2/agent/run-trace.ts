import type { P2RunTrace, P2ScheduleRun } from "@/types/p2";

/**
 * Performance tracing for agent runs: counts and timings recorded by the
 * runners (plumbing only). Nothing here affects what the agent is asked or
 * decides.
 */

export type P2TraceDelta = Partial<Omit<P2RunTrace, "startedAt" | "finishedAt">>;

export function emptyTrace(startedAt: string): P2RunTrace {
  return {
    startedAt,
    finishedAt: null,
    modelRequests: 0,
    modelMs: 0,
    toolCalls: 0,
    toolMs: 0,
    toolResponseChars: 0,
    storageMs: 0,
    retries: 0,
    rateLimitWaits: 0,
    retryWaitMs: 0,
    timeouts: 0,
  };
}

/** Adds counters to the run's trace (creating it if the run has none). */
export function addTrace(run: P2ScheduleRun, delta: P2TraceDelta): P2ScheduleRun {
  const trace = run.trace ?? emptyTrace(new Date().toISOString());
  const next: P2RunTrace = { ...trace };
  for (const [key, value] of Object.entries(delta) as [keyof P2TraceDelta, number | undefined][]) {
    // Counters added later (e.g. timeouts) are absent on older traces.
    if (value) next[key] = (next[key] ?? 0) + value;
  }
  return { ...run, trace: next };
}

/** Accumulates measurements between the runner's run writes, so tracing adds no extra storage writes. */
export class TraceAccumulator {
  private pending: Required<P2TraceDelta> = TraceAccumulator.zero();

  private static zero(): Required<P2TraceDelta> {
    return {
      modelRequests: 0,
      modelMs: 0,
      toolCalls: 0,
      toolMs: 0,
      toolResponseChars: 0,
      storageMs: 0,
      retries: 0,
      rateLimitWaits: 0,
      retryWaitMs: 0,
      timeouts: 0,
    };
  }

  add(delta: P2TraceDelta): void {
    for (const [key, value] of Object.entries(delta) as [keyof P2TraceDelta, number | undefined][]) {
      if (value) this.pending[key] += value;
    }
  }

  /** Times an async call and records it under `field`. */
  async time<T>(field: "modelMs" | "toolMs" | "storageMs", work: () => Promise<T>): Promise<T> {
    const started = performance.now();
    try {
      return await work();
    } finally {
      this.add({ [field]: Math.round(performance.now() - started) });
    }
  }

  /** Returns and clears what has accumulated since the last flush. */
  flush(): P2TraceDelta {
    const out = this.pending;
    this.pending = TraceAccumulator.zero();
    return out;
  }
}
