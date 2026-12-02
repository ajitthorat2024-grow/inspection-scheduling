/**
 * Stopping a running agent (supervisor "Stop"). Plumbing only: an abort
 * signal that interrupts the in-flight model request and any retry wait, and
 * checkpoints that stop the run before it asks the model or runs tools again.
 * Nothing the agent already saved is changed.
 */

export class RunStoppedError extends Error {
  constructor() {
    super("Stopped by the supervisor.");
    this.name = "RunStoppedError";
  }
}

export function throwIfStopped(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new RunStoppedError();
}

/** Waits `ms`, or rejects with RunStoppedError as soon as the run is stopped. */
export function sleepUnlessStopped(ms: number, signal: AbortSignal | undefined): Promise<void> {
  throwIfStopped(signal);
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(new RunStoppedError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Whether an error came from stopping the run (our own error, or the SDK's abort of the in-flight request). */
export function isStopError(err: unknown, signal: AbortSignal | undefined): boolean {
  return err instanceof RunStoppedError || (signal?.aborted === true && err instanceof Error);
}

// ── In-process registry: runs executing in this server process can be aborted at once ──

const registryKey = Symbol.for("inspectiq.p2.runControllers");
type GlobalWithRegistry = typeof globalThis & { [registryKey]?: Map<string, AbortController> };

function registry(): Map<string, AbortController> {
  return ((globalThis as GlobalWithRegistry)[registryKey] ??= new Map());
}

export function registerRunController(runId: string): AbortController {
  const controller = new AbortController();
  registry().set(runId, controller);
  return controller;
}

export function unregisterRunController(runId: string, controller: AbortController): void {
  if (registry().get(runId) === controller) registry().delete(runId);
}

/** Aborts a run executing in this process. Returns false if it runs elsewhere (e.g. the CLI), which notices the stored stop request instead. */
export function abortRegisteredRun(runId: string): boolean {
  const controller = registry().get(runId);
  if (!controller) return false;
  controller.abort();
  return true;
}
