# InspectIQ — Screen-by-Screen UX Specification

**Product:** AI-Assisted Inspection Operations for Accela  
**Demo environment:** Mecklenburg County Department of Building Safety  
**Demo date:** Friday, September 18, 2026  
**Document purpose:** Controlling UX/UI specification for Claude Code  
**Status:** Build-ready specification  

---

## 0. Instruction to Claude Code

Build the InspectIQ demo described in the existing master build prompt, using this document as the controlling source for visual design, screen composition, copy, responsive behavior, map behavior, and interaction states.

If this document conflicts with the earlier master prompt:

1. Preserve the earlier product scope, domain logic, deterministic demo data, and human-approval model.
2. Follow this document for layout, visual hierarchy, component dimensions, text, interaction behavior, and navigation.
3. Do not invent additional navigation, dashboards, decorative cards, AI chat surfaces, gradients, or unsupported metrics.
4. Do not place every feature on the landing page.
5. Implement the P0 journey first: normal operations → absence → impact → recovery comparison → plan approval → synchronization.

This is an operational decision product, not a marketing website and not a generic admin template.

---

# 1. Experience Goal

Within five seconds, an inspection supervisor must be able to answer:

- What is happening now?
- What needs my attention?
- Which inspections or inspectors are affected?
- What decision is the system asking me to make?
- What will happen if I approve it?

The interface must feel:

- calm under pressure
- information-dense without appearing crowded
- government-appropriate
- operational rather than analytical for its own sake
- explicit about system recommendations versus supervisor decisions
- credible as an intelligence layer around Accela

The hero moment is not a colorful dashboard. It is the transition from an operational disruption to three explainable recovery strategies and an auditable supervisor decision.

---

# 2. Supported Viewports

## 2.1 Primary desktop

- Design canvas: `1440 × 900 px`
- Minimum supported desktop width: `1280 px`
- Application uses the full viewport; do not center it inside a marketing-style max-width container.
- Left navigation remains fixed.
- Top context bar remains sticky.
- Main content may scroll vertically.
- Tables may scroll horizontally only below `1280 px`.

## 2.2 Large desktop

- At widths above `1600 px`, cap text/table content at `1760 px` but allow maps to use remaining width.
- Increase outer main-content gutters from `24 px` to `32 px`.
- Do not increase typography or card height.

## 2.3 Tablet

- Range: `768–1279 px`.
- Side navigation collapses to a `64 px` icon rail.
- Top bar retains county, sync state, notifications, and user menu.
- Two-column layouts collapse to one column except the Live Operations screen, which uses a map plus a bottom sheet.
- Tables retain their key columns and move secondary details into expandable rows.

## 2.4 Mobile

- Range: `360–767 px`.
- Only the inspector experience is required to be fully mobile-optimized.
- Supervisor screens may show a supported-view notice below `768 px` with a link to Inspector Mobile Preview.
- Minimum touch target: `44 × 44 px`.

---

# 3. Design Tokens

Implement tokens as CSS variables in `globals.css` and mirror them in Tailwind configuration where needed. Do not scatter arbitrary hex values through components.

## 3.1 Color system

| Token | Hex | Usage |
|---|---:|---|
| `--canvas` | `#F4F6F8` | Application background |
| `--surface` | `#FFFFFF` | Cards, panels, tables, dialogs |
| `--surface-subtle` | `#F8FAFC` | Secondary panel background, table headers |
| `--surface-selected` | `#EAF3FC` | Selected rows and map-linked records |
| `--border` | `#D8DEE6` | Default borders |
| `--border-strong` | `#B8C2CE` | Resizable dividers and emphasized boundaries |
| `--text-primary` | `#17212B` | Headings and primary values |
| `--text-secondary` | `#526170` | Descriptions and labels |
| `--text-muted` | `#748292` | Metadata and timestamps |
| `--nav-bg` | `#14283D` | Left navigation |
| `--nav-hover` | `#1D3852` | Navigation hover |
| `--nav-selected` | `#24557D` | Selected navigation item |
| `--primary` | `#1769AA` | Primary actions and active links |
| `--primary-hover` | `#12578F` | Primary action hover |
| `--primary-pressed` | `#0E4674` | Primary action pressed |
| `--focus` | `#66A9DC` | Focus ring |
| `--info-bg` | `#E9F3FB` | Informational callout background |
| `--info-text` | `#155B8F` | Informational callout text |
| `--success` | `#287A4D` | Success state |
| `--success-bg` | `#EAF5EF` | Success badge/callout background |
| `--warning` | `#9A6400` | Warning state |
| `--warning-bg` | `#FFF4D8` | Warning badge/callout background |
| `--danger` | `#B4232C` | Critical/blocked state |
| `--danger-bg` | `#FCEBED` | Critical badge/callout background |
| `--neutral-bg` | `#EEF1F4` | Neutral badges |
| `--route-before` | `#8A98A8` | Before-route line |
| `--route-after` | `#1769AA` | Proposed/approved route line |
| `--map-land` | `#EEF2F4` | Synthetic map land |
| `--map-road` | `#FFFFFF` | Map road |
| `--map-boundary` | `#B9C5D1` | District boundary |

### Color rules

- Never use red for ordinary selection or navigation.
- Reserve red for absent, blocked, critical, failed, or breached states.
- Amber means intervention may soon be required; it does not mean failure.
- Green means completed, approved, connected, or within target.
- Blue means interactive, selected, proposed, or informational.
- Do not use status color as the only signal. Pair it with icon, label, or pattern.
- Do not use gradients.

## 3.2 Typography

Use `Inter`, with `Arial` and `sans-serif` fallbacks.

| Style | Size / line-height | Weight | Usage |
|---|---:|---:|---|
| Display number | `32/38 px` | 650 | Exceptional hero metric only |
| Page title | `26/34 px` | 650 | One per page |
| Panel title | `18/26 px` | 650 | Major panel headers |
| Section title | `16/24 px` | 650 | Card/table sections |
| Body | `14/21 px` | 400 | Standard UI text |
| Body strong | `14/21 px` | 600 | Emphasis and row primary values |
| Table | `13/18 px` | 400 | Operational table cells |
| Table header | `12/16 px` | 650 | Uppercase optional; letter spacing `0.02em` |
| Label | `12/16 px` | 550 | Field and KPI labels |
| Metadata | `11/16 px` | 500 | Timestamps and secondary IDs |

Rules:

- Use sentence case, not title case, for controls and table headers.
- Use tabular numerals for times, percentages, distances, and counts.
- Truncate long addresses with an ellipsis only in tables; show full text in tooltip and detail panel.
- Avoid paragraphs longer than 70 characters per line inside operational panels.

## 3.3 Spacing

Use a `4 px` base grid.

| Token | Value | Common use |
|---|---:|---|
| `space-1` | `4 px` | Icon-label gap inside compact controls |
| `space-2` | `8 px` | Badge padding, related inline elements |
| `space-3` | `12 px` | Compact row padding |
| `space-4` | `16 px` | Default component padding |
| `space-5` | `20 px` | Dense panel padding |
| `space-6` | `24 px` | Main gutters and card gaps |
| `space-8` | `32 px` | Major section separation |
| `space-10` | `40 px` | Rare large separation |

Do not use unplanned values such as `18 px`, `22 px`, or `30 px` unless required by an icon or browser control.

## 3.4 Corners, borders, and elevation

- Buttons, inputs, badges: `6 px` radius.
- Cards and panels: `8 px` radius.
- Dialogs and drawers: `10 px` radius.
- Pills are reserved for statuses and filters, not ordinary cards.
- Default border: `1 px solid var(--border)`.
- Default card shadow: `0 1px 2px rgba(20, 40, 61, 0.06)`.
- Raised overlay: `0 12px 32px rgba(20, 40, 61, 0.18)`.
- Avoid floating every section. Use borders and background hierarchy before shadow.

## 3.5 Icons

- Use Lucide icons.
- Default icon size: `16 px`.
- Navigation: `18 px`.
- Hero status: `20 px`.
- Stroke width: `1.75`.
- Never place an icon inside a colored circle unless it communicates severity or step status.
- Do not use sparkle, magic-wand, robot, or brain icons for recommendations.

---

# 4. Application Shell

## 4.1 Desktop frame

