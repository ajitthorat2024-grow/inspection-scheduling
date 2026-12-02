# Legacy InspectIQ demo routes (hidden)

These are the original synthetic InspectIQ demo screens (Overview, Live
operations, Schedule, Map, Inspectors, Exceptions, Analytics, Mobile inspector,
AI capabilities, How it works, Integration status, Recovery/Audit) and their
`/api/inspectiq/*` endpoints.

They are intentionally **not routed**: Next.js ignores any app folder whose name
starts with `_`, so nothing here is reachable. The code (and everything it uses
under `src/features`, `src/lib`, `src/data`, `src/adapters`) is kept unchanged.

To restore them, move `(desktop)`, `mobile`, and `api/inspectiq` back into
`src/app/` and point `src/app/page.tsx` back at `/overview`.
