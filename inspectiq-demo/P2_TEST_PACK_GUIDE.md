# P2 test pack guide — fixed 25-inspection evidence

This guide covers testing the P2 Inspection Scheduling Agent with the fixed 25-inspection test pack instead of 100-, 439- or 487-inspection runs. Run all commands from `inspectiq-demo/`.

- **v1:** `../data/P2_25_Inspection_Test_Pack.xlsx`, as supplied. It is never changed.
- **v2:** `../data/P2_25_Inspection_Test_Pack_v2.xlsx`, built by `build-v2`. It has the same agent inputs, and its Historical Baseline adds the historical fields the source has.

The harness uses v2 when it exists, otherwise v1. `--pack=<file>` overrides this.

## What needs approval before spending tokens

| Command | Calls the model? | Cost | Needs approval |
|---|---|---|---|
| `npm run p2:test-pack -- build-v2` | No | None | No |
| `npm run p2:test-pack:validate` | No | None | No |
| `npm run p2:test-pack:deck` | No | None | No |
| `npm run p2:test-pack -- prepare --label=<label>` | No | None | No |
| `npm run p2:test-pack -- historical` | No | None | No (needs a recorded initial run) |
| `npm run p2:test-pack -- compare` | No | None | No (needs three recorded repeat runs) |
| `npm run p2:test-pack -- reevaluate --label=initial` | No | None | No (re-applies the gates from the saved run and recorded tool reads; no Azure call) |
| `npm run p2:test-pack -- reference-disciplines --label=initial` | No | None | No (QA-only comparison of a recorded proposal) |
| `npm run p2:test-pack -- prepare-f01` | No | None | No |
| `npm run p2:test-pack -- run-f01 --confirm-model-run` | **Yes** | One 22-inspection targeted run | **Yes** |
| `npm run p2:test-pack -- approve --label=<label>` | No | None | **Yes.** It records a technical-test approval, which is part of the model test sequence. |
| `npm run p2:test-pack -- run-initial --confirm-model-run` | **Yes** | One 25-inspection run | **Yes** |
| `npm run p2:test-pack -- run-repeat --runs=3 --confirm-model-run` | **Yes** | Three 25-inspection runs | **Yes** |
| `npm run p2:test-pack -- absence --confirm-model-run` | **Yes** | One 5-inspection recovery | **Yes** |
| `npm run p2:test-pack -- second-absence --confirm-model-run` | **Yes** | One small recovery | **Yes** |

Every command that calls the model refuses to start without `--confirm-model-run`. No command here runs a 100-, 439- or 487-inspection schedule.

## Confirmed client rules (in the POC assumptions and agent instructions)

- **Working day:** 08:00 AM–05:00 PM. All travel happens inside it, with no travel before 08:00 or after 17:00. The latest start for a 15-minute inspection is 16:45.
- **Start point:** inspectors start from the office (`startLocation` in the assumptions). Its address and parcel are configurable and not yet supplied; until then, the first trip of the day uses the simulator's start-of-day travel.
- **Duration:** 15 minutes per inspection.
- **Use same-day time first:** before moving work to another day, the agent checks safe open time before and after fixed appointments and between stops.
- **Next five business days:** if no safe same-day slot exists, the agent searches the next five business days, keeping the requested or fixed time where possible.
- **No automatic out-of-district cover:** without a safe in-district option, an inspection is left Unassigned and highlighted to the supervisor with reason and evidence.
- **No priority order:** all inspections are treated equally.
- **Travel:** simulated travel stays for the POC.
- **Proposals only:** everything stays pending supervisor approval, with no Accela update and no applicant notification.

## Isolation

- Each run gets a **fresh copy** of the agent inputs in `data/p2/test-pack-25/runs/<label>/`:
  - the 25 inspections, with the current inspector left blank;
  - the full Inspector-Discipline and Inspector-District lists;
  - the assignment-logic reference;
  - the POC assumptions.

  Runtime collections start empty.
- The harness refuses any folder outside `data/p2/test-pack-25/`. It never reads or writes `data/p2/final/`, the working data folder (`P2_DATA_DIR`), existing run history, or any other data folder.
- The **Historical Baseline** sheet is never written to a run folder, and no agent tool returns it. Only the `historical` reporting command reads it, after a proposal is saved.
- The source workbooks are only read, never changed. `validate` checks the SHA-256 of the test pack before and after reading it.
- The absence tests copy the approved run folder (`initial` to `absence-1`, then `absence-1` to `absence-2`), so each recovery works on its own copy.