```text
Viewport 1440 × 900
├── Side navigation: 224 px fixed
└── Application region: 1216 px
    ├── Top context bar: 56 px sticky
    └── Main content: calc(100vh - 56 px)
```

Main content uses `24 px` left/right padding and `20 px` top/bottom padding unless a full-bleed map screen overrides it.

## 4.2 Side navigation

- Width: `224 px` expanded; `64 px` collapsed.
- Background: `--nav-bg`.
- Top brand region: `72 px` high, `20 px` horizontal padding.
- Brand mark: simple original line icon, `28 × 28 px`.
- Brand text: `InspectIQ`, `17 px`, weight `650`, white.
- Product qualifier below brand: `Inspection Operations`, `11 px`, `#B8C8D8`.
- Navigation begins `16 px` below brand region.
- Each item: `40 px` high, `12 px` horizontal outer margin, `10 px` internal horizontal padding, `8 px` radius.
- Icon-to-label gap: `12 px`.
- Selected item: `--nav-selected`, white text, and a `3 px` light-blue left indicator.
- Hover: `--nav-hover`.
- Bottom pinned items: `Integration status`, then the user profile block.

Navigation order and labels:

1. Overview
2. Live operations
3. Schedule
4. Map
5. Inspectors
6. Exceptions
7. Analytics
8. Integration status

Do not add nested navigation for the demo.

## 4.3 Top context bar

- Height: `56 px`.
- White background with bottom border.
- Left: breadcrumb or current section, starting `20 px` from edge.
- Center-left: environment badge `DEMO · Synthetic data`.
- Right, in order:
  1. sync indicator `Synced 7:13:42 AM`
  2. notification button with unread count
  3. `Demo scenarios` secondary button
  4. user avatar and `Sarah Mitchell`
- Gaps: `16 px` between groups, `8 px` inside groups.
- Demo badge uses neutral background, not warning color.

## 4.4 Page header

- Height varies with content; target `64 px`.
- Page title aligned left.
- One-line contextual subtitle below, no more than 90 characters.
- Primary page action aligned right on the title baseline.
- Header-to-first-content gap: `16 px`.
- Avoid large empty hero regions.

---

# 5. Global Components

## 5.1 Buttons

### Primary

- Height: `36 px`; padding `0 14 px`; radius `6 px`.
- Background `--primary`; white label, `13 px`, weight `600`.
- Hover `--primary-hover`; pressed `--primary-pressed`.
- Focus: `2 px` focus ring with `2 px` offset.
- Loading: keep width fixed; spinner left; label changes to present participle.
- Disabled: `#AAB5C0` background, `0.65` opacity, `not-allowed` cursor.

### Secondary

- Same dimensions.
- White background, `--border-strong` border, `--text-primary` label.
- Hover background `--surface-subtle`.

### Destructive

- Use only for irreversible demo-state removal or cancellation.
- Never use it for `Reject recommendation`; use a secondary button.

### Text action

- Height: `32 px`.
- Blue label, underline only on hover.
- Used for `View details`, `Why this recommendation?`, and table row actions.

## 5.2 Form controls

- Input/select height: `36 px` desktop; `44 px` mobile.
- Horizontal padding: `10 px`.
- Label sits `6 px` above control.
- Placeholder uses `--text-muted`.
- Error message appears `4 px` below control with alert icon.
- Filters may use compact `32 px` controls.

## 5.3 Status badges

- Height: `22 px`.
- Padding: `0 8 px`.
- Radius: `999 px`.
- Font: `11 px`, weight `650`.
- Include a `6 px` status dot for live operational status.

Standard labels:

| State | Visual treatment |
|---|---|
| Completed / Connected / Approved | Green text on green background |
| In progress / On route / Proposed | Blue text on blue background |
| At risk / Delayed / Pending | Amber text on amber background |
| Absent / Failed / Blocked / Breached | Red text on red background |
| Requested / Off duty / Draft | Neutral text on neutral background |

## 5.4 KPI cards

- Height: `88 px`.
- White surface, border, `8 px` radius, no decorative icon.
- Padding: `16 px`.
- Label top: `12 px`, secondary text.
- Value: `26 px`, weight `650`, margin-top `4 px`.
- Optional comparison or context: `11 px`, aligned below or right of value.
- Clickable only if it applies a visible filter. If clickable, show hover border and pointer cursor.

## 5.5 Tables

- Header height: `36 px`.
- Standard row height: `48 px`.
- Expanded row height is content-driven.
- Header background: `--surface-subtle`.
- Horizontal cell padding: `12 px`.
- Sticky header in scroll containers.
- Row hover: `#F7F9FB`.
- Selected row: `--surface-selected` plus `3 px` left blue bar.
- Critical row: do not tint the entire row red; use status badge and a `3 px` red left bar.
- Sort indicator appears only on sortable columns.
- Numeric values align right; text left; times centered when displayed alone.
- Row actions remain hidden until hover/focus, except the main action.

## 5.6 Drawers

- Desktop right drawer: `440 px` wide.
- Large explanation drawer: `520 px` wide.
- Header: `64 px`, sticky.
- Footer: `64 px`, sticky when actions exist.
- Content padding: `20 px`.
- Background overlay: `rgba(20, 40, 61, 0.28)` only when drawer is modal.
- Inspection detail drawers opened from maps are non-modal and leave map interactive.

## 5.7 Dialogs

- Standard: `560 px` wide.
- Approval dialog: `680 px` wide.
- Max height: `calc(100vh - 80 px)`.
- Title, concise consequence statement, summary, actions.
- Primary action on right; secondary on left of primary.
- Do not place more than three footer actions.

## 5.8 Toasts

- Top-right, `360 px` wide, `12 px` from viewport edge below top bar.
- Auto-dismiss success after `5 seconds`.
- Errors remain until dismissed.
- Toast text describes the completed action, not merely `Success`.

## 5.9 Skeletons

- Preserve final layout dimensions.
- Use neutral pulsing bars; never show spinners across the whole dashboard.
- Scenario analysis may use a single spinner inside the action button plus step progress in the panel.

---

# 6. Map System

The demo map must work without an API key. Prefer a local SVG-based Mecklenburg County map or MapLibre/Leaflet with bundled/safe tiles. The visual behavior below is required regardless of renderer.

## 6.1 Base map

- Five labeled district polygons: Huntersville, Charlotte, Matthews, Pineville, Steele Creek.
- District fill opacity: `8%`; boundary `1 px`.
- Roads use white lines with subtle gray casing.
- No satellite imagery.
- Map controls: zoom in, zoom out, fit to results; top-right stack.
- Map attribution appears at bottom-right when required by the renderer.

## 6.2 Inspection markers

- Default: `12 px` filled circle with `2 px` white border.
- Completed: green.
- In progress: blue with small center dot.
- At risk: amber diamond, `14 px`.
- Unassigned/critical: red outlined diamond with white center.
- Selected: `20 px` outer blue halo, no bounce animation.
- P1 uses a small exclamation overlay; never rely only on marker size.
- At zoomed-out levels, cluster when markers would overlap; cluster shows count and highest severity color.

## 6.3 Inspector markers

- `28 px` circular avatar or initials.
- `3 px` status ring.
- Small directional arrow if on route.
- Absent inspectors are removed from live position display and represented in the alert/recovery panel.

## 6.4 Routes

- Active route: `3 px` solid blue.
- Before route: `2 px` dashed gray.
- Proposed route: `3 px` blue with `80%` opacity.
- Conflict segment: `3 px` amber.
- Sequence stops use numbered `20 px` circles.
- Before/after comparison includes a compact legend and a two-position toggle: `Before` / `Proposed`.

## 6.5 Map selection behavior

1. Hover marker → compact tooltip with permit ID, inspection type, time window, and assigned inspector.
2. Click marker → select related table/list row and open a non-modal detail drawer.
3. Click table row → center map on marker at a reasonable zoom; do not over-zoom.
4. Shift-click a second inspector/inspection → compare only where comparison is supported.
5. Escape → clear drawer first, then clear selection.
6. `Fit to results` → fit only visible filtered markers with `48 px` map padding.

## 6.6 Map empty/error states

- No results: keep district boundaries visible; centered message `No locations match these filters.` with `Clear filters`.
- Renderer failure: show a static county schematic and message `Live map unavailable. Inspection records remain available in the list.`
- Never block core recovery decisions because the map failed.

---

