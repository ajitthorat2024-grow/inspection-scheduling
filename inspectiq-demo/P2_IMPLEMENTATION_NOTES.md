# P2 Implementation Notes — Foundry Inspection Scheduling Agent

Scope is the locked `../README.md` and `../P2_Claude_Implementation_Prompt.md`. The P2 POC lives at `/p2`; `/` redirects there. The old synthetic demo is hidden under `src/app/_legacy-demo/` (code kept, not routed, not imported by P2).

## Who decides what

| Decides | Where |
|---|---|
| Required discipline, candidate suitability, assignment, time order, travel, unresolved items, change explanations | The Scheduling Agent (one agent) |
| Approve / reject a proposal | The supervisor only, through `POST /api/p2/runs/[runId]/decision` (not an agent tool) |
| Explain one saved decision, on request | The read-only Explanation Agent (no tools; cannot change a schedule, approval or publish state) |
| Nothing is written to Accela | — |

Code only imports and normalises the workbook, provides read-only tools, stores data, renders the UI, and validates the agent's response **format, source references and summary counts**. A rejected save is returned to the agent to correct; code never changes an agent decision. There is no deterministic fallback: if the agent does not finalise, the run ends in the `error` state.

## Source files

Place in the repository `data/` folder (git-ignored; client data is never committed):

- `Inspection_Data_I2I_High_Load_20pct.xlsx` — sheets `Inspections Due`, `Inspector-Discipline`, `Inspector-District`.
- `Current Inspector Assignment Logic.js` — reference text given to the agent. It is never executed or converted to code.

`npm run p2:import` normalises the workbook into local JSON collections in `data/p2/` (`p2_inspections`, `p2_inspector_disciplines`, `p2_inspector_districts`, `p2_assignment_logic_reference`, `p2_poc_assumptions`, `p2_source_manifest`) and creates the runtime collections (`p2_inspector_availability`, `p2_schedule_proposals`, `p2_supervisor_decisions`, `p2_poc_scope`, `p2_explanations`). Normalisation is factual only: Excel dates and times are converted, `NULL` and blank become null, and ambiguous times such as `13:10 PM` become null with a note.

## POC assumptions

These are shown on the workspace, passed to the agent unchanged, and saved with every run (`src/server/p2/poc-assumptions.ts`):

- **Shift:** 08:00–15:00.
- **Inspection duration:** 15 minutes.
- **Travel:** 30 minutes before each physical inspection. A remote or LRI inspection needs no travel and can use any free 15-minute window.
- **Scheduled start time:** fixed when present in the data.
- **Inspector availability:** every listed inspector is available unless marked absent.
- **Current assignment:** a comparison baseline only.
- **Missing district:** marked unresolved, never derived from the parcel-number prefix.

## Agent runtime and Foundry setup

Runtime selection is configuration only; no model name is hard-coded.

- **Scheduling runtime under test: GPT-5 base** on the native Foundry agent `p2-inspection-scheduling-agent` (`P2_AGENT_RUNTIME=foundry-openai`, `AZURE_AI_MODEL_DEPLOYMENT_NAME=gpt-5`, `P2_AGENT_REASONING_EFFORT=medium`; agent name overridable with `P2_SCHEDULING_AGENT_NAME`). A changed instruction or tool set is registered as a new version of that agent on the next run.
- **Quality benchmark and fallback: Claude Opus 5** (`P2_AGENT_RUNTIME=claude`, `P2_CLAUDE_MODEL_DEPLOYMENT=claude-opus-5`), via the Claude Messages API (`@anthropic-ai/foundry-sdk`). Proved scheduling quality; too costly for repeated full runs.
- **Not acceptable:** GPT-5 mini (failed quality tests on the 93-row sample).
- Every runtime uses the same instructions, tools and validation.
- **Explanation Agent:** `p2-explanation-agent`, a Foundry prompt agent with no tools (`P2_EXPLANATION_MODEL_DEPLOYMENT`, default `AZURE_AI_MODEL_DEPLOYMENT_NAME`).
- **Authentication:** Microsoft Entra ID only (`DefaultAzureCredential`). Run `az login` with an account that has access to the Foundry project. No API keys.
- **Configuration:** copy `.env.example` to `.env.local` and set `AZURE_AI_PROJECT_ENDPOINT` plus the deployment names.
- **Batching:** the agent works through a date in batches of 25–40 decisions. It saves each batch and reads its own draft back, and a final save checks that the proposal is complete and its counts are correct.

