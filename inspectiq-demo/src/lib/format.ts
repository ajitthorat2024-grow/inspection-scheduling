/** Shared display-formatting helpers, per UX_SPECIFICATION.md §33 (Data Formatting Rules). */

export function formatClockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return remainder === 0 ? `${hours}h` : `${hours}h ${remainder}m`;
}

export function formatMiles(miles: number): string {
  return `${miles.toFixed(1)} mi`;
}