# 7. Global Interaction States

Every reusable interactive component must implement:

| State | Required behavior |
|---|---|
| Default | Clear label, stable layout, adequate contrast |
| Hover | Subtle background/border change; tooltip for icon-only control |
| Keyboard focus | Visible `2 px` blue ring; logical tab order |
| Pressed | Darker action color or inset feedback |
| Selected | Blue-tinted surface plus structural indicator |
| Disabled | Visually muted; tooltip explains why if non-obvious |
| Loading | Preserve dimensions; show progress without layout shift |
| Empty | Explain why empty and offer one relevant recovery action |
| Error | Describe failure and whether data/actions are safe; offer retry |
| Stale | Amber inline banner with last successful update time |

All icon-only buttons require `aria-label` and tooltip. All dialogs trap focus. All scenario changes announce results through an `aria-live` region.

---

# 8. Screen 1 — Operations Overview

**Route:** `/overview`  
**Purpose:** Establish the current operating state and lead the supervisor to the highest-priority decision.  
**Primary question:** Is today under control?

## 8.1 Layout at 1440 × 900

Available content width after navigation and gutters: approximately `1168 px`.

1. Page header: `64 px`.
2. Status summary strip: `48 px`.
3. KPI grid: six equal cards in one row, `12 px` gaps, `88 px` high.
4. Main grid below, margin-top `16 px`:
   - left/main: `minmax(0, 2fr)`
   - right: `360 px`
   - gap: `16 px`
5. Left column:
   - Live operations map: `350 px` high.
   - Today's progress: `180 px` high, margin-top `16 px`.
6. Right column:
   - Operational attention panel: `300 px` minimum.
   - Inspector capacity panel: remaining height, margin-top `16 px`.

## 8.2 Header copy

- Title: `Inspection operations`
- Subtitle: `Friday, September 18, 2026 · 7:00 AM operating view`
- Right action: `Review exceptions` secondary button with current count.

## 8.3 Status summary strip

Normal state:

- Green leading icon.
- Primary text: `Operations are within plan`
- Secondary text: `All five districts are staffed. Two assignments require review before 8:00 AM.`
- Right text action: `View readiness details`

After absence:

- Amber/red leading icon.
- Primary text: `Huntersville district disruption requires a decision`
- Secondary text: `Michael Rodriguez is unavailable; 8 inspections are affected.`
- Primary action: `Open recovery workspace`

## 8.4 KPI cards

Order:

1. Inspections today — `42`
2. Completed — `11`
3. In progress — `5`
4. At risk — `3`
5. Unassigned — `2`
6. Average utilization — `78%`

Behavior:

- Clicking `At risk` routes to `/exceptions?status=at-risk`.
- Clicking `Unassigned` routes to `/schedule?assignment=unassigned`.
- Other cards are non-interactive unless a meaningful filtered destination exists.
- After recovery approval, animate value changes using a `180 ms` crossfade, not a count-up animation.

## 8.5 Live operations map panel

Panel header:

- Title: `Live operations map`
- Context: `42 inspections · 11 active inspectors`
- Controls: district filter, status filter, `Open full map`.

Map occupies the remaining panel area. Show all districts, inspection markers, and active inspectors. Initially fit the entire county.

Below the map inside the panel, a `36 px` legend bar displays: `Inspector`, `In progress`, `At risk`, `Unassigned`.

## 8.6 Operational attention panel

Header: `Needs attention` with count badge.

Each alert row is `72 px` minimum with:

- severity bar, `3 px` at left
- `16 px` icon
- title
- one-line impact
- timestamp
- chevron

Normal examples:

1. `Two assignments unconfirmed` / `Confirmation due by 8:00 AM` / `6:52 AM`
2. `Charlotte district nearing capacity` / `Emily Carter at 91% utilization` / `6:55 AM`

Absence state places this first:

- `Inspector unavailable`
- `Michael Rodriguez · 8 inspections affected`
- `7:05 AM`
- Button inside expanded row: `Analyze impact`

Clicking an alert selects/highlights related map records. Do not open a generic modal.

## 8.7 Inspector capacity panel

Header: `Inspector capacity` with filter `All districts`.

Show a maximum of six inspectors with:

- `28 px` avatar
- name and district
- `96 px` utilization bar
- percentage
- status badge

Sort: operational risk first, then utilization descending. Footer link: `View all inspectors`.

## 8.8 Today's progress

- Header: `Today's progress`
- Horizontal time scale from `7:30 AM` to `4:30 PM`.
- Stacked area or bars for planned vs completed inspections by hour.
- Current-time line at `7:00 AM` in normal state or scenario-specific time.
- Keep chart axes/labels sparse. Tooltip shows planned, completed, at risk.

## 8.9 Screen states

- Loading: KPI and panel skeletons; map shell remains visible.
- No alerts: green empty panel with `No operational exceptions require review.`
- Sync stale: banner below header `Operational data last synchronized at 6:48 AM. Recommendations are temporarily unavailable.`
- After scenario trigger: absence alert enters with `180 ms` fade/slide; no flashing.

---

# 9. Screen 2 — Live Operations Control Tower

**Route:** `/operations`  
**Purpose:** Monitor current inspector movement, active inspections, and operational events.  
**Primary question:** Where is pressure building right now?

## 9.1 Full-bleed layout

Below the `56 px` top bar, this screen uses the available height without ordinary main gutters.

Three columns:

- Inspector rail: `300 px`, white surface, right border.
- Map: fluid, minimum `560 px`.
- Event rail: `336 px`, white surface, left border.

Each column has a `52 px` local header. Columns independently scroll where appropriate.

## 9.2 Inspector rail

Header:

- Title `Inspectors`
- Count `11 active`
- Filter icon opens a compact popover.

Search field: `Search inspector` at `36 px` height with `12 px` margins.

Inspector row: `68 px`.

Contents:

- avatar and live-status ring
- name
- status + current/next activity
- assigned count
- utilization percentage

Sort groups:

1. Needs attention
2. Active
3. Available
4. Off duty

Click selects inspector, isolates route, and opens a `240 px` bottom map summary. Double-click is not required.

## 9.3 Center map

Top-left overlay:

- segmented view: `Live` selected / `Routes` / `Districts`
- last updated label

Bottom-left overlay:

- current scenario state, such as `Normal operations` or `Disruption active`
- button `Open recovery` when applicable

Map inspector tooltip:

- Daniel Brooks
- `On route to BLD-2026-01482`
- `ETA 9:24 AM · 72% utilized`

## 9.4 Event rail

Header:

- Title `Operational events`
- toggle `All` / `Action required`

Events are grouped by time and connected by a subtle vertical rule.

Required absence storyline:

- `07:05` — `Michael Rodriguez marked absent`
- `07:06` — `8 assignments identified as impacted`
- `07:06` — `Recovery analysis ready`
- `07:12` — `Sarah Mitchell approved Strategy A`
- `07:13` — `6 applicant notifications delivered`
- `07:13` — `Accela demo synchronization completed`

Actionable event row includes one action only. Example: `Review recovery options`.

## 9.5 Interaction

- Selecting an event highlights its related inspectors, inspections, and routes.
- Selecting an inspector filters events but shows a `Clear inspector filter` chip.
- Map updates must not reset the event scroll position.
- New demo event uses a subtle blue dot and `180 ms` background transition.
- A `Pause live updates` menu option freezes visual updates but does not reset scenario state.

---

# 10. Screen 3 — Disruption Impact Review

**Route:** `/recovery/RP-0918-001/impact`  
**Purpose:** Explain what happened and verify affected work before optimization.  
**Primary question:** What is the operational impact of this absence?

This page is entered after clicking `Analyze impact` or `Open recovery workspace`.

## 10.1 Page header

- Breadcrumb: `Live operations / Recovery RP-0918-001`
- Title: `Inspector absence: impact review`
- Subtitle: `Michael Rodriguez is unavailable for the remainder of September 18.`
- Right badge: `Decision required`

## 10.2 Decision stepper

Directly below header, height `48 px`:

1. `Impact` — active
2. `Recovery options` — upcoming
3. `Review changes` — upcoming
4. `Approval & sync` — upcoming

Use numbered circles and connecting lines. Completed steps get a checkmark. Clicking completed steps is permitted; clicking upcoming steps is disabled until data exists.

## 10.3 Alert banner