### Compact decision contract

Each decision holds only structured fields: `inspectionNo`, `result`, `proposedInspectorId`, `startTime`, `endTime`, `travelMinutesBefore`, `requiredDiscipline`, `reasonCode`, `sourceRefs`, `comparisonWithCurrentAssignment`, `changeFromPreviousProposal` (one short sentence, revisions only) and, for `unassigned` only, `unassignedEvidence` (the qualified inspectors considered and each window checked with why it was not safe).

- **`reasonCode`:** chosen by the agent from `QUALIFIED_FREE_WINDOW`, `FIXED_TIME_QUALIFIED_ASSIGNMENT`, `IN_DISTRICT_ASSIGNMENT`, `OUT_OF_DISTRICT_FALLBACK`, `ABSENCE_RECOVERY_REASSIGNMENT`, `UNASSIGNED_NO_SAFE_WINDOW` and `NEEDS_SOURCE_CLARIFICATION`. Validation checks only that it is known and consistent with the result.
- **`sourceRefs`:** `INSP:`, `DISC:`, `DISTRICT:`, `ABSENT:`, `ASSUMPTION:` and `LOGIC:` references. `INSP`, `DISC`, `DISTRICT` and `ABSENT` values must match real source records.
- **No per-item narrative.** The portal renders one sentence per decision from the saved fields (`features/p2/decision-text.ts`), for example "Assigned to Pete McCann at 2:00 PM. Required discipline: … No travel before this stop."
- **"Why?"** asks the Explanation Agent on demand. The answer is saved once per run + inspection + decision version (a hash of the saved decision), and later requests return the saved text without a model call.
- **Older proposals:** those saved before this contract keep their long-form `reason` and `evidence` and remain readable.

### Next available business day

The agent tries the original day first. If its full check finds no safe qualified slot, it searches the next five business days in date order (`get_scheduling_window`) and proposes the earliest safe slot. Such a decision has result `rescheduled_next_available` and holds:

- `originalDate` and `proposedDate`;
- inspector, start and end time, and travel;
- reason code `NEXT_AVAILABLE_BUSINESS_DAY`, `sourceRefs`, a one-line `changeNote`, and the original day's evidence.

If no day in the window has a safe slot, the result is `unassigned`, with evidence covering the original day and each day searched.

Rules for the window:

- Monday to Friday, 8:00 AM–3:00 PM. Saturday and Sunday are excluded, and there is no holiday calendar.
- Absences apply only on their own date.
- A later-day slot is POC proposed availability, pending supervisor approval.
- There is no Accela update and no applicant message.

Code only lists the window's dates (`server/p2/business-days.ts`), validates that `proposedDate` is in the window and matches the result, rejects an inspector who is absent on that day, and applies the overlap guardrail per inspector **per day**.

Absence recovery reopens any baseline booking, same-day or proposed later day, whose inspector is absent on that booking's date.

The Proposed Schedule page shows a **day calendar**:

- an 8:00–3:00 time scale, with inspection, travel, free-time and absence blocks per inspector;
- Previous day, Today, Next day and a date picker;
- the five-business-day window with the number of bookings on each day;
- a legend.

Selecting an unresolved or rescheduled inspection highlights the qualified inspectors the agent itself checked. It then shows either "No safe eligible slot available today" or the proposed date, time and inspector, with a link to that date.

### POC scope (capacity exceptions)

`npm run p2:scope -- --from-run=<runId> [--from-dir=<folder>]` records a versioned manifest in `p2_poc_scope`. It copies the agent's own `unassigned` decisions from a validated proposal, verbatim with their evidence, as `capacity_exception` exclusions.

- Source records are never changed, and earlier manifest versions are kept.
- New runs snapshot the active manifest (`run.pocScope`). The agent never receives excluded inspections, and a decision saved for one is rejected.
- `needs_clarification` items stay in scope and are listed separately.

