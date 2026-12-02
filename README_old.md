# PIIP Inspection Scheduling — InspectIQ

**InspectIQ** is a demo of an operational-intelligence layer for building-inspection scheduling and field operations, built for **Mecklenburg County, NC**. It sits on top of Accela (the real system of record for permits and inspection requests) and adds scheduling intelligence, disruption recovery, and decision support around it — deterministic rule/optimizer logic makes recommendations, and a supervisor always approves before anything changes.

The county name is real; everything else — inspectors, applicants, addresses, permits, schedules — is synthetic, seeded, deterministic demo data. No random generation on reload.

This repository root is a thin wrapper: the actual application lives in [`inspectiq-demo/`](inspectiq-demo/), a standalone Next.js app with its own `package.json`, tests, and environment file.

## Table of contents

- [Quick start](#quick-start)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Frontend — every screen](#frontend--every-screen)
- [Backend](#backend)
- [Domain / engine layer](#domain--engine-layer)
- [Data model](#data-model)
- [Environment variables](#environment-variables)
- [Testing](#testing)
- [Project layout](#project-layout)
- [Recent changes](#recent-changes)
- [Non-negotiable decision model](#non-negotiable-decision-model)
- [Known limitations](#known-limitations)

## Quick start

```bash
cd inspectiq-demo
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — it redirects to `/overview`.

```bash
npm run lint       # ESLint
npm run typecheck  # tsc --noEmit
npm run test       # Jest + React Testing Library (214 tests)
npm run build      # production build
```

You'll need `inspectiq-demo/.env.local` populated (see [Environment variables](#environment-variables)) for Cosmos DB persistence and Microsoft Graph email to work — the app still runs and renders without it (falling back to static seed data on first paint), but hydration, add/remove inspector, task completion, schedule reassignment, and notification emails all require it.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Turbopack, TypeScript strict mode) |
| UI | React 19, Tailwind CSS v4 (CSS-first `@theme`, no `tailwind.config.ts`) |
| Icons | lucide-react |
| Charts | Recharts |
| Client state | Zustand (`useScenarioStore`) |
| Dates | date-fns |
| Database | Azure Cosmos DB (`@azure/cosmos`) |
| Email | Microsoft Graph API (`Mail.Send`, app-only auth — plain `fetch`, no SDK) |
| Testing | Jest + React Testing Library |

## Architecture

```
Browser (React client components)
   │
   ├─ Zustand store (useScenarioStore) ── client-only scenario state:
   │     stage machine, recovery plan, audit log, current inspectors/inspections
   │
   ├─ Domain/engine layer (src/lib/**) ── pure functions, no React, no I/O:
   │     eligibility → scoring → routing → scheduling/recovery-strategy generation
   │
   └─ fetch() ──▶ Next.js Route Handlers (src/app/api/inspectiq/**)
                     │
                     ├─ src/server/cosmos.ts ──▶ Cosmos DB "inspectiq" database
                     │     (this demo's own isolated inspectors/inspections/auditEvents)
                     │
                     ├─ src/server/cosmos-piip.ts ──▶ Cosmos DB "piip" database
                     │     (the real, shared PIIP system — read/write exactly one
                     │      container, "permittable", matched by permit_number)
                     │
                     └─ src/server/graph-mail.ts ──▶ Microsoft Graph (Mail.Send)
                           (real notification email on schedule reassignment)
```

The domain/engine layer under `src/lib/` never imports React and is independently unit-tested — every screen's numbers come from calling these functions through a `selectors.ts` in the relevant `src/features/<name>/` folder, never by re-deriving logic inside a component.

## Frontend — every screen

All desktop screens share `AppShell` (dark navy sidebar nav + top bar); mobile screens use a separate 390px `MobileShell` (bottom tab bar, no sidebar) — the two live in separate Next.js route groups, `src/app/(desktop)/` and `src/app/mobile/`.

### Desktop (`src/app/(desktop)/`)

| Route | Nav label | What it shows |
|---|---|---|
| `/overview` | Overview | Landing page: status summary, 6 KPI cards (inspections today, completed, in progress, at risk, unassigned, avg. utilization), a live operations map panel, a "Needs attention" alert panel, inspector capacity panel, and a Today's Progress chart. |
| `/operations` | Live operations | Full-bleed Control Tower: 300px inspector rail, live county map (routes/city-boundary toggles), 336px event log rail, all with synchronized selection. Hosts the "Simulate inspector absence" trigger and the map legend. |
| `/schedule` | Schedule | Timeline and List views of the day's assignments across a 7-day window. Real HTML5 drag-and-drop reassignment (hard-constraint validation live during drag, soft-risk confirmation dialog, Review → Apply), city/trade/status filters, and a task-detail popup on click. |
| `/map` | Map | Full-bleed county map: irregular hand-authored SVG city polygons, zoom/fit controls, legend, hover tooltips, marker selection tray, and 4 layers (operations, routes, capacity-by-city, at-risk). |
| `/inspectors` | Inspectors | Directory of all field inspectors — skills, certifications, workload, utilization — with add/remove (real, Cosmos-backed). |
| `/inspectors/[id]` | — | One inspector's detail: real route map, route-efficiency score, schedule, skills/certifications. |
| `/exceptions` | Exceptions | Every operational condition needing review, grouped into Action Required / Monitoring / Resolved Today, plus a severity legend and an "exception type catalog" explainer showing which of the 8 spec'd types are actually modeled in this demo. |
| `/analytics` | Analytics | Operational KPIs and charts computed from today's real data (travel by city, inspection volume by trade, inspector utilization), a city-by-city metrics table, and one illustrative 30-day trend line (explicitly labeled as such). |
| `/mobile/inspector` (desktop link) | Mobile inspector | Deep-links into the mobile experience from the desktop nav. |
| `/ai-capabilities` | AI capabilities | Client-demo-ready explainer: a 3-stage "AI assists → Rules validate → County staff decide" diagram, 6 capability cards each tagged with its real technology (RAG / SLM / OCR+SLM+RAG), and a single governance callout listing what always stays with rules or authorized County staff. |
| `/how-it-works` | How it works | Product walkthrough — every number on it is read live from the same selectors the rest of the app uses, not static copy. Links out to every real screen. |
| `/integrations` | Integration status (pinned) | Shows exactly which systems are real demo adapters vs. static placeholders — Accela's card is backed by real audit events. |
| `/audit` | — | Full audit trail: every recommendation, approval, reassignment, and sync recorded this session, with real actor/reason text. |
| `/recovery/RP-0918-001/impact` | — | Disruption Impact Review — affected inspections, applicant-notification preview. |
| `/recovery/RP-0918-001/options` | — | Recovery Workspace — 3 generated strategies (A/B/C) side-by-side, with a Modify Assignments mode for manual overrides and live re-scoring. |
| `/recovery/RP-0918-001/review` | — | Review and Approve — hard-constraint checklist, operational outcomes, explanation drawer, named-supervisor approval gate. |
| `/recovery/RP-0918-001/apply` | — | Approval and Synchronization Progress — applies the plan and syncs it back. |

Demo scenarios (inspector absence, emergency inspection insertion, 45-minute delay simulation) are triggered from the top-bar "Demo scenarios" popover and drive the recovery flow above.

### Mobile (`src/app/mobile/`)

| Route | What it shows |
|---|---|
| `/mobile/inspector` | Home screen for the simulated logged-in field inspector (`inspector-daniel-brooks`): today's route summary, next inspection card, remaining stops list. |
| `/mobile/inspector/inspections/[id]` | Single inspection task screen: permit/applicant details, Navigate (`tel:`) and Call (`tel:`, only shown when a phone number is on file) actions, a working checklist, and a Review & Complete flow that persists the result to Cosmos. |

## Backend

All backend code lives under `src/app/api/inspectiq/` (Next.js Route Handlers) and `src/server/` (server-only modules, guarded by the `server-only` package so secrets never reach the client bundle).

### API routes

| Route | Method | Purpose |
|---|---|---|
| `/api/inspectiq/state` | `GET` | Hydration — returns the real, current inspector/inspection lists from Cosmos. Called once on app mount by `CosmosHydrator`; first paint still uses the static seed so it's never a blank screen. |
| `/api/inspectiq/inspectors` | `POST` | Adds a new inspector to the live roster. |
| `/api/inspectiq/inspectors/[id]` | `DELETE` | Removes an inspector — unassigns any of their in-flight inspections server-side first, so nothing is left pointing at a deleted roster member. |
| `/api/inspectiq/inspections/[id]/complete` | `POST` | Mobile task completion. Marks the inspection `Completed` in the `inspectiq` Cosmos database, then best-effort records the same outcome against the real permit in the shared `piip` database's `permittable` container (via `recordPermitInspectionResult`) — a "no matching real permit" result is expected and common, since the two permit-number spaces are unrelated. |
| `/api/inspectiq/inspections/[id]/assign` | `POST` | Schedule-screen drag-and-drop reassignment. Persists the new `assignedInspector`/`status` (`Scheduled` if assigned, `Unassigned` if cleared) to Cosmos, then, if an inspector was actually assigned, sends a real notification email via Microsoft Graph to that inspector's `email` field. |

### Server modules (`src/server/`)

- **`cosmos.ts`** — connection + lazy container bootstrap for this demo's own isolated **`inspectiq`** Cosmos database (containers: `inspectors`, `inspections`, `auditEvents`). This is the only place the Cosmos key touches server code for InspectIQ's own data.
- **`cosmos-piip.ts`** — a separate, narrow connection to the real, shared **`piip`** Cosmos database. Touches exactly one container (`permittable`) and exactly one operation (find by `permit_number`, update `status`/`description`) — never creates, lists, or touches anything else in that database, which also holds real applicant/inspector login accounts belonging to the larger PIIP system.
- **`graph-mail.ts`** — Microsoft Graph email sender. Acquires an app-only (client-credentials) access token from `login.microsoftonline.com`, caches it in memory for its lifetime, then calls `POST /users/{sender}/sendMail`. Always sends as the fixed `GRAPH_SENDER_EMAIL` mailbox — no per-inspector mailbox exists in this demo, so the "to" address comes from the assigned inspector's own `email` field instead.

### Two separate Cosmos databases, deliberately

| Database | Account | Contains | Touched by |
|---|---|---|---|
| `inspectiq` | Same Azure Cosmos account as `piip` | This demo's own synthetic inspectors/inspections/audit events | `src/server/cosmos.ts` |
| `piip` | Shared with the real PIIP system | Real applicant/inspector login accounts + real permit records (`permittable`) | `src/server/cosmos-piip.ts`, read/write scoped to exactly one container and one field-match |

This split exists so the demo's synthetic data can never collide with, or be confused for, the real system's records. `.env` (root, shared account credentials) and `inspectiq-demo/.env.local` (this app's own database name + Graph credentials) are both gitignored and never committed.

### Scripts (`inspectiq-demo/scripts/`)

- **`seed-cosmos.ts`** — idempotent (upsert-by-`id`) load of the static seed data into the `inspectiq` Cosmos containers. Run with `npx tsx --env-file=.env.local scripts/seed-cosmos.ts`. This is also the tool to use after any change to a data shape (e.g. adding a new field to `Inspector`) to backfill already-persisted Cosmos documents.
- **`inspect-piip-schema.ts`** — read-only reconnaissance of the real `piip` database: lists every container's name, partition key, and one sample document's field names (never values). A one-off diagnostic tool, not part of the app's runtime.

## Domain / engine layer

Pure, framework-free TypeScript under `src/lib/`, independently unit-tested:

- **`lib/eligibility/`** — `isAssignmentEligible` (per-pair hard constraints: skill, certification, active status, allowed city) and `calculateInspectorEligibility` (adds schedule-overlap and daily-capacity checks on top).
- **`lib/scoring/`** — `calculateAssignmentScore`: weighted soft-constraint scoring (skill fit, capacity, travel, service-window compatibility) against a configurable `DEMO_SCHEDULING_POLICY`.
- **`lib/routing/`** — `calculateTravelTime` (haversine distance at a fixed synthetic speed + per-stop overhead) and `optimizeRoute` (deterministic nearest-neighbor heuristic, not a true TSP solver).
- **`lib/scheduling/`** — capacity checks, schedule-conflict detection, `detectServiceWindowRisk` (projects a realistic arrival time from an inspector's actual prior stop, so it can genuinely detect lateness rather than trivially always passing), and `generateRecoveryStrategies` (the three real Strategy A/B/C recovery plans).

**Hard constraints are deterministic and can never be overridden by AI or scoring** — they're enforced in code (skill/certification mismatch, absence, off-duty, appointment overlap, prohibited city, daily-time-limit breach). Soft constraints only affect ranking.

## Data model

Types live in `src/types/` (barrel-exported from `@/types`):

- **`inspection.ts`** — `Inspection` (permit/Accela IDs, address + coordinates, city, applicant/contractor/phone — `applicantPhone` is nullable since some real PIIP-ingested permits never captured one —, service window, status, priority, permit status, eligibility, dependencies, special instructions).
- **`inspector.ts`** — `Inspector` (skills, certifications, home/allowed cities, work hours, capacity, current status/location, utilization, and `email` — the mailbox Microsoft Graph notifications are sent to).
- **`inspection-type.ts`** — the catalog of inspection types, each with required skills/certifications.
- **`district.ts`** — the 5 operational areas (Huntersville, Charlotte, Matthews, Pineville, Steele Creek — real Mecklenburg towns), their center coordinates and boundary polygons. (Internal identifiers stay `DistrictId`/`district` throughout the codebase; only user-visible UI text was renamed to "City"/"Town".)
- **`recovery.ts`** — recovery strategy/assignment-change types for the disruption-recovery flow.
- **`scheduling-policy.ts`**, **`skill.ts`**, **`audit.ts`**, **`geo.ts`**, **`map.ts`** — soft-constraint weights, skill/certification enums, the audit-event shape, and map/marker view-model types.

## Environment variables

`inspectiq-demo/.env.local` (gitignored):

| Variable | Purpose |
|---|---|
| `COSMOS_DB_ENDPOINT` | Azure Cosmos account endpoint (shared with the root `piip` account) |
| `COSMOS_DB_KEY` | Azure Cosmos account key |
| `COSMOS_DB_DATABASE` | `inspectiq` — this app's own isolated database name |
| `GRAPH_TENANT_ID` | Microsoft Entra tenant ID for the Graph app registration |
| `GRAPH_CLIENT_ID` | Graph app (client) ID |
| `GRAPH_CLIENT_SECRET` | Graph app client secret |
| `GRAPH_SENDER_EMAIL` | Fixed mailbox schedule-reassignment notification emails are sent from |

Root `.env` (gitignored) holds the same Cosmos account credentials plus `COSMOS_DB_DATABASE=piip`, for the real, shared PIIP system's database — only `src/server/cosmos-piip.ts` reads it, and only for the narrow permit-result sync described above.

## Testing

```bash
npm run test
```

214 tests across 26 suites (Jest + React Testing Library), covering the domain/engine layer, every `selectors.ts`, the Cosmos mock adapter, and component behavior. `npm run lint` and `npm run typecheck` are expected to be clean at all times. Every feature this app has shipped was also driven end-to-end in a real browser (not just unit-tested) before being considered done — see [`inspectiq-demo/README.md`](inspectiq-demo/README.md) for the specific verification notes per milestone.

## Project layout

```
PIIP-inspection-sceduling/
├── .env                        # shared Cosmos account creds + piip database (gitignored)
├── README.md                   # this file
└── inspectiq-demo/             # the actual Next.js application
    ├── .env.local              # inspectiq database + Graph creds (gitignored)
    ├── CLAUDE.md                # permanent engineering rules for this app
    ├── README.md                 # full milestone-by-milestone build log & decisions
    ├── docs/                    # MASTER_BUILD_PROMPT.md, UX_SPECIFICATION.md
    ├── scripts/                 # seed-cosmos.ts, inspect-piip-schema.ts
    └── src/
        ├── app/                 # Next.js App Router — (desktop)/, mobile/, api/inspectiq/
        ├── features/            # one folder per screen: <Screen>.tsx + selectors.ts
        ├── components/          # shared primitives (Dialog, Drawer, Tabs, Toast, ...)
        ├── data/                 # static seed data + the Zustand scenario store
        ├── lib/                  # eligibility / scoring / routing / scheduling engines
        ├── adapters/             # AccelaAdapter (mock, same interface a real one would use)
        ├── server/               # cosmos.ts, cosmos-piip.ts, graph-mail.ts (server-only)
        └── types/                # the full domain model
```

## Recent changes

The full milestone-by-milestone build history, every judgment call, and every documented deviation from the controlling specs lives in [`inspectiq-demo/README.md`](inspectiq-demo/README.md). Summarized below is everything built since that log's last entry (Cosmos DB persistence for inspectors/inspections):

- **District → City/Town rename across every user-visible screen.** Internal identifiers (`DistrictId`, `district`, `DISTRICT_LABELS`, etc.) were deliberately left unchanged — only JSX text, labels, table headers, and toast/reason messages were reworded, per the user's own scoping of the request.
- **Fixed a real cross-city assignment bug**: Sofia Ramirez (home city Charlotte) was eligible for Huntersville work due to a seed-data `allowedDistricts` override that predated the rest of the roster's home+≤1-adjacent pattern. Scoped to Charlotte-only after confirming the tradeoff with the user (it knowingly reduces an existing recovery-scenario's candidate pool from 3 to 2).
- **Live Operations screen gained the Map screen's marker legend** (Scheduled/Completed/In progress/At risk/Critical-unassigned/Inspector), positioned to stack above the existing status bar rather than collide with it.
- **New `/ai-capabilities` screen**, redesigned from an initial technical RAG/SLM explainer into a client-demo-ready page: a 3-stage decision-control diagram, 6 capability cards each labeled with its real technology, and one governance callout — no chatbot UI, no dense technical copy.
- **Schedule drag-and-drop reassignment now persists to Cosmos**, via the new `POST /api/inspectiq/inspections/[id]/assign` route — previously this mutation only updated in-memory browser state and was silently lost on refresh, unlike every other mutation in the app.
- **Real Microsoft Graph email notifications**: assigning an inspector from the Schedule screen sends an actual notification email (app-only `Mail.Send`) to that inspector's mailbox, with an in-app toast and audit-trail entry confirming it sent.
- **Fixed a missing close button** on the shared `Dialog` primitive (affected every dialog in the app; most visibly the Schedule task-detail popup, which previously could only be closed with Escape).
- **Fixed a runtime crash on the Mobile Inspector task screen** for real PIIP-ingested inspections with no phone number on file — `Inspection.applicantPhone` is now correctly typed `string | null` and every call site handles the missing case instead of crashing on `.replace()`.
- Assorted small fixes surfaced while doing the above (e.g. one leftover "district" string in Overview's Needs Attention panel).

## Non-negotiable decision model

Per `inspectiq-demo/CLAUDE.md`:

- **Accela remains the system of record.** InspectIQ never originates or replaces permits/inspection requests.
- **Hard constraints are deterministic and cannot be overridden by AI or recommendations** — enforced in code, never suggested.
- **Supervisors approve all operational changes.** No recommendation auto-applies; every schedule/assignment/notification/sync change goes through Review → Acknowledge → Apply with a named supervisor.
- **AI recommends and explains; it never decides.** See `/ai-capabilities` for exactly where RAG/SLM-shaped capabilities fit and what always stays with rules or authorized County staff.
- **All data is synthetic and deterministic** aside from the real county name — no random generation on reload.

## Known limitations

- `applyRecoveryPlan` (recovery-plan approval), `applyEmergencyInsertion`, `triggerEmergencyInspection`, and all `auditEvents` remain local-only Zustand state — they do not yet survive a hard reload. Only the inspector roster, inspection records/status, and Schedule-screen manual reassignments are Cosmos-backed so far.
- No inspector in this demo has a real Microsoft 365 mailbox — every seed inspector's `email` currently points at one shared test inbox so the Graph integration can be demonstrated end to end.
- All external integrations (Accela, GIS, routing, notifications) are demo adapters over local/mock data — none claim or imply a live production connection.
- The "Reset demo" action resets the local view back to the static seed instantly; it does not touch Cosmos — a real inspector add/remove, mobile task completion, or Schedule reassignment survives a reset, by design, since those are now durable facts rather than session-only demo state.