- Red-tinted left edge, neutral body.
- Title: `8 inspections no longer have an available inspector`
- Supporting text: `Three appointment windows are at risk, including one final occupancy inspection.`
- Timestamp and source: `Detected 7:05 AM · Inspector availability feed`

## 10.4 Impact metric row

Five equal compact cards, `80 px` high:

1. Affected inspections — `8`
2. Work remaining — `5h 20m`
3. Existing travel — `94 min`
4. Windows at risk — `3`
5. High priority — `2`

## 10.5 Main split

- Left: `60%`, affected-inspections table.
- Right: `40%`, impact map and inspector summary.
- Gap: `16 px`.
- Height target: `430 px`.

## 10.6 Affected-inspections table

Panel header:

- Title `Affected inspections`
- Filter chips: `All 8`, `At risk 3`, `High priority 2`

Exact columns:

| Column | Width | Content |
|---|---:|---|
| Priority | `72 px` | P1–P4 badge |
| Permit / inspection | `190 px` | Permit ID, type below |
| Address | fluid, min `180 px` | Street and district below |
| Window | `120 px` | Start–end |
| Duration | `76 px` | Minutes |
| Risk | `100 px` | At risk / Unassigned |

Default sort: service-window start ascending, with P1/P2 promoted when tied.

Click row selects map marker and opens inspection details in the right panel, replacing inspector summary without leaving the page.

## 10.7 Impact map

- Panel title: `Geographic impact`
- Show Michael's previous route as dashed gray.
- Eight affected stops are numbered.
- At-risk stops use amber outline; P1 uses red overlay.
- District boundary for Huntersville is emphasized.
- No proposed routes yet.

Below map, display:

- `Huntersville district capacity reduced 34%`
- `Nearest qualified available inspectors: Daniel Brooks, Robert Williams, Lisa Patel`

These are factual outputs from demo data, not an AI paragraph.

## 10.8 Footer decision bar

Sticky within main area, height `72 px`, white with top border.

- Left: `Impact analysis uses demo scheduling policy v1.0.` text action `View policy`.
- Right: secondary `Return to operations`; primary `Generate recovery options`.

When generating:

- Button label: `Generating options…`
- Show deterministic three-step progress in place: `Checking eligibility` → `Evaluating routes` → `Comparing impact`.
- Total animation should last `1.2–1.8 seconds` so the calculation feels real but does not slow the demo.
- Then navigate to the Recovery Workspace.

---

# 11. Screen 4 — Recovery Workspace (Hero Screen)

**Route:** `/recovery/RP-0918-001/options`  
**Purpose:** Compare valid recovery strategies and select a plan.  
**Primary question:** Which recovery objective should we use?

## 11.1 Page composition

1. Compact header and stepper: `92 px` total.
2. Impact context strip: `48 px`.
3. Strategy comparison region: `220 px`.
4. Detail workspace fills remaining viewport, minimum `380 px`.
5. Sticky bottom decision bar: `72 px`.

Avoid vertical scrolling at `1440 × 900` for the main comparison. Internal table/detail regions may scroll.

## 11.2 Header

- Breadcrumb: `Live operations / Recovery RP-0918-001`
- Title: `Choose a recovery strategy`
- Subtitle: `All options satisfy required skills, certifications, availability, and district rules.`
- Status badge: `3 valid strategies`

## 11.3 Context strip

Left:

- red absence icon
- `Michael Rodriguez unavailable`
- `8 inspections · 5h 20m work · 3 windows at risk`

Right:

- `Policy: Demo scheduling policy v1.0`
- `Generated 7:06:18 AM`

## 11.4 Strategy cards

Three equal-width cards with `12 px` gaps. Height `204 px`. Cards must align metric rows exactly.

### Card A

- Label: `Strategy A`
- Title: `Minimum applicant disruption`
- Badge: `Recommended`
- Core statement: `Preserve 7 of 8 appointment windows.`
- Metrics:
  - Same-day: `7/8`
  - Rescheduled: `1`
  - Travel: `135 min`
  - Overtime risk: `Low`
- Footer: `Best overall balance`

### Card B

- Label: `Strategy B`
- Title: `Minimum travel`
- Core statement: `Reduce travel while balancing district coverage.`
- Metrics:
  - Same-day: `6/8`
  - Rescheduled: `2`
  - Travel: `113 min`
  - Overtime risk: `Low`
- Footer: `22 fewer travel minutes than A`

### Card C

- Label: `Strategy C`
- Title: `Maximum same-day completion`
- Core statement: `Complete all affected inspections today.`
- Metrics:
  - Same-day: `8/8`
  - Rescheduled: `0`
  - Travel: `149 min`
  - Overtime risk: `1 inspector`
- Footer: `Highest workload pressure`

### Card states

- Default: white border.
- Hover: stronger border and very subtle elevation.
- Selected: `2 px` blue border, blue-tinted header, radio indicator checked.
- Recommended is not automatically selected until the page loads; after `300 ms`, select A and announce it for accessibility.
- Keyboard: left/right arrows move among cards; Enter selects.
- `Why recommended?` opens the explanation drawer.

## 11.5 Comparison strip/table

Below card summaries, allow `Compare all metrics` to expand a compact table. On desktop it may remain visible within the lower workspace as a tab.

Exact columns:

| Metric | Strategy A | Strategy B | Strategy C |
|---|---:|---:|---:|
| Same-day completion | 7/8 | 6/8 | 8/8 |
| Windows preserved | 7 | 6 | 7 |
| Rescheduled | 1 | 2 | 0 |
| Total travel | 135 min | 113 min | 149 min |
| Travel distance | 61.4 mi | 49.2 mi | 67.8 mi |
| Inspectors changed | 4 | 3 | 5 |
| Above 85% utilization | 2 | 0 | 3 |
| Overtime risk | Low | Low | Medium-high |
| SLA risk | Low | Medium | Low |
| Applicant impact | Low | Medium | Low-medium |

Best value in each row gets subtle blue emphasis, never green checkmarks across the entire table because objectives differ.

## 11.6 Lower detail workspace

Tabs:

1. `Assignment changes (8)`
2. `Route impact`
3. `Workload impact`
4. `Applicant impact`

Default: `Assignment changes`.

### Assignment changes table

Exact columns:

| Column | Width | Content |
|---|---:|---|
| Inspection | `170 px` | permit ID, type |
| Time window | `112 px` | requested window |
| Previous | `150 px` | Michael Rodriguez |
| Proposed | `180 px` | inspector select/read-only selection |
| New ETA | `92 px` | estimated arrival |
| Impact | `112 px` | On time / +22 min / Reschedule |
| Reason | fluid, min `220 px` | one-line top reason + details action |

Reason example:

`Qualified · Same district · 8 min added travel` followed by `View reasoning`.

Rows with rescheduling use amber left bar. No invalid inspector should appear as a selectable option unless `Show ineligible` is deliberately enabled in modify mode.

### Route impact tab

- Two-panel map: left `Before`, right `Proposed`, or one map with toggle at widths below `1440 px`.
- Metrics above map: `+41 travel min`, `+28.0 mi`, `7 windows preserved`, `4 inspectors changed`.
- Selecting an inspector isolates before and proposed routes.

### Workload impact tab

Table columns:

- Inspector
- District
- Before workload
- Added work
- New utilization
- Travel change
- Risk

Use horizontal bars with a preferred threshold marker at `85%` and hard limit at `100%`.

### Applicant impact tab

Table columns:

- Applicant / contractor
- Inspection
- Original window
- Proposed window
- Change
- Notification

Do not imply notifications were sent before approval. Status must say `Will notify on approval`.

## 11.7 Recommendation explanation drawer

Title: `Why Strategy A is recommended`

Top summary:

`Strategy A provides the best balance of customer commitments, travel, and inspector workload under the configured demo policy.`

Sections:

1. `Hard constraints satisfied`
   - All assigned inspectors have required trade skills.
   - All required certifications are present.
   - No fixed appointments overlap.
   - No prohibited district assignment is created.
2. `Operational outcomes`
   - 7 of 8 service windows remain unchanged.
   - No inspector exceeds the hard daily-time limit.
   - Two inspectors finish above the preferred 85% threshold.
3. `Why not Strategy B?`
   - Saves 22 travel minutes but reschedules one additional applicant.