Current manifest **v2** (in `data/p2/final`), from run `run-20260924184346-f80a2bfd` (v1 kept for history):

| | Count |
|---|---|
| Source inspections | 487 |
| Capacity exceptions excluded | 48 |
| Active scope | 439 |
| Assigned in that run | 403 |
| Needs clarification | 36 |

### Performance tracing

Every run records `run.trace` (shown on History & approval and printed by `p2:run`):

- model requests and time;
- tool calls, time and characters returned;
- runner storage time;
- retries, rate-limit waits and time spent waiting;
- start and finish times.

Token use (input, cached input, output) is recorded on `run.agent`.

### Run modes

| Mode | What the agent re-decides |
|---|---|
| `initial` (alias `initial_schedule`) | The whole date, within the POC scope. |
| `absence_revision` (alias `absence_recovery`; shown as "Absence recovery") | Only the inspections that belong to an inspector marked absent, starting from the latest **supervisor-approved** proposal. It reads only those inspections, their candidates and the candidates' schedules. Every other inspection is carried forward unchanged, and every change carries the agent's `changeFromPreviousProposal` explanation. |
| `unassigned_review` | Only a baseline proposal's `unassigned` inspections. Explicit, test-only use. |

The portal always sends an explicit mode, and `POST /api/p2/runs` rejects a request without one.

- **Create proposed schedule** runs `initial_schedule` only after a confirmation that shows the full in-scope count. It is disabled while an absence recovery is pending.
- **Run absence recovery** is a separate button. It appears only when all three conditions hold (`server/p2/absence-recovery.ts`):
  1. a supervisor-approved proposal exists for the date;
  2. an absence is recorded;
  3. the absent inspector holds approved bookings on that day.

  Before anything is sent to the agent, the panel shows the inspector, the date and "Absence recovery will review only X affected inspections".
- An explicit absence recovery never falls back to a full-day run; it fails with the reason instead. The CLI without `--mode` still uses automatic selection.

During absence recovery, the agent can read only:

- the reopened inspections, with their source rows and baseline decisions;
- holders of one discipline;
- district rows for at most 40 named inspectors;
- bookings of at most 30 named inspectors on a chosen day;
- the absences;
- the POC assumptions and the assignment-logic reference.

Whole-day reads are refused, and lookups by ID return only the reopened inspections.

Measured on the 93-row sample (dry run, no model call; 9 reopened out of 86 in scope):

- 9 inspections in `get_revision_scope`;
- 6 candidates from 3 `find_qualified_inspectors` calls;
- 131 district rows;
- 34 existing candidate bookings;
- about 26k characters in total (roughly 6.6k tokens).

An `unassigned` result is allowed only after the agent has checked every qualified inspector and window. It must record `unassignedEvidence`: the qualified inspectors it considered and the windows it checked.

## Screens

| Route | Content |
|---|---|
| `/p2` Agent workspace | Date and proposal picker, source summary, assumptions, **Create proposed schedule** (with live progress), **Mark inspector absent**, and outcome cards. |
| `/p2/schedule` Proposed schedule | POC scope banner and cards (source, active scope, scheduled, clarification, capacity exceptions, all from stored data). **Capacity review required** drawer, grouped by discipline, with suggested supervisor actions and "View evidence". **Source clarification required** drawer. One lane per inspector in the agent's time order, each stop showing the template sentence and "Why?". No maps or routes. |
| `/p2/comparison` Current vs proposed | The workbook inspector beside the agent's proposal, with filters for same / changed / newly assigned / unassigned / not comparable. Revisions add a "changed from previous proposal" filter. |
| `/p2/unresolved` Unresolved items | **Requires supervisor decision:** the agent's `unassigned` items, which are a capacity shortfall (not an agent failure), with what the agent checked. **Needs client input:** the agent's `needs_clarification` items. Also the agent's general items and its requests to confirm some assignments. |
| `/p2/history` History & approval | Every run, with its absences, assumptions, outcome and performance trace. The supervisor approve/reject form. A technical-test approval is labelled as such, separately from a real supervisor approval, and nothing is published. |

## How to run the demo

