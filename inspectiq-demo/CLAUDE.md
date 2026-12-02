# CLAUDE.md

Permanent instructions for working on InspectIQ. Do not treat this as extension guidance for any other project — InspectIQ is standalone.

## Product Purpose & Boundaries

InspectIQ is a demo of an operational intelligence layer for building-inspection scheduling and field operations, built for Mecklenburg County, NC — a real county, referenced by name because this demo targets that agency specifically. Everything else (inspector identities, addresses, permits, applicants, schedules, and all operational data) remains entirely synthetic.

- **Accela remains the system of record.** InspectIQ never replaces permitting, plan review, or regulatory data ownership — it adds scheduling intelligence, disruption recovery, and decision support around it.
- **All external integrations are demo adapters** (Accela, GIS, routing, notifications). They read/write local mock data. Never claim or imply a live production connection. Architect adapters so a real implementation could later replace the mock without changing calling code.
- **All data is synthetic and deterministic.** The county name is real; nothing else is — no real people, real addresses, real permits, or real government records. No random generation on reload — use seeded/static data and explicit scenario state transitions.

## Decision Model (non-negotiable)

- **Hard constraints are deterministic and cannot be overridden by AI or recommendations** (missing skill/certification, absence, off-duty, appointment overlap, prohibited district, daily-time-limit breach). These are enforced in code, not suggested.
- **Supervisors approve all operational changes.** No recommendation auto-applies. Every schedule/assignment/notification/Accela-sync change requires explicit human approval through the Review → Acknowledge → Apply pattern.
- AI/optimization may recommend and explain; it never decides.

## Architecture

- **Domain logic must stay separate from UI components.** Scheduling, scoring, eligibility, routing, and Accela-adapter logic live outside React components (e.g. `lib/`, `adapters/`) and are independently callable/testable.
- Product scope, personas, demo data shape, scenarios, and screen list come from `docs/MASTER_BUILD_PROMPT.md` — treat it as the source of truth for *what* to build.
- Exact visual tokens, layout dimensions, copy, and interaction/state behavior come from `docs/UX_SPECIFICATION.md` — treat it as the source of truth for *how it looks and behaves*. Where the two conflict, UX spec wins on presentation; master prompt wins on scope/domain logic.

## Engineering Standards

- TypeScript strict mode everywhere. No `any` used to bypass strictness.
- **Never create placeholder buttons, dead links, or navigation items without a working screen behind them.** Every nav item and control must do something real before it ships.
- After each feature, run lint, type checking, and relevant tests before considering it done.
- **Do not modify unrelated, already-completed features** while building a new one — keep changes scoped to the milestone in progress.
- Document assumptions and any deviation from the master prompt or UX spec directly in `README.md` as you make them — don't leave undocumented judgment calls.
- **Build only one approved milestone at a time.** Do not start the next milestone's work until the current one is explicitly approved.