4. `Why not Strategy C?`
   - Completes all eight today but creates one overtime risk and the least balanced workload.
5. `Policy disclosure`
   - Label: `Demo scheduling policy — not official county policy`.
   - Show configured weights.

Footer action: `Close explanation` only.

## 11.8 Sticky decision bar

- Left: selected plan summary `Strategy A · 7/8 same-day · 1 rescheduled · Low risk`.
- Right controls:
  - secondary `Modify assignments`
  - secondary `Save as draft`
  - primary `Review recovery plan`

Do not approve directly from this screen. Review is a separate control point.

---

# 12. Screen 5 — Modify Assignments

**Route:** Same as Recovery Workspace; opened as a mode, not separate navigation.  
**Purpose:** Allow a supervisor to adjust a proposed plan with immediate validation.

## 12.1 Mode behavior

- Page title changes to `Modify Strategy A`.
- Strategy cards collapse into a `48 px` summary strip.
- Assignment table becomes editable.
- Map remains visible to the right in a `42/58` split.
- Sticky footer shows `Discard changes` and `Validate changes`.

## 12.2 Inspector selector

On open, show eligible inspectors first.

Each option contains:

- name
- district
- skills match
- resulting utilization
- added travel
- service-window result

Toggle: `Show ineligible inspectors`.

Ineligible options are disabled and show exact reason:

- `Missing electrical certification`
- `Unavailable during service window`
- `District assignment prohibited`
- `Would exceed daily maximum`

## 12.3 Validation

After any change, recompute affected metrics within `300 ms` and label them `Updated estimate`.

If valid:

- Blue inline notice: `Plan remains valid. Travel increases by 9 minutes.`

If invalid:

- Red row-level message plus top summary.
- `Validate changes` disabled until hard-constraint errors are resolved.
- Example: `Cannot assign Emily Carter. Required structural certification is missing.`

Soft-constraint warning does not block save:

- `This change places Daniel Brooks at 92% utilization, above the preferred 85% threshold.`

## 12.4 Unsaved exit

If user navigates away, dialog:

- Title: `Discard assignment changes?`
- Body: `Your changes have not been added to the recovery plan.`
- Actions: `Continue editing`, `Discard changes`.

---

# 13. Screen 6 — Review and Approve Recovery Plan

**Route:** `/recovery/RP-0918-001/review`  
**Purpose:** Make consequences explicit before the supervisor commits changes.  
**Primary question:** Exactly what will change when I approve?

## 13.1 Header

- Title: `Review recovery plan`
- Subtitle: `No changes have been applied to Accela or applicant communications.`
- Stepper: `Review changes` active.

## 13.2 Summary panel

White panel, `112 px` high:

- `Strategy A — Minimum applicant disruption`
- `6 assignments changed`
- `1 inspection rescheduled`
- `1 assignment retained with revised route`
- `6 applicant notifications prepared`
- `8 Accela updates prepared`

Include `Low operational risk` badge and `View policy rationale` link.

## 13.3 Change groups

Accordion sections, all expanded by default on desktop:

1. `Assignment changes (6)`
2. `Schedule changes (2)`
3. `Applicant communications (6)`
4. `Accela updates (8)`

### Assignment change columns

- Inspection
- Previous inspector
- New inspector
- Original ETA
- New ETA
- Reason

### Schedule change columns

- Inspection
- Original window
- New window
- Applicant impact
- Supervisor note

### Applicant communications columns

- Recipient
- Channel
- Message purpose
- Send timing
- Preview

### Accela update columns

- Record ID
- Operation
- Field(s)
- Previous value
- New value
- Status (`Prepared`)

## 13.4 Acknowledgment

Before approval, show one checkbox:

`I reviewed the assignment, schedule, communication, and Accela changes in this recovery plan.`

Approval remains disabled until checked. This is a demo safeguard and communicates enterprise governance.

## 13.5 Actions

Sticky footer:

- Left: `Back to recovery options`
- Right: `Save as draft`; primary `Approve and apply plan`.

Clicking approve opens confirmation dialog.

## 13.6 Confirmation dialog

- Title: `Approve and apply Strategy A?`
- Body: `This will update the demo schedule, regenerate affected routes, prepare applicant notifications, and synchronize changes through the Accela demo adapter.`
- Summary chips: `6 reassignments`, `1 reschedule`, `8 record updates`.
- Small note: `All activity will be recorded in the audit trail.`
- Actions: `Cancel`; primary `Approve and apply`.

---

# 14. Screen 7 — Approval and Synchronization Progress

**Route:** `/recovery/RP-0918-001/apply`  
**Purpose:** Show controlled application of approved changes and make simulated integrations explicit.

## 14.1 Progress panel

Centered white panel, width `720 px`, margin-top `40 px`.

Header:

- `Applying approved recovery plan`
- `Approved by Sarah Mitchell at 7:12:33 AM`

Four progress steps:

1. `Update internal schedule`
2. `Regenerate inspector routes`
3. `Prepare and deliver notifications`
4. `Synchronize Accela demo adapter`

Each step states `Pending`, `In progress`, or `Complete`. Run deterministic sequence over `2.5–3.5 seconds`. Do not use fake percentages.

## 14.2 Completion state

Replace header with:

- Green check.
- Title: `Operations rebalanced`
- Text: `Strategy A was applied successfully. Seven of eight affected inspections remain scheduled today.`

Outcome cards:

- `6` assignments updated
- `4` routes regenerated
- `6` notifications delivered
- `8` Accela records synchronized

Notice:

`Demonstration environment — notification and Accela updates were processed by simulation adapters.`

Actions:

- Primary `Return to live operations`
- Secondary `View audit trail`
- Text `Review updated schedule`

## 14.3 Partial failure state

Support a deterministic developer/test state even if not used in the default demo:

- Completed internal schedule and routes remain marked complete.
- Failed adapter step becomes red.
- Message: `The plan is approved, but 2 Accela demo updates did not synchronize.`
- Actions: `Retry synchronization`, `View failed updates`.
- Do not roll back completed internal work silently.

---

# 15. Screen 8 — Inspector Directory

**Route:** `/inspectors`  
**Purpose:** Review availability, qualifications, workload, and district coverage.

## 15.1 Header and controls

- Title: `Inspectors`
- Subtitle: `Availability, skills, certifications, and today's assigned capacity.`
- Right: `12 inspectors` neutral count.

Filter bar, `52 px`:

- search
- district
- skill/trade
- status
- utilization risk
- `Clear filters`

## 15.2 Table columns

| Column | Width | Behavior |
|---|---:|---|
| Inspector | `220 px` | avatar, name, title |
| Status | `104 px` | badge |
| Home district | `112 px` | district |
| Skills | fluid, min `220 px` | first 3 chips + count |
| Inspections | `92 px` | assigned count |
| Work | `88 px` | inspection minutes |
| Travel | `80 px` | minutes |
| Utilization | `150 px` | bar + percentage |
| Next activity | `150 px` | time and type |
| Actions | `56 px` | overflow menu |

Default sort: status risk, then utilization descending.

Michael after scenario:

- red `Absent` badge
- utilization bar replaced by `Unavailable`
- next activity `8 inspections reassigned`

Click row opens Inspector Detail.

---

# 16. Screen 9 — Inspector Detail

**Route:** `/inspectors/DAN-002`  
**Purpose:** Understand one inspector's day, capacity, qualifications, and route.

## 16.1 Header

Left identity block:

- `48 px` avatar
- `Daniel Brooks`
- `Senior Building Inspector · Huntersville District`
- `On route` badge

Right actions:

- `View on live map`
- overflow menu

## 16.2 KPI row

Five cards:

1. Inspections — `7`
2. Inspection work — `5h 35m`
3. Travel — `1h 24m`
4. Utilization — `81%`
5. Route efficiency — `86/100`

## 16.3 Content grid

- Left `58%`: daily timeline.
- Right `42%`: route map.
- Below: qualifications and availability in two equal panels.

### Timeline row structure

- time
- route/travel segment
- inspection type and permit ID
- address
- appointment window
- status

Changed assignment has blue left bar and label `Added by recovery RP-0918-001`.

### Route map

- Numbered stops.
- Current location.
- Next stop emphasized.
- Metrics footer: `31.8 mi · 1h 24m travel · 7 stops`.

### Qualifications