Model runs use the same Foundry agent, instructions, tools, guardrails and travel simulation as the app. It uses Entra ID through `az login`, with `AZURE_AI_PROJECT_ENDPOINT` and `AZURE_AI_MODEL_DEPLOYMENT_NAME` from `.env.local`. The harness does not change agent behaviour.

## Test pack v2 (no model)

```
npm run p2:test-pack -- build-v2
```

This writes `../data/P2_25_Inspection_Test_Pack_v2.xlsx`. It checks that v1 and the source workbook are byte-for-byte unchanged afterwards.

- **Changed sheets:** only the Historical Baseline, plus the version cell in the summary. Every other sheet is copied from v1.
- **Historical Baseline columns:**
  - `InspectionNo`
  - `HistoricalInspectorName`, from v1
  - `HistoricalScheduleDate` and `HistoricalScheduledStartTime`, from the source rows v1 preserves in Inspections Due
  - `HistoricalScheduledEndTime` and `HistoricalInspectionStatus`, left blank because the source has no such columns

  Nothing is invented; a blank stays blank.
- **Coverage:** 25 rows. Inspector name on 21 (the 4 remote/LRI rows have none), date on 25, start time on 8 (the fixed-time appointments only), end time and status on none.
- **Cross-check:** the rows are checked against `../data/Inspection_Data_I2I_High_Load_20pct.xlsx` (override with `--source=`). All 21 inspections in that file agree on inspector, date and start time. The build stops on any disagreement. The 4 LRI inspections are not in that file.
- **Agent inputs:** check A14 confirms v2's Inspections Due, Inspector-Discipline and Inspector-District are identical to v1's.

## Local checks (no model)

```
npm run p2:test-pack:validate
```

This runs:
- the pack checks (A01–A06);
- the blindness check (A03);
- the v2 input check (A14);
- the export-field check (J03);
- the local jest checks in `src/server/p2/test-pack/local-checks.test.ts` (A07–A13, J01, J02, J04–J06). It writes the actual outcomes to `data/p2/test-pack-25/test_evidence_results.json` and regenerates the deck.

```
npm run p2:test-pack:deck
```

This regenerates the two client-facing outputs from the results file only:
- `artifacts/P2_Test_Cases.xlsx` — one sheet, `P2 Test Cases`, with TC-01 to TC-19 in eight columns: Test Case ID, Category, Priority, Test Description, Test Data / Sample Example, Expected Result, Actual Result, Status.
- `artifacts/P2_Agent_Test_Evidence.html` — only the title, a one-line scope, the same TC-01 to TC-19 table, and the totals.

**How Actual Result and Status are filled:**
- They come only from recorded evidence.
- A case without current evidence reads "Not run on current P2 test pack." with status Not Run.
- TC-03 and TC-14 are Needs Client Clarification.
- TC-19 stays Pending Approval until the absence recovery has run.

The internal checks (A/B/…/Q gates) stay in the results file and are not shown to the client. `artifacts/` is git-ignored.

## Model-run tests (only after approval)

Run these in order. Each command records its metrics and quality gates in the results file and regenerates the deck.

1. **B — Initial schedule of the 25 inspections.** Records the scenario checks F01, G01, H01 and H02 from the same proposal.
   ```
   npm run p2:test-pack -- run-initial --confirm-model-run
   ```
2. **I — Historical comparison** (no model).
   ```
   npm run p2:test-pack -- historical
   ```
3. **C — Repeatability.** Runs three clean copies, `repeat-1` to `repeat-3`, then compares them field by field.
   ```
   npm run p2:test-pack -- run-repeat --runs=3 --confirm-model-run
   ```
4. **D — First absence recovery (Chris Huzar, `HUZARWC`).** Approve the initial proposal as a technical test, then run the recovery on a copy:
   ```
   npm run p2:test-pack -- approve --label=initial
   npm run p2:test-pack -- absence --confirm-model-run
   ```
5. **E — Second absence recovery.** Approve the first recovery, then mark absent the inspector who received most of Chris's work on the schedule date. To choose the inspector yourself, add `--inspector=<ID>`.
   ```
   npm run p2:test-pack -- approve --label=absence-1
   npm run p2:test-pack -- second-absence --confirm-model-run
   ```

