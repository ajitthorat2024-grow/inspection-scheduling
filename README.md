# P2 Inspection Scheduling Agent — Locked POC Scope

## 1. Purpose

Build a **Foundry Inspection Scheduling Agent** for the supplied daily inspection data.

For a selected date, the agent will:

- read the inspection and inspector data;
- propose an inspector and time order for each inspection;
- explain why each proposal was made;
- show items that cannot be safely scheduled; and
- compare the proposal with the current Accela assignment in the source file.

This is a POC for review. It does not update Accela.

## 2. POC inputs

Use only these source files for the POC result:

- `Inspection_Data_I2I_High_Load_20pct.xlsx`
  - `Inspections Due`
  - `Inspector-Discipline`
  - `Inspector-District`
- `Current Inspector Assignment Logic.js`

The Excel workbook is POC input data. Do not use old synthetic data, external maps, routing APIs, Accela APIs, or hidden fallback data.

## 3. Business understanding

The current assignment process is:

1. A record can have one or more inspections.
2. Each record has an inspection team.
3. The inspection team and record details identify the required discipline.
4. The inspection district comes from the record / parcel information in the supplied data.
5. Inspectors can have several disciplines and districts.
6. The current Accela logic selects the first inspector that matches the required discipline and district.

P2 must improve the last step. The agent should review all available information and propose a workable daily schedule instead of simply selecting the first matching inspector.

## 4. Agent decision order

The Foundry agent must apply this order:

1. **Correct discipline** — mandatory. Never assign an inspector without the required discipline.
2. **Working time including travel** — mandatory. Do not exceed the POC working day.
3. **District match** — preferred whenever possible.
4. **Lower travel time** — preferred after the first three checks.

If the agent cannot establish a safe result from the supplied information, it must return `needs_clarification` or `unassigned`. It must not guess.

## 5. POC assumptions

These assumptions must be visible in the UI and included in every saved proposal:

| Assumption | POC value |
| --- | --- |
| Shift | 8:00 AM–3:00 PM |
| Default inspection duration | 15 minutes |
| Physical travel | 30 minutes before each physical inspection |
| Remote / LRI inspection | 0 travel minutes when identifiable from supplied data |
| Scheduled start time | Fixed when present in the input |
| Inspector availability | Available unless marked absent in the POC |
| Current assignment | Comparison baseline only; not the starting schedule |
| Missing district | Mark unresolved; do not derive from parcel-number prefix |

## 6. Agent-first implementation rule

The client requires an agent-led POC with **no client-specific programmatic components that decide the assignment or schedule**.

The Foundry agent decides:

- required discipline from the supplied reference logic and source data;
- eligible candidate assessment;
- proposed inspector;
- proposed time order;
- proposed handling when an inspector is marked absent; and
- plain-English explanation.

Code is allowed only for:

- importing and normalising the three workbook sheets;
- storing the supplied JavaScript as reference material;
- read-only agent tools that retrieve source-derived data;
- saving agent proposals, absence entries, and supervisor decisions;
- rendering the UI; and
- validating the agent response format.

Code must **not** independently map disciplines, filter candidates, rank inspectors, calculate a schedule, calculate recovery options, or create hidden rules that change the agent result.

## 7. Data to store locally for the POC

Create source-derived local tables or JSON collections:

- `p2_inspections`
- `p2_inspector_disciplines`
- `p2_inspector_districts`
- `p2_assignment_logic_reference`
- `p2_poc_assumptions`
- `p2_inspector_availability`
- `p2_schedule_proposals`
- `p2_supervisor_decisions`

Do not send the raw Excel workbook to the browser or to the agent in every request.

## 8. Required screens

### P2 Agent Workspace

- Date selector using dates present in the source data.
- Source data summary.
- Visible POC assumptions.
- **Create proposed schedule** action.
- **Mark inspector absent** action with inspector, date, and optional note.
- Clear agent progress and error states.

### Proposed Schedule

- Proposed time-ordered work per inspector.
- Inspection number, type, team, district, required discipline, travel time, and reason.
- Separate lane for unassigned and needs-clarification items.

### Current vs Proposed Assignment

- Current inspector from the source workbook.
- Proposed inspector from the agent.
- Same, changed, newly assigned, unassigned, or not comparable.
- Short reason.

### Unresolved Items

- Show only issues returned by the agent.
- State exactly what client input is required to resolve each issue.

### Proposal History and Approval

- Saved proposal date and time.
- Assumptions used.
- Absence entries used in the run.
- Supervisor approve/reject decision and note.

Approval records the review only. It must not write to Accela.

## 9. Absence handling for this POC

The user can mark an inspector absent for the selected date.

On the next agent run, the agent must:

- exclude the absent inspector from its new proposal;
- re-evaluate only from the supplied data and visible POC assumptions;
- show changes from the earlier proposal; and
- list inspections that are no longer safely schedulable.

Do not use the repository's old deterministic recovery engine. Do not add emergency, running-late, cancellation, webhook, or live-event handling in this POC.

## 10. Explicitly out of scope

- Accela API read or write integration
- Accela schedule update or booking
- GIS, map, route, or routing-service integration
- Notifications, webhooks, event bus, and live operational feeds
- Old synthetic inspections, inspectors, routes, or recovery scenarios
- Emergency, cancellation, no-show, and running-late workflows
- Production optimisation claims or production performance metrics

## 11. Open data issues to show honestly

- Some inspection team / discipline mappings require client confirmation.
- Some inspector names may not match across source sheets.
- Actual durations, individual shifts, and real availability are not present in the workbook.
- Some items may not have a usable team, discipline, or district.

These are not errors to hide. They must appear as unresolved items when they affect a proposal.

## 12. Acceptance criteria

- The P2 workflow loads the latest supplied workbook, not old demo data.
- The current JavaScript assignment logic is available to the agent as reference material.
- The agent creates the assignment and schedule; no deterministic scheduler decides the result.
- Every proposal contains source evidence and a short reason.
- Current workbook assignments are compared only, not preserved by default.
- Missing or uncertain information produces `needs_clarification` or `unassigned`.
- The absence button changes the next agent proposal without using a hidden recovery engine.
- No page claims that Accela was updated.
- No fake routes, metrics, or warning rows are shown.

## 13. Demo statement

> This POC uses the supplied inspection data and visible temporary assumptions for shift, duration, travel, and availability. The schedule is an agent proposal for supervisor review and comparison only. It does not update Accela.