Sections: Skills, Certifications, Allowed districts. Show validity date when applicable.

### Availability

Show workday, break, maximum daily minutes, assigned minutes, and remaining flexible capacity.

---

# 17. Screen 10 — Schedule

**Route:** `/schedule`  
**Purpose:** Inspect and manually adjust the day's detailed schedule after operational decisions.  
**Important:** This supports the story but is not the hero screen.

## 17.1 Header controls

- Title `Schedule`
- Date control fixed to `Sep 18, 2026` for demo.
- View toggle `Timeline` selected / `List`.
- Filters: district, trade, status.
- Right: `Unassigned (2)` secondary button.

## 17.2 Timeline structure

- Sticky time axis starts at `7:30 AM`, ends `4:30 PM`.
- Label column: `220 px`.
- Hour width: `120 px`; 15-minute snap grid.
- Inspector lane height: `72 px`.
- Travel buffers use a thin gray connector, not a full event card.
- Fixed service window appears as a subtle bracket behind the appointment.
- Current time line: `2 px` blue.

Appointment card:

- inspection type
- permit ID
- start/end time
- status dot
- priority indicator only for P1/P2

## 17.3 Drag/drop

- Dragging begins after `120 ms` hold to avoid accidental movement.
- Valid lanes highlight blue.
- Soft-risk lanes highlight amber.
- Ineligible lanes remain neutral and show prohibited cursor.
- Drop on invalid lane returns card to origin and displays reason near the card.
- Drop on soft-risk lane opens confirmation popover with calculated impact.
- All manual changes require `Review changes` before application.

## 17.4 Conflict examples

Hard block:

`Cannot assign to Emily Carter — structural certification is required.`

Soft warning:

`This change adds 23 travel minutes and moves utilization to 91%.`

## 17.5 List columns

- Time
- Permit / inspection
- Address
- District
- Inspector
- Window
- Duration
- Priority
- Status
- Risk

---

# 18. Screen 11 — Full Map

**Route:** `/map`  
**Purpose:** Explore geographic workload, routes, and district pressure.

## 18.1 Layout

- Full-bleed map below top bar.
- Left filter panel: `304 px`, collapsible to `48 px`.
- Bottom selected-record tray: `112 px`, appears only on selection.
- Map layer control top-right.

## 18.2 Filter panel

Header: `Map filters`.

Controls:

- date
- inspectors multi-select
- district
- trade
- status
- priority
- toggle `Show routes`
- toggle `Show district boundaries`
- button `Clear filters`

Results summary: `42 inspections · 11 inspectors`.

## 18.3 Layer choices

- `Operations` default
- `Routes`
- `Capacity by district`
- `At-risk inspections`

Capacity layer uses a restrained sequential blue scale; at-risk overlay uses marker status, not a red heat map covering everything.

## 18.4 Selected-record tray

For inspection:

- permit and type
- address
- scheduled window
- assigned inspector
- current status
- risk
- actions: `View inspection`, `View inspector`, `Open in schedule`

For inspector:

- identity/status
- current/next activity
- inspections remaining
- utilization
- route miles/time
- action `Open inspector detail`

---

# 19. Screen 12 — Exception Center

**Route:** `/exceptions`  
**Purpose:** Convert alerts into owned, trackable operational work.

## 19.1 Header

- Title: `Exceptions`
- Subtitle: `Operational conditions requiring review, action, or monitoring.`
- Count summary: `3 action required · 5 monitoring`.

## 19.2 Tabs

- `Action required (3)`
- `Monitoring (5)`
- `Resolved today (7)`

## 19.3 Table columns

| Column | Width | Content |
|---|---:|---|
| Severity | `88 px` | Critical / High / Medium / Low |
| Exception | fluid, min `220 px` | type and description |
| Affected | `110 px` | record count |
| District | `96 px` | district |
| Recommended action | fluid, min `220 px` | concise action |
| Owner | `140 px` | person/team |
| Detected | `96 px` | time |
| Status | `112 px` | badge |
| Action | `120 px` | main action |

Required exception types:

- Inspector absent
- Appointment at risk
- Certification mismatch
- Capacity exceeded
- Applicant unavailable
- Emergency inspection
- Travel delay
- Unassigned inspection

## 19.4 Exception detail drawer

Sections:

1. What happened
2. Operational impact
3. Recommended action
4. Affected records
5. Owner and status
6. Event history

Main button is context-specific: `Open recovery`, `Assign inspection`, or `Notify applicant`.

---

# 20. Screen 13 — Analytics

**Route:** `/analytics`  
**Purpose:** Review operational performance trends without overstating business impact.

## 20.1 Header

- Title: `Operations analytics`
- Subtitle: `Illustrative metrics calculated from synthetic demo data.`
- Date range: `Last 30 demo days`.
- Visible badge: `DEMO DATA`.

## 20.2 KPI row

Four cards:

- On-time inspection rate — `87%`
- Same-day recovery rate — `92%`
- Average travel / inspector — `64 min`
- Inspection utilization — `79%`

Each card includes a basis link `How calculated`.

## 20.3 Chart grid

Two columns, `16 px` gap.

1. `Service-window compliance` — line chart, `280 px`.
2. `Travel by district` — horizontal bar chart, `280 px`.
3. `Inspection volume by trade` — stacked bar, `280 px`.
4. `Inspector utilization` — distribution/ordered bar, `280 px`.

Bottom full-width table: `Operational metrics by district`.

Columns:

- District
- Inspection volume
- On-time rate
- Avg. travel
- Avg. utilization
- Reassignment rate
- Backlog

## 20.4 Chart behavior

- Never use 3D, pie charts, or more than five simultaneous series.
- Tooltips show exact value and basis.
- Legends sit above chart, left aligned.
- Empty chart explains missing data rather than rendering axes with zeros.
- All numbers are labeled `Illustrative demo estimate` where they represent modeled benefit.

---

# 21. Screen 14 — Integration Status

**Route:** `/integrations`  
**Purpose:** Make system boundaries, simulation status, and synchronization health obvious.

## 21.1 Header

- Title: `Integration status`
- Subtitle: `Demo adapters simulate external systems; no production systems are connected.`
- Prominent neutral badge: `DEMONSTRATION ENVIRONMENT`.

## 21.2 Integration cards

Four rows/cards, each `104 px` high:

1. `Accela Civic Platform`
   - Status: `Connected — Demo adapter`
   - Last sync: `7:13:42 AM`
   - Records synchronized: `42`
   - Pending: `0`
   - Failed: `0`
2. `GIS`
   - `Connected — Synthetic GIS`
3. `Routing`
   - `Connected — Deterministic demo engine`
4. `Notifications`
   - `Connected — Simulation`

Each row includes `View activity`.

## 21.3 Accela activity table

Columns:

- Time
- Record ID
- Operation
- Direction
- Status
- Duration
- Correlation ID
- Details

Use labels such as `Simulated write` and never imply a production transaction occurred.

## 21.4 Architecture boundary panel

Simple horizontal relationship:

`Accela demo adapter → InspectIQ operational services → Supervisor-approved updates`

Text below:

`In production, adapter contracts can be implemented against approved Accela REST APIs and agency integration controls.`

---

# 22. Screen 15 — Audit Trail

**Route:** `/audit` or accessible from recovery completion.  
**Purpose:** Prove who recommended, reviewed, approved, and synchronized each change.

## 22.1 Filters

- date/time
- actor
- action type
- object type
- recovery plan
- correlation ID search

## 22.2 Table columns

- Timestamp
- Actor
- Action
- Object
- Before / after summary
- Reason
- Correlation ID
- Details

Rows expand to show formatted before/after JSON-like fields, but do not show raw application JSON by default.

Required entries:

- `07:05:02` — Availability feed — Michael Rodriguez marked absent.
- `07:06:18` — InspectIQ — Recovery plan `RP-0918-001` generated.
- `07:12:33` — Sarah Mitchell — Strategy A approved.
- `07:12:41` — InspectIQ — Six assignments updated.
- `07:13:01` — Notification adapter — Six simulated notifications delivered.
- `07:13:42` — Accela demo adapter — Eight simulated record updates synchronized.

System events and human decisions must be visually distinct by actor icon and label, not just color.

---

# 23. Screen 16 — Emergency Inspection Scenario