The `approve` command records a **technical-test** approval by the implementation team, never by the agent. The agent still has no tool to approve, reject, publish, update Accela or notify applicants (check J06).

If a model run finishes but recording fails, `npm run p2:test-pack -- record --label=<initial|repeat-N>` re-reads the finished run folder without calling the model.

Optional recovery effort: `P2_RECOVERY_REASONING_EFFORT=low|medium|high` (the same setting the app uses). The results record the effort actually used.

## Export status (application workflow state, never set by the agent)

**ScheduleStatus**, per row:

| Proposal state | Row | ScheduleStatus |
|---|---|---|
| Initial proposal, not approved | Every booking, same day and later days | `Proposed – awaiting supervisor approval` (no row is `Scheduled`) |
| Absence recovery or review, not approved | Booking unchanged from the approved schedule it revises (same inspector, day and times) | `Scheduled` |
| Absence recovery or review, not approved | Changed, reassigned, rescheduled or added booking | `Proposed – awaiting supervisor approval` |
| Absence recovery or review, not approved, baseline not approved | Every booking | `Proposed – awaiting supervisor approval` |
| Approved | Booking | `Scheduled` |
| Rejected | Booking | `Rejected proposal – not scheduled` |
| Any | Unresolved item | `Needs clarification` or `Unassigned` |
| Any | Outside POC scope | `Not planned by the agent (outside POC scope)` |

**Columns:**
- `ProposalStatus` holds the supervisor's decision on the whole proposal: `Pending supervisor approval`, `Approved` or `Rejected`.
- `TravelType` and `ReasonCode` come from the saved decision.
- Travel minutes stay in the existing `TravelTime` column.
- The new columns follow the supervisor's 21 columns, whose order is unchanged.
- The calendar's display is unchanged.

## Discipline data boundary

The agent never receives the whole Inspector-Discipline sheet.

- **`get_inspector_disciplines`** requires a `discipline`, `inspectorIds` (at most 40), or both. It returns at most 40 rows per call, with a `nextCursor` for more, and keeps source rows.
- **`get_discipline_names`** gives the agent the exact discipline names only, with no inspector rows, so it can name a discipline.
- **Local proof:** check A13.
- **Model-run proof:** gate Q16 reads the agent's actual tool calls back and fails a run that attempted an unfiltered read.

In the test pack, a discipline has at most 14 holders, and an inspector at most 20 disciplines.

## What each run records

- **Run details:** run ID, agent name and version, model deployment, reasoning effort, schedule date.
- **Results:** decided, assigned, next business day, needs clarification, unassigned.
- **Model use:** model requests, input, cached input and output tokens.
- **Timing:** model time, tool time, rate-limit waits, timeouts, total run time.
- **Cost:** estimated cost. The default price basis is $1.25 per million input tokens, $0.125 per million cached input and $10 per million output. Override it with `P2_TEST_PACK_PRICE_INPUT`, `P2_TEST_PACK_PRICE_CACHED_INPUT` and `P2_TEST_PACK_PRICE_OUTPUT`. This is an estimate, not an invoice.

**Quality gates** report problems only; they never change a decision.

| Gate | Checks |
|---|---|
| Q01–Q03 | Completed, every inspection decided once |
| Q04 | Overlap |
| Q05 | Travel matches the simulator |
| Q06 | Shift |
| Q07 | Counts |
| Q08 | Evidence for moved or unassigned work |
| Q09 | Absences respected |
| Q10 | Fixed times kept |
| Q11 | Capability |
| Q12 | District covered — no automatic out-of-district cover |
| Q13 | Remote/LRI zero travel |
| Q14 | Same-parcel zero travel |
| Q15 | Earlier window before a fixed appointment checked |
| Q16 | No full-day or full-dataset read |
| Q17 | No historical data visible |

Q16 reads the agent's tool calls back from its Foundry conversations; this is a read, not a model call. It fails a run with an unfiltered discipline read, a whole-day baseline read, or a whole-day inspection read in a scoped recovery.

**Q16 in an initial run.** An initial run's scope is every inspection of the day. A whole-day `get_current_assignment_baseline` read therefore stays inside that scope. When every current inspector value in the run's data is blank, it is recorded as PASS with this observation:

> Initial-run scope read only. The baseline lookup was unnecessary because all 25 current inspector values were blank; it did not expand the agent scope or expose historical data.

