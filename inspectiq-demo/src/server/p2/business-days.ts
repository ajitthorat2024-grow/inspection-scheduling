/**
 * Business-day calendar arithmetic for the POC (Monday–Friday, no holiday
 * calendar). Pure date math on YYYY-MM-DD strings in UTC, so results never
 * depend on the server's time zone. It lists dates only; it never decides
 * which day, inspector, or time an inspection gets — the agent does.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function toUtc(date: string): Date {
  if (!ISO_DATE.test(date)) throw new Error(`Not a YYYY-MM-DD date: ${date}`);
  return new Date(`${date}T00:00:00Z`);
}

export function addDays(date: string, days: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday–Friday. Saturday and Sunday are excluded; there is no holiday calendar in this POC. */
export function isBusinessDay(date: string): boolean {
  const day = toUtc(date).getUTCDay();
  return day !== 0 && day !== 6;
}

/** The `count` business days after `date`, in date order (Friday → next Monday, …). */
export function nextBusinessDays(date: string, count: number): string[] {
  const out: string[] = [];
  for (let d = addDays(date, 1); out.length < count; d = addDays(d, 1)) {
    if (isBusinessDay(d)) out.push(d);
  }
  return out;
}

/** "Mon 28 Sep 2026". */
export function formatDay(date: string): string {
  return toUtc(date).toLocaleDateString("en-US", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** Number of business days searched after the original day when no safe slot exists on it. */
export const NEXT_AVAILABLE_SEARCH_BUSINESS_DAYS = 5;

/** The original day plus the next-available search window, in date order. */
export function schedulingWindow(originalDate: string): { originalDate: string; searchDays: string[] } {
  return { originalDate, searchDays: nextBusinessDays(originalDate, NEXT_AVAILABLE_SEARCH_BUSINESS_DAYS) };
}