**Entry:** Demo scenarios → `Add emergency inspection`  
**Primary location:** Live Operations overlay/drawer  
**Purpose:** Demonstrate inserting urgent work with limited disruption.

## 23.1 Trigger result

At scenario time `10:20 AM`, show high-severity event:

- `Emergency structural inspection requested`
- `428 Westbridge Ave · Charlotte District`
- `P1 · 60 minutes · Structural certification required`
- Action: `Evaluate insertion options`

## 23.2 Insertion drawer

Width `520 px`.

Sections:

1. Request summary
2. Eligible inspectors (`3`)
3. Recommended insertion
4. Existing appointments affected
5. Reasoning

Recommended insertion copy:

`Insert into Daniel Brooks' route at 11:15 AM.`

Impact:

- `+18 min travel`
- `BLD-2026-01691 delayed about 22 min`
- `No service-window violation`
- `Utilization increases to 88%`

Actions:

- Primary `Review insertion`
- Secondary `Choose alternative`
- Text `Dismiss for now`

Approval uses the same Review → Acknowledge → Apply pattern as absence recovery.

---

# 24. Screen 17 — Running-Late Scenario

**Entry:** Demo scenarios → `Simulate 45-minute delay`  
**Purpose:** Demonstrate intelligent restraint.

## 24.1 Alert

- Title: `Inspection duration exceeded estimate`
- Detail: `Daniel Brooks is running 45 minutes late at BLD-2026-01482.`
- Impact: `Two ETAs changed; no promised service window is currently breached.`

## 24.2 Recommendation panel

Recommendation:

`Keep the current route.`

Reason:

`Reassignment would add more travel than it saves and is not required to preserve appointment windows.`

Suggested action:

`Notify the next applicant of an updated ETA.`

Buttons:

- Primary `Send simulated ETA update`
- Secondary `Review route alternatives`

This panel must not manufacture three strategies when one low-impact action is sufficient.

---

# 25. Screen 18 — Inspector Mobile Home

**Route:** `/mobile/inspector`  
**Viewport:** Design at `390 × 844 px`.  
**User:** Daniel Brooks.

## 25.1 Mobile shell

- Top app bar: `56 px`, white, bottom border.
- Left: InspectIQ icon.
- Center: `Today`.
- Right: sync/status icon and menu.
- Bottom navigation: `64 px` with `Route`, `Tasks`, `Updates`, `Profile`.
- Safe-area insets respected.

## 25.2 Greeting and status

Padding: `16 px`.

- `Good morning, Daniel` — `22 px`, weight `650`.
- `Friday, September 18`.
- Compact blue state panel: `Route updated at 7:13 AM · 1 inspection added` with `Review change`.

## 25.3 Progress card

- `Today's route`
- `7 inspections`
- Progress: `2 completed · 5 remaining`
- Horizontal progress bar.
- Secondary: `31.8 mi remaining · Est. finish 4:05 PM`.

## 25.4 Next inspection hero card

Do not use oversized marketing styling. Height around `240 px`.

- eyebrow `NEXT INSPECTION`
- `Foundation inspection`
- `BLD-2026-01482`
- `1298 Oak Ridge Drive`
- arrival window `9:20–9:50 AM`
- travel `11 min · 4.2 mi`
- applicant `James Carter`
- primary full-width `Navigate`
- secondary full-width `View permit`
- text action `Report delay`

## 25.5 Route list

Header `Remaining route`.

Each card:

- sequence number
- time/window
- inspection type
- permit ID
- address
- status or route-change label

Newly assigned item has blue label `Added by supervisor` and a change-details link.

Swipe actions are not required. Tap opens task detail.

## 25.6 Offline state

Persistent amber bar below app header:

`Offline · Showing route synced at 9:42 AM`

- Permit summary and cached checklist remain accessible.
- Navigation action may open device maps if available.
- Completion shows `Save offline`; queued sync count appears in Updates tab.

---

# 26. Screen 19 — Mobile Inspection Task

**Route:** `/mobile/inspector/inspections/BLD-2026-01482`

## 26.1 Header

- back button
- title `Foundation inspection`
- overflow menu

## 26.2 Summary

- permit ID
- address
- applicant/contractor
- appointment window
- permit status
- previous inspection history link

Buttons:

- `Start inspection` primary
- `Call contact` secondary icon button
- `Navigate` secondary icon button

## 26.3 Started state

Sticky status bar:

- `Inspection in progress`
- started time
- elapsed timer

Checklist sections:

1. Site readiness
2. Plans and permit
3. Foundation requirements
4. Evidence
5. Notes

Checklist row height: minimum `52 px`. Use checkbox plus label and optional `Required` marker.

Required example items:

- Site is accessible
- Permit is posted
- Approved plans are available
- Footing width meets plan
- Depth meets plan
- Reinforcement is installed
- Setbacks are verified
- Required photos are attached

## 26.4 Completion

Result control:

- Pass
- Conditional approval
- Fail

Selecting conditional or fail requires notes. Fail requires at least one corrective-action item. Photo requirements are enforced only where marked required in demo rules.

Bottom action:

- `Review and complete`

Confirmation explains that the demo adapter will record the result locally and simulate Accela synchronization.

---

# 27. Applicant Communication Preview

This is a reusable drawer/dialog, not a main navigation page.

## 27.1 Contents

- Recipient: `James Carter`
- Inspection: `Foundation · BLD-2026-01482`
- Channels: SMS, Email, Portal
- Original window: `10:00 AM–12:00 PM`
- Updated window: `10:30 AM–12:30 PM`

Message preview:

`Your Mecklenburg County foundation inspection remains scheduled today. Your updated expected arrival window is 10:30 AM–12:30 PM. No action is required.`

Before approval, badge: `Prepared — not sent`.

After approval, badge: `Delivered — simulated` and timestamp.

Do not expose real phone numbers or email addresses. Use masked synthetic contact data.

---

# 28. Demo Scenarios Control

The scenario control is accessible from the top bar and visually secondary.

## 28.1 Popover

- Width: `320 px`.
- Header: `Demo scenarios`
- Helper: `Use deterministic events to demonstrate operational recovery.`
- Current state chip.

Actions in order:

1. `Simulate inspector absence`
2. `Add emergency inspection`
3. `Simulate 45-minute delay`
4. `Simulate applicant cancellation`
5. Divider
6. `Reset demo`

Unavailable next scenarios are disabled with prerequisite text. For example, Emergency is available after absence recovery is applied or from normal state depending scripted demo configuration.

## 28.2 Reset confirmation

- Title: `Reset demonstration?`
- Body: `This returns all synthetic data, assignments, routes, events, and audit entries to the 6:45 AM normal-day state.`
- Actions: `Cancel`, `Reset demo`.
- Reset is destructive only to in-memory/local demo state and must say so.

## 28.3 Scenario state persistence

- Persist state in local storage for presenter continuity.
- Include query/dev flag to start clean during testing.
- `Reset demo` must reliably restore seeded data without browser refresh.

---

# 29. Copy Dictionary

Use these terms consistently.

| Use | Do not use |
|---|---|
| Recovery strategy | AI plan, magic plan |
| Recommended | AI decided |
| Supervisor approval | Human-in-the-loop approval |
| Demo scheduling policy | County policy |
| Accela demo adapter | Accela integration, unless real |
| Simulated notification | Notification sent, without qualifier |
| Operational disruption | Incident, unless security/safety incident |
| Appointment window | Slot, when addressing applicants |
| Inspector unavailable | Resource failure |
| Affected inspection | Broken appointment |
| Reasoning | AI thought process |
| Hard constraint | AI guardrail |

Recommended product copy:

- `What happened`
- `Operational impact`
- `Recommended response`
- `Why this recommendation`
- `Review recovery plan`
- `Approve and apply`
- `No reassignment recommended`
- `Demo scheduling policy — not official county policy`
- `Demonstration environment — synthetic data`

---

# 30. Accessibility Requirements

- Meet WCAG 2.2 AA contrast for text and controls.
- Visible keyboard focus on every interactive element.
- Keyboard-operable tabs, menus, selectors, dialogs, schedule alternatives, and strategy cards.
- Tables use proper headers and accessible captions.
- Charts have concise text summaries and tabular alternatives.
- Maps provide a synchronized list/table alternative.
- Do not depend on color alone for risk, status, route, or selection.
- All motion respects `prefers-reduced-motion`.
- Toasts and scenario transitions use polite `aria-live`; critical failures use assertive announcements.
- Tooltips are not the only place essential information appears.
- Screen-reader names include permit ID and inspection type for map markers.