In an absence recovery or review, a whole-day read always fails Q16. The agent must read only the affected inspections and the candidate bookings it needs.

## QA-only reference disciplines (G02)

`npm run p2:test-pack:validate` writes `data/p2/test-pack-25/qa/reference-disciplines.json`, the expected discipline for each of the 25 inspections. The rules are transcribed from the client's `Current Inspector Assignment Logic.js`: Inspection Team plus the record type's third level. Each entry records:
- InspectionNo, team and record type;
- the expected discipline;
- a rule identifier (e.g. `RES-RENO-LT40K-PLUMBING`);
- any known exception, e.g. the script sets Building for SolarPV.

The file is an independent expected result, for reporting only:
- It is never written to a run folder or returned by an agent tool.
- No agent or runtime code refers to it (check A15).
- It plays no part in candidate selection, order, date or time.

`reference-disciplines --label=<run>` compares a recorded proposal with it:
- each decision's required discipline against the expected discipline;
- whether the booked inspector holds the expected discipline.

A case the script doesn't determine shows "Not comparable — source discipline mapping is ambiguous", and G02 is then NEEDS CLIENT DATA, never PASS.

## F01 targeted scenario: time before a fixed appointment

F01 isn't judged from the initial run, where Dustin had spare capacity. `run-f01` runs a separate overlay in `runs/f01-pre-fixed-gap/`; the test pack is unchanged.

**The overlay:**
- Dustin Howie's 5 inspections, with 700336 fixed at 10:00.
- 17 synthetic Townhome inspections in his districts, labelled `SYN-F01-nn` with a note saying so.
- The inspector lists cut to Dustin plus two co-holders of his disciplines, both recorded absent that day.

**Why it creates pressure:** after 10:15 the working day (08:00–17:00) leaves 405 minutes. Each flexible stop needs 15 minutes plus at least 5 minutes of travel, and only one same-parcel pair travels 0. So at most 20 of the 21 flexible inspections fit after 10:15, whatever the order.

**F01 passes only when the agent:**
- keeps 700336 at 10:00;
- places at least one inspection safely before 10:00, with travel and inside the shift;
- creates no overlap and no travel mismatch (Q04, Q05);
- when any work moves to another day or is left unassigned, leaves no safe same-day improvement unused before 10:00. This is a QA-only check, never shown to the agent and never used to change a decision. It asks whether any inspection of the same inspector placed after 10:00, or on another day, fits into a gap before the fixed appointment, with:
  - the simulator's actual travel into it (0 minutes when it follows a stop at the same non-empty parcel);
  - the simulator's actual travel on to the next stop, whose start stays unchanged (the 10:00 fixed appointment included);
  - the whole trip inside the shift;
  - the inspector holding its discipline and covering its district.

`npm run p2:test-pack -- reevaluate-f01` re-checks the saved F01 run with this rule from local data only, with no model or Azure call.

Until it has been run, F01 shows "NOT RUN — targeted pre-fixed-time capacity scenario required". Code only builds the overlay and checks the result; the agent decides inspector, order, date and time.

After a recorded initial run, D01 shows **PENDING APPROVAL** until the initial proposal is approved as a technical test. After the first recovery, E01 does the same until that recovery is approved.

Recoveries add these gates:

| Gate | Checks |
|---|---|
| R01 | Only the affected inspections reopened |
| R02 | Unaffected work unchanged |
| R03 | Absent inspector not used |
| R04 | Change notes present |
| R05 | Next-business-day and original-time rules |
| R06 | Progress text reads "X of 5 affected inspections re-decided" |

## Historical comparison rules

Historical travel and manual assignments are reference information only. They are not a routing benchmark.

- Each measure compares only the rows that have the historical value:
  - inspector: the historical inspector name;
  - date: the historical date;
  - start time and within 15 minutes: the historical start time, on the same day.
- A blank historical value is shown as **"Not comparable — historical value unavailable"**, never as an agent failure.
- A measure is **NEEDS CLIENT DATA** only when no row has the value it needs, so a richer historical export would be required.
- With v2, the start-time measures cover the 8 fixed-time appointments only.

## Known limits (reported as-is in the deck)

- **Historical start times exist only for fixed-time appointments.** They are the same times the agent must keep, so they show whether fixed times were kept, not how the client sequences flexible work. A published historical schedule with actual times and status would make the other 17 comparable.
- **The 4 remote/LRI rows have no historical inspector.**
