import { CLIENT_COLUMNS, CLIENT_STATUSES, countByStatus, type ClientStatus, type ClientTestCase } from "@/server/p2/test-pack/client-test-cases";

/**
 * The client-facing HTML evidence deck: a title, a one-line scope, the
 * TC-01 to TC-19 table (the same rows as P2_Test_Cases.xlsx) and the status
 * totals. Nothing else. Rows come from buildClientTestCases, which reads only
 * recorded evidence.
 */

export const DECK_TITLE = "P2 Inspection Scheduling Agent — Test Cases";
export const DECK_SCOPE =
  "Fixed 25-inspection test pack and small targeted scenarios; proposals only — pending supervisor approval, no Accela update or applicant notification.";

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const STATUS_CLASS: Record<ClientStatus, string> = {
  Pass: "pass",
  Fail: "fail",
  "Not Run": "notrun",
  "Pending Approval": "pending",
  "Needs Client Clarification": "clarify",
};

export const chip = (status: ClientStatus) => `<span class="chip ${STATUS_CLASS[status]}">${esc(status)}</span>`;

export function renderDeck(rows: ClientTestCase[], generatedAt: string): string {
  const counts = countByStatus(rows);
  const generated = (() => {
    const d = new Date(generatedAt);
    return Number.isNaN(d.getTime()) ? generatedAt : d.toISOString().slice(0, 10);
  })();
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>P2 Test Cases</title>
<style>
:root{--navy:#0b2545;--blue:#1d5fa8;--white:#ffffff;--green:#e3f4e8;--green-ink:#1d6b35;--yellow:#fdf6d8;--yellow-ink:#7a5a00;--gray:#f2f4f7;--line:#d9dee6;--ink:#1c2533;--muted:#5b6778;--red:#fbe7e7;--red-ink:#a12626}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--gray);color:var(--ink);font:14px/1.45 "Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif}
main{max-width:1320px;margin:0 auto;padding:24px 16px}
header{background:var(--navy);color:#fff;border-radius:12px;padding:24px 28px;margin-bottom:16px}
h1{margin:0 0 6px;font-size:26px;line-height:1.2}header p{margin:0;color:#cfe0f5}header .meta{margin-top:8px;font-size:12px;color:#a9c6ea}
.totals{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 14px}
.total{background:var(--white);border:1px solid var(--line);border-radius:10px;padding:8px 12px;display:flex;gap:8px;align-items:center}
.total strong{font-size:18px;color:var(--navy)}
.table-wrap{overflow-x:auto;background:var(--white);border:1px solid var(--line);border-radius:12px}
table{border-collapse:collapse;width:100%;font-size:13px;min-width:1100px}
th{background:var(--navy);color:#fff;text-align:left;font-weight:600;padding:9px 10px;vertical-align:bottom;position:sticky;top:0}
td{padding:9px 10px;border-top:1px solid var(--line);vertical-align:top}
tbody tr:nth-child(even) td{background:#fafbfd}
td:first-child{font-weight:700;color:var(--navy);white-space:nowrap}
.chip{display:inline-block;border-radius:999px;padding:2px 10px;font-size:12px;font-weight:700;white-space:nowrap;border:1px solid transparent}
.chip.pass{background:var(--green);color:var(--green-ink);border-color:#b8e0c4}.chip.fail{background:var(--red);color:var(--red-ink);border-color:#f0c2c2}
.chip.notrun{background:var(--gray);color:var(--muted);border-color:var(--line)}.chip.pending,.chip.clarify{background:var(--yellow);color:var(--yellow-ink);border-color:#efdf9c}
@media (max-width:640px){main{padding:16px}header{padding:18px}h1{font-size:21px}}
@media print{body{background:#fff}th{position:static}}
</style></head>
<body><main>
<header><h1>${esc(DECK_TITLE)}</h1><p>${esc(DECK_SCOPE)}</p><p class="meta">Updated ${esc(generated)}</p></header>
<section class="totals" aria-label="Status totals">${CLIENT_STATUSES.map((s) => `<div class="total">${chip(s)}<strong>${counts[s]}</strong></div>`).join("")}</section>
<div class="table-wrap"><table><thead><tr>${CLIENT_COLUMNS.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows
    .map(
      (r) =>
        `<tr><td>${esc(r.id)}</td><td>${esc(r.category)}</td><td>${esc(r.priority)}</td><td>${esc(r.description)}</td><td>${esc(r.testData)}</td><td>${esc(r.expected)}</td><td>${esc(r.actual)}</td><td>${chip(r.status)}</td></tr>`,
    )
    .join("")}</tbody></table></div>
</main></body></html>`;
}