```bash
cd inspectiq-demo
az login
npm install
npm run p2:import                 # after placing the workbook and reference file in ../data
npm run dev                       # open http://localhost:3000/p2
```

A run can also be started from the command line:

```bash
npm run p2:run -- [YYYY-MM-DD] [--mode=initial_schedule|absence_recovery] [--baseline=<runId>]
npm run p2:run -- --resume=<runId>    # continue a run that ended in error, from the agent's saved draft
```

On Windows, `p2:run` keeps the PC awake while it runs. A sleeping PC froze one run and let its sign-in token expire.

Set `P2_DATA_DIR` to use a separate data folder, for example a copy for testing.

**Demo flow:**

1. Create a proposed schedule and review it.
2. As supervisor, approve it on History & approval.
3. Mark an inspector absent.
4. Create a proposed schedule again. The agent revises only that inspector's inspections.
5. Compare the two proposals and review the unresolved items.

## Test results (full 487-inspection date, 2026-09-23, Claude Opus 5)

| Run | Assigned | Requires supervisor decision | Needs client input | Notes |
|---|---|---|---|---|
| Initial | 407 | 50 | 30 | Reviewer check found 2 false `unassigned` (remote finals that fitted a free window). |
| Targeted review of the 50 unassigned | 409 | 48 | 30 | Both false items assigned by the agent. Other 437 unchanged. 0 false unassigned. |
| Absence revision (Pete McCann, 12 inspections) | 397 | 48 | 42 | All 12 need clarification: no qualified inspector had a free window. Other 475 unchanged. Every change explained. |

Quality gates on every run were 0: wrong discipline, absent inspector assigned, outside shift, overlap, travel, fixed time moved, missing team or district not unresolved, avoidable out-of-district, fixed-time remote held back, and summary counts. The review baseline's approval is recorded as a technical test approval, not a real supervisor decision.

The 48 items requiring a supervisor decision are a genuine capacity shortfall in the Res Reno <40K disciplines: 11 qualified inspectors, fully booked 08:00–15:00.

### Claude Opus 5 on the updated workbook (2026-09-25)

`run-20260924184346-f80a2bfd`, in `data/p2/final`. It was resumed once after the PC slept, and it ran before the POC scope existed, so it covers all 487 inspections.

| Assigned | Unassigned | Needs clarification |
|---|---|---|
| 403 | 48 | 36 |

- All quality gates were 0, and no item was wrongly left unassigned.
- The `needs_clarification` items with a feasible-looking window are genuine: they have no district in the source, or an ambiguous fixed time such as "13:10 PM".
- 47 of its 48 unassigned items match the scope manifest.

### GPT-5 base, 93-row sample (2026-09-25, scope manifest v2: 86 in scope)

| Run | Assigned | Needs clarification | Gates | Notes |
|---|---|---|---|---|
| 1 | 58 | 29 | 1 failure (704458 ran past 15:00) | 6 ambiguous-time inspections placed at 08:00–08:30. |
| 2 | — | — | — | Stopped by the 50k tokens-per-minute quota. The agent read the whole district sheet in one request, so the district tool now requires 1–40 inspector IDs. |
| 3 | 50 | 36 | All 0; ambiguous-time check 0 | Same result as the Claude benchmark on all 86. |

- **Instruction changes:** two rules were made explicit after run 1: a shift end at 15:00, and an ambiguous source time means `needs_clarification`.
- **Run 3:** 12.2 minutes, about $0.85 at list prices.
- **Scope manifest v2:** manifest v1's reference counts (409 / 30) came from a run that assigned the same 6 ambiguous-time items. Manifest v2 is taken from the 2026-09-25 Claude run: 403 scheduled, 36 needs clarification, 48 excluded. v2 differs from v1 by one exclusion (697236 replaces 705482).

## Known data gaps

These appear as unresolved items; they are not hidden:

- Some inspections have no `InspectionDistrict`, no inspection team, or an ambiguous or unusable scheduled time.
- Some inspection team / discipline mappings need client confirmation.
- Inspector names do not always match across source sheets; inspector IDs are used as keys.
- Actual durations, individual shifts, real availability and real travel times are not in the workbook, so the POC assumptions above stand in for them.