---

# 31. Motion and Feedback

- Default transition: `150 ms ease-out` for background, border, opacity.
- Drawer: `200 ms ease-out`.
- Dialog: `160 ms` fade/scale from `0.98`.
- Route redraw: `300 ms` crossfade; do not animate a vehicle along the full path.
- KPI value update: `180 ms` crossfade.
- No bouncing markers, parallax, confetti, pulsing backgrounds, or continuous decorative animation.
- Live state may use a subtle `2 s` pulse only on the current-location dot, disabled by reduced-motion preference.

---

# 32. Empty, Error, and Stale-State Copy

## No affected inspections

`No inspections are affected by this availability change.`

`The inspector had no remaining assignments for the selected day.`

## No eligible inspector

`No inspector satisfies all required constraints.`

`Review certification coverage, district rules, or reschedule the inspection. InspectIQ will not recommend an invalid assignment.`

## Recovery calculation error

`Recovery options could not be generated.`

`The current schedule has not changed. Review the affected inspections or try again.`

## Accela demo sync failure

`Approved changes are saved in InspectIQ, but the Accela demo adapter did not synchronize all records.`

## Stale operations data

`Operational data was last synchronized at {time}. Recommendations are paused until current data is available.`

## Filter empty state

`No inspections match the current filters.`

Action: `Clear filters`.

---

# 33. Data Formatting Rules

- Time: `7:05 AM`, never `07:05` in user-facing content except compact timelines/audit records.
- Dates: `Sep 18, 2026` in controls; `Friday, September 18, 2026` in page context.
- Duration: `1h 24m`; under one hour: `35 min`.
- Distance: one decimal place, e.g. `31.8 mi`.
- Percentage: whole number by default, e.g. `78%`.
- Permit IDs: monospace optional at `12 px`, never all content in monospace.
- Names: first and last name.
- Phone/email: masked synthetic data.
- Counts: use singular/plural correctly.
- All deterministic demo estimates must be labeled in context where a viewer could mistake them for measured production outcomes.

---

# 34. Component Inventory and Ownership

Organize components by domain rather than placing everything in a generic components directory.

```text
components/
  shell/
    AppShell
    SideNavigation
    TopContextBar
    DemoScenarioMenu
  ui/
    Button
    Badge
    Drawer
    Dialog
    Table
    FilterBar
    EmptyState
  operations/
    OperationsStatusStrip
    OperationsMap
    OperationalEventTimeline
    InspectorCapacityList
  recovery/
    RecoveryStepper
    ImpactSummary
    RecoveryStrategyCard
    StrategyComparisonTable
    AssignmentChangeTable
    RecommendationExplanation
    RecoveryApprovalDialog
    SynchronizationProgress
  schedule/
    ScheduleTimeline
    InspectorLane
    AppointmentBlock
    TravelBuffer
  inspectors/
    InspectorRow
    InspectorStatus
    InspectorTimeline
    QualificationPanel
  integrations/
    IntegrationStatusCard
    SyncActivityTable
  mobile/
    MobileShell
    NextInspectionCard
    RouteStopCard
    InspectionChecklist
```

Do not create near-duplicate card, badge, table, or button components in separate features.

---

# 35. Responsive Rules by Screen

| Screen | ≥1280 px | 768–1279 px | <768 px |
|---|---|---|---|
| Overview | 2-column map/attention | 1-column, KPIs wrap 3×2 | Supervisor support notice |
| Live operations | 3 columns | Map + collapsible side/bottom sheets | Supervisor support notice |
| Impact review | 60/40 split | table then map | Supervisor support notice |
| Recovery workspace | 3 cards + detail tabs | horizontal card scroll + one map | Supervisor support notice |
| Inspectors | full table | reduced columns + expand rows | card list optional |
| Schedule | full timeline | horizontally scrollable timeline | not required |
| Full map | filter panel + tray | collapsible panel | not required |
| Analytics | 2-column charts | 1-column charts | not required |
| Mobile inspector | centered device preview if desktop | tablet card layout | native full-width layout |

At `1280 px`, the side nav may collapse automatically if Recovery Workspace would otherwise fall below usable width.

---

# 36. P0 Build Sequence

Claude Code must implement and verify in this order:

1. Design tokens, font, shell, navigation, top bar.
2. Seeded domain data and normal-day scenario state.
3. Operations Overview.
4. Live Operations Control Tower.
5. Absence scenario trigger and operational events.
6. Disruption Impact Review.
7. Recovery Workspace with three calculated strategies.
8. Recommendation reasoning drawer.
9. Modify Assignments validation.
10. Review and Approve page.
11. Synchronization Progress and completion state.
12. Updated overview, map, routes, schedule, and audit trail after approval.
13. Inspector Directory and Detail.
14. Mobile Inspector Home.
15. Exception Center, Integration Status, and Analytics.
16. Emergency and running-late scenarios.

After every step, run type checking and verify the scenario state still resets correctly.

---

# 37. Required P0 Acceptance Tests

## Visual

- At `1440 × 900`, Overview, Live Operations, Impact Review, and Recovery Workspace have no accidental page-level horizontal scroll.
- Typography, spacing, radii, colors, buttons, tables, badges, and drawers use the defined tokens.
- Red appears only for meaningful risk/failure states.
- All demo/synthetic boundaries are visible but not visually dominant.
- Recovery Workspace fits its primary comparison and decision action in the viewport.

## Interaction

- Every navigation item has a real screen.
- `Simulate inspector absence` marks Michael absent and identifies exactly 8 affected inspections.
- `Analyze impact` opens the correct eight records and map stops.
- `Generate recovery options` produces three deterministic strategies.
- Strategy selection updates every detail tab consistently.
- `Why recommended?` explains hard constraints, outcomes, and trade-offs.
- Manual reassignment blocks invalid inspectors and explains the exact hard constraint.
- Review page shows all proposed changes before approval.
- Approval cannot proceed without acknowledgment.
- Apply progress updates schedule, routes, notifications, adapter status, events, and audit records.
- Reset returns the entire demo to the seeded normal-day state without page reload.

## Data consistency

- Totals agree between KPIs, tables, strategy cards, maps, schedule, and audit trail.
- An inspection never appears assigned to an absent/off-duty/ineligible inspector.
- Same-day, rescheduled, notification, and Accela update counts reconcile.
- Travel and utilization changes are calculated from the chosen strategy.
- Before/after routes match the selected assignments.
- No page presents simulated data as production or customer data.

## Accessibility

- Full P0 flow is keyboard navigable.
- Dialog focus is trapped and returned correctly.
- Strategy cards and tabs have correct accessible roles.
- Status is not conveyed by color alone.
- Map selections have synchronized list alternatives.
- Reduced-motion mode removes nonessential animation.

---

# 38. Visual QA Checklist

Before declaring a screen complete, capture it at `1440 × 900`, `1280 × 800`, `1024 × 768`, and the mobile screens at `390 × 844`.

For every capture, verify:

- primary question is answerable within five seconds
- one visually dominant decision/action, not several competing primaries
- no cut-off labels, badges, menus, tooltips, or table content
- no unexplained number or status
- no decorative chart or empty card added to fill space
- consistent alignment on the 4 px grid
- no excessive card nesting
- no giant empty margins
- no marketing-style gradient, illustration, or hero banner inside the app
- map controls do not cover required data
- sticky headers/footers do not hide content
- all sample records remain visibly synthetic/demo where appropriate

If any screen resembles a generic dashboard template, revise the information hierarchy before adding more styling.

---

# 39. Final Instruction to Claude Code

Start with the P0 absence-and-recovery journey. Build the real layout and deterministic interactions before adding polish or secondary screens.

Do not ask for minor visual choices already specified here. Do not replace exact copy, colors, spacing, dimensions, columns, or state behavior with generic defaults. If a technical constraint requires deviation, document it in `README.md` under `UX specification deviations`, state the reason, and preserve the intended hierarchy and behavior.

The completed demo must communicate one clear product promise:

> Traditional scheduling shows the plan. InspectIQ helps the supervisor recover the operation when reality changes—within policy, with transparent reasoning, human approval, and an auditable path back to Accela.

